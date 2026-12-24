#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, UserAttentionType, WindowEvent};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
use winreg::RegKey;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const RUN_REG_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE_NAME: &str = "MeshByMoodm";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DesktopConfig {
    minimize_to_tray: bool,
}

impl Default for DesktopConfig {
    fn default() -> Self {
        Self {
            minimize_to_tray: false,
        }
    }
}

struct AppState {
    config: Mutex<DesktopConfig>,
    quitting: AtomicBool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LiveMediaInfo {
    title: String,
    artist: String,
    album: String,
    source: String,
    playback: String,
    pipe_used: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeSystemSnapshot {
    platform: String,
    app_version: String,
    hostname: String,
    username: String,
    windows_version: String,
    dpapi_vault_ready: bool,
    has_saved_session: bool,
    autostart_enabled: bool,
    minimize_to_tray: bool,
    moodm_running: bool,
    moodm_agent_running: bool,
    mesh_daemon_running: bool,
    moodm_db_size_mb: f64,
    moodm_installed: bool,
    live_media: Option<LiveMediaInfo>,
}

fn mesh_data_dir() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("Moodm").join("Mesh");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn config_path() -> PathBuf {
    mesh_data_dir().join("desktop-config.json")
}

fn token_vault_path() -> PathBuf {
    mesh_data_dir().join("session.dpapi")
}

fn load_config() -> DesktopConfig {
    fs::read_to_string(config_path())
        .ok()
        .and_then(|s| serde_json::from_str::<DesktopConfig>(&s).ok())
        .unwrap_or_default()
}

fn save_config(cfg: &DesktopConfig) {
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(config_path(), json);
    }
}

#[cfg(windows)]
fn dpapi_protect(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    use windows_sys::Win32::Foundation::LocalFree;

    let mut input = CRYPT_INTEGER_BLOB {
        cbData: plaintext.len() as u32,
        pbData: plaintext.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptProtectData(
            &mut input,
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null_mut(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 || output.pbData.is_null() {
        return Err("Windows DPAPI CryptProtectData failed".to_string());
    }
    let bytes = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
    unsafe {
        LocalFree(output.pbData as *mut _);
    }
    Ok(bytes)
}

#[cfg(windows)]
fn dpapi_unprotect(ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    use windows_sys::Win32::Foundation::LocalFree;

    let mut input = CRYPT_INTEGER_BLOB {
        cbData: ciphertext.len() as u32,
        pbData: ciphertext.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &mut input,
            std::ptr::null_mut(),
            std::ptr::null(),
            std::ptr::null_mut(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 || output.pbData.is_null() {
        return Err("Windows DPAPI CryptUnprotectData failed".to_string());
    }
    let bytes = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
    unsafe {
        LocalFree(output.pbData as *mut _);
    }
    Ok(bytes)
}

#[cfg(windows)]
fn apply_windows_chrome(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;

    if let Ok(hwnd) = window.hwnd() {
        let raw_hwnd = hwnd.0 as windows_sys::Win32::Foundation::HWND;
        // DWMWA_CAPTION_COLOR = 35 (COLORREF = 0x00BBGGRR for #F3F0EA -> 0x00EAF0F3)
        let caption_color: u32 = 0x00EA_F0F3;
        // DWMWA_TEXT_COLOR = 36 (#111110 -> 0x00101111)
        let text_color: u32 = 0x0010_1111;
        // DWMWA_BORDER_COLOR = 34 (#DFD9CE -> 0x00CED9DF)
        let border_color: u32 = 0x00CE_D9DF;
        unsafe {
            let _ = DwmSetWindowAttribute(
                raw_hwnd,
                35,
                &caption_color as *const u32 as *const _,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                raw_hwnd,
                36,
                &text_color as *const u32 as *const _,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                raw_hwnd,
                34,
                &border_color as *const u32 as *const _,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
}

fn wake_port_path() -> PathBuf {
    mesh_data_dir().join("wake.port")
}

fn try_focus_existing_instance() -> bool {
    use std::net::{SocketAddr, TcpStream};
    use std::time::Duration;

    let Ok(raw_port) = fs::read_to_string(wake_port_path()) else {
        return false;
    };
    let Ok(port) = raw_port.trim().parse::<u16>() else {
        return false;
    };
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(250)) {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
        let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));
        if stream.write_all(b"mesh-wake-show\n").is_ok() {
            let _ = stream.flush();
            let mut reader = BufReader::new(stream);
            let mut resp = String::new();
            if reader.read_line(&mut resp).is_ok() && resp.trim() == "mesh-wake-ok" {
                return true;
            }
        }
    }
    false
}

fn start_wake_listener(app: AppHandle) {
    use std::net::TcpListener;

    std::thread::spawn(move || {
        let Ok(listener) = TcpListener::bind("127.0.0.1:0") else {
            return;
        };
        if let Ok(addr) = listener.local_addr() {
            let _ = fs::write(wake_port_path(), addr.port().to_string());
        }
        for incoming in listener.incoming().flatten() {
            let mut reader = BufReader::new(&incoming);
            let mut line = String::new();
            if reader.read_line(&mut line).is_ok() && line.trim() == "mesh-wake-show" {
                show_and_focus_main(&app, None);
                let mut writer = &incoming;
                let _ = writer.write_all(b"mesh-wake-ok\n");
                let _ = writer.flush();
            }
        }
    });
}

fn read_windows_version() -> String {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    if let Ok(cv) = hklm.open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion") {
        let product: String = cv.get_value("ProductName").unwrap_or_else(|_| "Windows".into());
        let display: String = cv.get_value("DisplayVersion").unwrap_or_default();
        let build: String = cv.get_value("CurrentBuild").unwrap_or_default();
        let build_num: u32 = build.parse().unwrap_or(0);
        let os_label = if build_num >= 22000 {
            product.replace("Windows 10", "Windows 11")
        } else {
            product
        };
        if !display.is_empty() && !build.is_empty() {
            return format!("{} {} (Build {})", os_label, display, build);
        }
        return os_label;
    }
    "Windows".to_string()
}

fn get_autostart_enabled() -> bool {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(key) = hkcu.open_subkey(RUN_REG_PATH) {
        let val: Result<String, _> = key.get_value(RUN_VALUE_NAME);
        return val.map(|s| !s.trim().is_empty()).unwrap_or(false);
    }
    false
}

fn detect_running_processes() -> (bool, bool, bool) {
    let out = Command::new("tasklist")
        .args(["/FO", "CSV", "/NH"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    let Ok(output) = out else {
        return (false, false, false);
    };
    let text = String::from_utf8_lossy(&output.stdout).to_lowercase();
    let moodm = text.contains("\"moodm.exe\"");
    let agent = text.contains("\"moodm.agent.exe\"");
    let mesh = text.contains("\"mesh.exe\"");
    (moodm, agent, mesh)
}

fn probe_moodm_agent_pipe(username: &str) -> Option<LiveMediaInfo> {
    let candidates = [
        format!(r"\\.\pipe\Moodm-WinUI-MVP-{}-v1", username),
        format!(r"\\.\pipe\Moodm-WinUI-MVP-{}-user-v1", username),
    ];

    for pipe_path in candidates {
        let Ok(mut stream) = OpenOptions::new().read(true).write(true).open(&pipe_path) else {
            continue;
        };
        if stream.write_all(b"status\n").is_err() {
            continue;
        }
        let _ = stream.flush();
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        if reader.read_line(&mut line).is_ok() && !line.trim().is_empty() {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(line.trim()) {
                let playback = json
                    .get("Playback")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Sin sesión")
                    .to_string();
                let obs = json.get("Observed").filter(|v| v.is_object());
                if let Some(obs) = obs {
                    let title = obs.get("Title").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let artist = obs.get("Artist").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let album = obs.get("Album").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let source = obs.get("Source").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    return Some(LiveMediaInfo {
                        title,
                        artist,
                        album,
                        source,
                        playback,
                        pipe_used: pipe_path,
                    });
                }
                return Some(LiveMediaInfo {
                    title: String::new(),
                    artist: String::new(),
                    album: String::new(),
                    source: String::new(),
                    playback,
                    pipe_used: pipe_path,
                });
            }
        }
    }
    None
}

fn moodm_exe_path() -> Option<PathBuf> {
    let local = std::env::var("LOCALAPPDATA").ok()?;
    let candidates = [
        PathBuf::from(&local).join("Programs").join("Moodm").join("Moodm.exe"),
        PathBuf::from(&local).join("Moodm").join("App").join("Moodm.exe"),
    ];
    candidates.into_iter().find(|p| p.exists())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeHttpResponse {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

fn parse_http_url(raw: &str) -> Result<(bool, String, u16, String), String> {
    let trimmed = raw.trim();
    let (is_https, rest) = if let Some(r) = trimmed.strip_prefix("https://") {
        (true, r)
    } else if let Some(r) = trimmed.strip_prefix("http://") {
        (false, r)
    } else {
        return Err("Solo se permiten URLs http:// o https://".to_string());
    };
    let (authority, path_and_query) = match rest.find('/') {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, "/"),
    };
    let (host, port) = match authority.rsplit_once(':') {
        Some((h, p)) if p.chars().all(|c| c.is_ascii_digit()) && !p.is_empty() => (
            h.to_string(),
            p.parse::<u16>().map_err(|_| "Puerto inválido".to_string())?,
        ),
        _ => (authority.to_string(), if is_https { 443 } else { 80 }),
    };
    if host.is_empty() {
        return Err("Host vacío en URL".to_string());
    }
    if !is_https && host != "127.0.0.1" && host != "localhost" {
        return Err("HTTP sin TLS solo está permitido en localhost/127.0.0.1".to_string());
    }
    Ok((is_https, host, port, path_and_query.to_string()))
}

#[cfg(windows)]
fn winhttp_request_sync(
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body: Option<String>,
) -> Result<NativeHttpResponse, String> {
    use windows_sys::Win32::Networking::WinHttp::{
        WinHttpAddRequestHeaders, WinHttpCloseHandle, WinHttpConnect, WinHttpOpen,
        WinHttpOpenRequest, WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData,
        WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetTimeouts,
        WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_ADDREQ_FLAG_ADD, WINHTTP_ADDREQ_FLAG_REPLACE,
        WINHTTP_FLAG_SECURE, WINHTTP_QUERY_RAW_HEADERS_CRLF, WINHTTP_QUERY_STATUS_CODE,
    };

    let (is_https, host, port, path) = parse_http_url(&url)?;
    let to_wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() };

    let agent_w = to_wide("MeshDesktop/2.0.0 (Windows)");
    let host_w = to_wide(&host);
    let method_w = to_wide(&method.to_uppercase());
    let path_w = to_wide(&path);

    let session = unsafe {
        WinHttpOpen(
            agent_w.as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            std::ptr::null(),
            std::ptr::null(),
            0,
        )
    };
    if session.is_null() {
        return Err(format!(
            "WinHttpOpen falló ({})",
            std::io::Error::last_os_error()
        ));
    }

    struct HandleGuard(*mut core::ffi::c_void);
    impl Drop for HandleGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    WinHttpCloseHandle(self.0);
                }
            }
        }
    }
    let _session_guard = HandleGuard(session);

    unsafe {
        WinHttpSetTimeouts(session, 10_000, 10_000, 15_000, 20_000);
    }

    let connect = unsafe { WinHttpConnect(session, host_w.as_ptr(), port, 0) };
    if connect.is_null() {
        return Err(format!(
            "No se pudo conectar a {}:{} ({})",
            host,
            port,
            std::io::Error::last_os_error()
        ));
    }
    let _connect_guard = HandleGuard(connect);

    let flags = if is_https { WINHTTP_FLAG_SECURE } else { 0 };
    let request = unsafe {
        WinHttpOpenRequest(
            connect,
            method_w.as_ptr(),
            path_w.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            flags,
        )
    };
    if request.is_null() {
        return Err(format!(
            "WinHttpOpenRequest falló ({})",
            std::io::Error::last_os_error()
        ));
    }
    let _request_guard = HandleGuard(request);

    for (k, v) in &headers {
        let key_lower = k.trim().to_ascii_lowercase();
        if key_lower.is_empty() || key_lower == "origin" || key_lower == "host" || key_lower == "content-length" {
            continue;
        }
        let header_line = format!("{}: {}\r\n", k.trim(), v.trim());
        let header_w = to_wide(&header_line);
        unsafe {
            WinHttpAddRequestHeaders(
                request,
                header_w.as_ptr(),
                (header_w.len() - 1) as u32,
                WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE,
            );
        }
    }

    let body_bytes = body.unwrap_or_default().into_bytes();
    let body_ptr = if body_bytes.is_empty() {
        std::ptr::null_mut()
    } else {
        body_bytes.as_ptr() as *mut core::ffi::c_void
    };
    let body_len = body_bytes.len() as u32;

    let sent = unsafe {
        WinHttpSendRequest(
            request,
            std::ptr::null(),
            0,
            body_ptr,
            body_len,
            body_len,
            0,
        )
    };
    if sent == 0 {
        return Err(format!(
            "Error de red al enviar solicitud a {} ({})",
            host,
            std::io::Error::last_os_error()
        ));
    }

    let received = unsafe { WinHttpReceiveResponse(request, std::ptr::null_mut()) };
    if received == 0 {
        return Err(format!(
            "Sin respuesta de {} ({})",
            host,
            std::io::Error::last_os_error()
        ));
    }

    // Read status code
    let mut status_buf = [0u16; 16];
    let mut status_buf_bytes = (status_buf.len() * 2) as u32;
    let status_ok = unsafe {
        WinHttpQueryHeaders(
            request,
            WINHTTP_QUERY_STATUS_CODE,
            std::ptr::null(),
            status_buf.as_mut_ptr() as *mut _,
            &mut status_buf_bytes,
            std::ptr::null_mut(),
        )
    };
    let status_code = if status_ok != 0 {
        let len = (status_buf_bytes as usize) / 2;
        String::from_utf16_lossy(&status_buf[..len])
            .trim()
            .parse::<u16>()
            .unwrap_or(0)
    } else {
        0
    };

    // Read raw response headers
    let mut resp_headers = HashMap::new();
    let mut hdr_bytes = 0u32;
    unsafe {
        WinHttpQueryHeaders(
            request,
            WINHTTP_QUERY_RAW_HEADERS_CRLF,
            std::ptr::null(),
            std::ptr::null_mut(),
            &mut hdr_bytes,
            std::ptr::null_mut(),
        );
    }
    if hdr_bytes > 0 {
        let mut hdr_buf = vec![0u16; (hdr_bytes as usize / 2) + 2];
        let mut actual = (hdr_buf.len() * 2) as u32;
        let ok = unsafe {
            WinHttpQueryHeaders(
                request,
                WINHTTP_QUERY_RAW_HEADERS_CRLF,
                std::ptr::null(),
                hdr_buf.as_mut_ptr() as *mut _,
                &mut actual,
                std::ptr::null_mut(),
            )
        };
        if ok != 0 {
            let text = String::from_utf16_lossy(&hdr_buf[..(actual as usize / 2)]);
            for line in text.split("\r\n").skip(1) {
                if let Some((k, v)) = line.split_once(':') {
                    resp_headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
                }
            }
        }
    }

    // Read response body
    let mut resp_bytes: Vec<u8> = Vec::new();
    loop {
        let mut avail = 0u32;
        let ok = unsafe { WinHttpQueryDataAvailable(request, &mut avail) };
        if ok == 0 || avail == 0 {
            break;
        }
        let mut chunk = vec![0u8; avail as usize];
        let mut read = 0u32;
        let read_ok = unsafe {
            WinHttpReadData(
                request,
                chunk.as_mut_ptr() as *mut _,
                avail,
                &mut read,
            )
        };
        if read_ok == 0 || read == 0 {
            break;
        }
        resp_bytes.extend_from_slice(&chunk[..read as usize]);
        if resp_bytes.len() > 8 * 1024 * 1024 {
            break;
        }
    }

    Ok(NativeHttpResponse {
        status: status_code,
        headers: resp_headers,
        body: String::from_utf8_lossy(&resp_bytes).to_string(),
    })
}

#[tauri::command]
async fn mesh_http_request(
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body: Option<String>,
) -> Result<NativeHttpResponse, String> {
    tauri::async_runtime::spawn_blocking(move || winhttp_request_sync(url, method, headers, body))
        .await
        .map_err(|e| format!("Error interno HTTP: {}", e))?
}

#[tauri::command]
fn mesh_vault_save_token(token: String) -> Result<bool, String> {
    if token.trim().is_empty() {
        return Err("Token vacío".to_string());
    }
    let encrypted = dpapi_protect(token.as_bytes())?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(encrypted);
    fs::write(token_vault_path(), encoded).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn mesh_vault_load_token() -> Option<String> {
    let raw = fs::read_to_string(token_vault_path()).ok()?;
    let bytes = base64::engine::general_purpose::STANDARD.decode(raw.trim()).ok()?;
    let plain = dpapi_unprotect(&bytes).ok()?;
    String::from_utf8(plain).ok().filter(|s| !s.trim().is_empty())
}

#[tauri::command]
fn mesh_vault_clear_token() -> bool {
    let path = token_vault_path();
    if path.exists() {
        fs::remove_file(path).is_ok()
    } else {
        true
    }
}

#[tauri::command]
fn mesh_native_snapshot(state: State<'_, AppState>) -> NativeSystemSnapshot {
    let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "Windows-PC".into());
    let username = std::env::var("USERNAME").unwrap_or_else(|_| "user".into());
    let (moodm_running, moodm_agent_running, mesh_daemon_running) = detect_running_processes();

    let db_path = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_default()
        .join("Moodm")
        .join("WindowsMvp")
        .join("moodm.db");
    let moodm_db_size_mb = fs::metadata(&db_path)
        .map(|m| ((m.len() as f64) / (1024.0 * 1024.0) * 100.0).round() / 100.0)
        .unwrap_or(0.0);

    let live_media = probe_moodm_agent_pipe(&username);
    let cfg = state.config.lock().map(|c| c.clone()).unwrap_or_default();

    NativeSystemSnapshot {
        platform: "windows".to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        hostname,
        username,
        windows_version: read_windows_version(),
        dpapi_vault_ready: true,
        has_saved_session: token_vault_path().exists(),
        autostart_enabled: get_autostart_enabled(),
        minimize_to_tray: cfg.minimize_to_tray,
        moodm_running,
        moodm_agent_running,
        mesh_daemon_running,
        moodm_db_size_mb,
        moodm_installed: moodm_exe_path().is_some(),
        live_media,
    }
}

#[tauri::command]
fn mesh_set_autostart(enabled: bool) -> Result<bool, String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu
        .create_subkey(RUN_REG_PATH)
        .map_err(|e| format!("No se pudo abrir registro de inicio: {}", e))?;

    if enabled {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let cmd = format!("\"{}\"", exe.to_string_lossy());
        key.set_value(RUN_VALUE_NAME, &cmd)
            .map_err(|e| format!("No se pudo guardar inicio automático: {}", e))?;
    } else {
        let _ = key.delete_value(RUN_VALUE_NAME);
    }
    Ok(get_autostart_enabled())
}

#[tauri::command]
fn mesh_set_minimize_to_tray(enabled: bool, state: State<'_, AppState>) -> bool {
    if let Ok(mut cfg) = state.config.lock() {
        cfg.minimize_to_tray = enabled;
        save_config(&cfg);
        return cfg.minimize_to_tray;
    }
    enabled
}

#[tauri::command]
fn mesh_hide_to_tray(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn mesh_launch_moodm() -> Result<bool, String> {
    let Some(exe) = moodm_exe_path() else {
        return Err("Moodm Desktop no está instalado en este equipo.".to_string());
    };
    Command::new(exe)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("No se pudo iniciar Moodm: {}", e))?;
    Ok(true)
}

#[tauri::command]
fn mesh_notify_challenge(app: AppHandle, count: u32, summary: Option<String>) {
    if let Some(tray) = app.tray_by_id("mesh-tray") {
        let tip = if count > 0 {
            format!("MESH by Moodm · {} solicitud(es) pendiente(s)", count)
        } else {
            "MESH by Moodm · Protección activa".to_string()
        };
        let _ = tray.set_tooltip(Some(tip));
    }

    if count > 0 {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.request_user_attention(Some(UserAttentionType::Critical));
        }
        if let Some(body) = summary {
            let _ = app.emit("mesh://challenge-alert", body);
        }
    }
}

fn show_and_focus_main(app: &AppHandle, navigate_tab: Option<&str>) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
    if let Some(tab) = navigate_tab {
        let _ = app.emit("mesh://navigate", tab);
    }
}

fn main() {
    #[cfg(windows)]
    if try_focus_existing_instance() {
        return;
    }

    let initial_cfg = load_config();

    tauri::Builder::default()
        .manage(AppState {
            config: Mutex::new(initial_cfg),
            quitting: AtomicBool::new(false),
        })
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                #[cfg(windows)]
                apply_windows_chrome(&win);
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }

            #[cfg(windows)]
            start_wake_listener(app.handle().clone());

            let open_item = MenuItem::with_id(app, "open", "Abrir MESH", true, None::<&str>)?;
            let overview_item =
                MenuItem::with_id(app, "overview", "Resumen de seguridad", true, None::<&str>)?;
            let node_item =
                MenuItem::with_id(app, "node", "Nodo Windows & Moodm", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Salir de MESH", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &overview_item, &node_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("mesh-tray")
                .tooltip("MESH by Moodm · Protección activa")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_and_focus_main(app, None),
                    "overview" => show_and_focus_main(app, Some("inicio")),
                    "node" => show_and_focus_main(app, Some("sistema")),
                    "quit" => {
                        app.state::<AppState>().quitting.store(true, Ordering::SeqCst);
                        let _ = fs::remove_file(wake_port_path());
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_and_focus_main(tray.app_handle(), None);
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let quitting = state.quitting.load(Ordering::SeqCst);
                let minimize_to_tray = state
                    .config
                    .lock()
                    .map(|c| c.minimize_to_tray)
                    .unwrap_or(true);
                if !quitting && minimize_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    let _ = fs::remove_file(wake_port_path());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            mesh_http_request,
            mesh_vault_save_token,
            mesh_vault_load_token,
            mesh_vault_clear_token,
            mesh_native_snapshot,
            mesh_set_autostart,
            mesh_set_minimize_to_tray,
            mesh_hide_to_tray,
            mesh_launch_moodm,
            mesh_notify_challenge,
        ])
        .run(tauri::generate_context!())
        .expect("Error al iniciar MESH by Moodm");
}
