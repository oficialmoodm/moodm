//! MESH CLI library (`mesh` and `meshc`), host capability router (`MoodmHostRouter`),
//! 10-step E2E prototype runner, and Event Fabric dispatch benchmark.

pub mod bench;
pub mod e2e;
pub mod host;
pub mod router;

use std::fmt;
use std::fmt::Write as _;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use mesh_bytecode::{compile_source_to_bytecode, disassemble, CompiledModule};
use mesh_core::{Capability, Diagnostic};
use mesh_fabric::EventFabric;
use mesh_lang::check_source;
use mesh_runtime::{CapabilityPolicy, MeshRuntime, ResourceLimits};

pub use bench::run_bench;
pub use e2e::run_e2e_flow;
pub use router::{MediaBridgeBackend, MoodmHostRouter};

/// Structured CLI error returned by all subcommands without panicking.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CliError {
    pub message: String,
}

impl CliError {
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }

    pub fn from_diagnostics(diags: &[Diagnostic]) -> Self {
        let formatted = diags
            .iter()
            .map(ToString::to_string)
            .collect::<Vec<_>>()
            .join("\n");
        Self::new(formatted)
    }
}

impl fmt::Display for CliError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for CliError {}

/// Executes the CLI for `bin_name` (`"mesh"` or `"meshc"`) with raw arguments (excluding argv[0]).
/// Returns stdout output on success or [`CliError`] on failure.
pub fn execute_cli(bin_name: &str, args: &[String]) -> Result<String, CliError> {
    if args.is_empty() {
        return Err(CliError::new(format!(
            "missing subcommand\n\n{}",
            usage_text(bin_name)
        )));
    }

    let sub = args[0].as_str();
    let rest = &args[1..];

    match sub {
        "-h" | "--help" | "help" => Ok(usage_text(bin_name)),
        "-V" | "--version" | "version" => Ok(format!("{bin_name} 0.1.0 (MOODM MESH)")),
        "check" => cmd_check(rest),
        "compile" => cmd_compile(rest),
        "inspect" | "disasm" => cmd_inspect(rest),
        "run" => cmd_run(rest),
        "e2e" => cmd_e2e(rest),
        "bench" => cmd_bench(rest),
        "host" => {
            let cfg = host::parse_host_args(rest)?;
            host::run_host_daemon(cfg)?;
            Ok(String::new())
        }
        other => Err(CliError::new(format!(
            "unknown subcommand `{other}`\n\n{}",
            usage_text(bin_name)
        ))),
    }
}

/// Process entrypoint helper used by both `mesh` and `meshc` binaries.
pub fn run_main(bin_name: &str) -> i32 {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match execute_cli(bin_name, &args) {
        Ok(stdout) => {
            if !stdout.is_empty() {
                if stdout.ends_with('\n') {
                    print!("{stdout}");
                } else {
                    println!("{stdout}");
                }
            }
            0
        }
        Err(err) => {
            eprintln!("{err}");
            1
        }
    }
}

fn usage_text(bin_name: &str) -> String {
    format!(
        "MOODM MESH CLI ({bin_name})\n\
         Usage:\n  \
           {bin_name} check <input.mesh>\n  \
           {bin_name} compile <input.mesh> [-o <output.meshb>]\n  \
           {bin_name} inspect <input.meshb>\n  \
           {bin_name} disasm <input.meshb>\n  \
           {bin_name} run <input.mesh|input.meshb> [--grant <cap1,cap2>] [--fuel <n>]\n  \
           {bin_name} e2e [--pipe <name>]\n  \
           {bin_name} bench [--events <n>]\n  \
           {bin_name} host [--pipe <name>] [--read-only|--allow-control] [--poll-ms <n>] [--once]"
    )
}

fn cmd_check(args: &[String]) -> Result<String, CliError> {
    if args.len() != 1 || args[0].starts_with('-') {
        return Err(CliError::new("usage: check <input.mesh>"));
    }
    let path = Path::new(&args[0]);
    let src = fs::read_to_string(path)
        .map_err(|e| CliError::new(format!("failed to read `{}`: {e}", path.display())))?;
    let ir = check_source(&src, &path.to_string_lossy())
        .map_err(|diags| CliError::from_diagnostics(&diags))?;

    let caps: Vec<&str> = ir.capabilities.iter().map(|c| c.as_str()).collect();
    Ok(format!(
        "ok: module `{}` checked ({} fn, {} handler, {} widget, capabilities=[{}])",
        ir.name,
        ir.functions.len(),
        ir.handlers.len(),
        ir.widgets.len(),
        caps.join(", ")
    ))
}

fn cmd_compile(args: &[String]) -> Result<String, CliError> {
    let mut input: Option<PathBuf> = None;
    let mut output: Option<PathBuf> = None;
    let mut i = 0usize;

    while i < args.len() {
        match args[i].as_str() {
            "-o" | "--output" => {
                i += 1;
                let Some(val) = args.get(i) else {
                    return Err(CliError::new("missing output path after `-o`"));
                };
                output = Some(PathBuf::from(val));
            }
            flag if flag.starts_with('-') => {
                return Err(CliError::new(format!(
                    "unknown flag `{flag}` for `compile`"
                )));
            }
            pos => {
                if input.is_some() {
                    return Err(CliError::new(format!(
                        "unexpected extra argument `{pos}` for `compile`"
                    )));
                }
                input = Some(PathBuf::from(pos));
            }
        }
        i += 1;
    }

    let in_path =
        input.ok_or_else(|| CliError::new("usage: compile <input.mesh> [-o <output.meshb>]"))?;
    let out_path = output.unwrap_or_else(|| in_path.with_extension("meshb"));

    let src = fs::read_to_string(&in_path)
        .map_err(|e| CliError::new(format!("failed to read `{}`: {e}", in_path.display())))?;
    let compiled = compile_source_to_bytecode(&src, &in_path.to_string_lossy())
        .map_err(|diags| CliError::from_diagnostics(&diags))?;
    let bytes = compiled.to_bytes();

    fs::write(&out_path, &bytes)
        .map_err(|e| CliError::new(format!("failed to write `{}`: {e}", out_path.display())))?;

    Ok(format!(
        "compiled `{}` -> `{}` ({} bytes)",
        in_path.display(),
        out_path.display(),
        bytes.len()
    ))
}

fn cmd_inspect(args: &[String]) -> Result<String, CliError> {
    if args.len() != 1 || args[0].starts_with('-') {
        return Err(CliError::new("usage: inspect <input.meshb>"));
    }
    let path = Path::new(&args[0]);
    let bytes = fs::read(path)
        .map_err(|e| CliError::new(format!("failed to read `{}`: {e}", path.display())))?;
    let module = CompiledModule::from_bytes(&bytes)
        .map_err(|e| CliError::new(format!("invalid `.meshb` `{}`: {e}", path.display())))?;
    Ok(disassemble(&module))
}

fn cmd_run(args: &[String]) -> Result<String, CliError> {
    let mut input: Option<PathBuf> = None;
    let mut grant_arg: Option<String> = None;
    let mut fuel_arg: Option<u64> = None;
    let mut i = 0usize;

    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--grant" {
            i += 1;
            let Some(val) = args.get(i) else {
                return Err(CliError::new("missing capability list after `--grant`"));
            };
            grant_arg = Some(val.clone());
        } else if let Some(val) = arg.strip_prefix("--grant=") {
            grant_arg = Some(val.to_string());
        } else if arg == "--fuel" {
            i += 1;
            let Some(val) = args.get(i) else {
                return Err(CliError::new("missing integer budget after `--fuel`"));
            };
            let parsed = val
                .parse::<u64>()
                .map_err(|_| CliError::new(format!("invalid `--fuel` integer `{val}`")))?;
            fuel_arg = Some(parsed);
        } else if let Some(val) = arg.strip_prefix("--fuel=") {
            let parsed = val
                .parse::<u64>()
                .map_err(|_| CliError::new(format!("invalid `--fuel` integer `{val}`")))?;
            fuel_arg = Some(parsed);
        } else if arg.starts_with('-') {
            return Err(CliError::new(format!("unknown flag `{arg}` for `run`")));
        } else {
            if input.is_some() {
                return Err(CliError::new(format!(
                    "unexpected extra argument `{arg}` for `run`"
                )));
            }
            input = Some(PathBuf::from(arg));
        }
        i += 1;
    }

    let in_path = input.ok_or_else(|| {
        CliError::new("usage: run <input.mesh|input.meshb> [--grant <cap1,cap2>] [--fuel <n>]")
    })?;
    let policy = parse_grant_policy(grant_arg.as_deref())?;
    let mut limits = ResourceLimits::default().with_max_call_depth(512);
    if let Some(fuel) = fuel_arg {
        limits = limits.with_max_fuel(fuel);
    }

    let is_meshb = in_path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("meshb"));

    let compiled = if is_meshb {
        let bytes = fs::read(&in_path)
            .map_err(|e| CliError::new(format!("failed to read `{}`: {e}", in_path.display())))?;
        CompiledModule::from_bytes(&bytes)
            .map_err(|e| CliError::new(format!("invalid `.meshb` `{}`: {e}", in_path.display())))?
    } else {
        let src = fs::read_to_string(&in_path)
            .map_err(|e| CliError::new(format!("failed to read `{}`: {e}", in_path.display())))?;
        compile_source_to_bytecode(&src, &in_path.to_string_lossy())
            .map_err(|diags| CliError::from_diagnostics(&diags))?
    };

    let has_main = compiled.find_function("main").is_some();
    let fabric = EventFabric::new();
    let router = Arc::new(MoodmHostRouter::new_sim(fabric.clone(), policy.clone()));
    let mut supervisor = MeshRuntime::new(Arc::new(fabric), router);

    supervisor
        .load_module("main", compiled, policy, limits)
        .map_err(|e| CliError::new(format!("runtime load error: {e}")))?;

    if has_main {
        supervisor
            .call_module_function("main", "main", &[])
            .map_err(|e| CliError::new(format!("runtime execution error: {e}")))?;
    }

    let step = supervisor.step_all();
    if step.faults_recorded > 0 || !supervisor.fault_records().is_empty() {
        let msg = supervisor
            .fault_records()
            .iter()
            .map(|f| format!("module `{}` faulted: {}", f.module_id, f.error))
            .collect::<Vec<_>>()
            .join("\n");
        return Err(CliError::new(msg));
    }

    let mut out = String::new();
    if let Some(inst) = supervisor.module_instance("main") {
        for line in inst.vm().logs() {
            writeln!(out, "{line}").unwrap();
        }
        for (wname, proj) in inst.latest_widgets() {
            let state_str = proj
                .state
                .iter()
                .map(|(k, v)| format!("{k}={v}"))
                .collect::<Vec<_>>()
                .join(" ");
            writeln!(
                out,
                "[widget {wname}] visible={} size=({},{}) pos=({},{}) alwaysOnTop={} {}",
                proj.visible,
                proj.size.0,
                proj.size.1,
                proj.position.0,
                proj.position.1,
                proj.always_on_top,
                state_str
            )
            .unwrap();
        }
    }
    Ok(out)
}

fn parse_grant_policy(raw: Option<&str>) -> Result<CapabilityPolicy, CliError> {
    let Some(text) = raw else {
        return Ok(CapabilityPolicy::empty());
    };
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Ok(CapabilityPolicy::empty());
    }
    let mut policy = CapabilityPolicy::empty();
    for part in trimmed.split(',') {
        let token = part.trim();
        let cap = Capability::from_str(token).ok_or_else(|| {
            CliError::new(format!(
                "unknown capability `{token}` in `--grant` (valid: media.observe, media.control, ui.overlay, history.write, analysis.read, lyrics.read)"
            ))
        })?;
        policy.grant(cap);
    }
    Ok(policy)
}

fn cmd_e2e(args: &[String]) -> Result<String, CliError> {
    let mut pipe_name: Option<String> = None;
    let mut i = 0usize;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--pipe" {
            i += 1;
            let Some(val) = args.get(i) else {
                return Err(CliError::new("missing pipe name after `--pipe`"));
            };
            pipe_name = Some(val.clone());
        } else if let Some(val) = arg.strip_prefix("--pipe=") {
            pipe_name = Some(val.to_string());
        } else {
            return Err(CliError::new(format!("unknown argument `{arg}` for `e2e`")));
        }
        i += 1;
    }
    run_e2e_flow(pipe_name.as_deref())
}

fn cmd_bench(args: &[String]) -> Result<String, CliError> {
    let mut events: Option<usize> = None;
    let mut i = 0usize;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--events" {
            i += 1;
            let Some(val) = args.get(i) else {
                return Err(CliError::new("missing event count after `--events`"));
            };
            let parsed = val
                .parse::<usize>()
                .map_err(|_| CliError::new(format!("invalid `--events` count `{val}`")))?;
            events = Some(parsed);
        } else if let Some(val) = arg.strip_prefix("--events=") {
            let parsed = val
                .parse::<usize>()
                .map_err(|_| CliError::new(format!("invalid `--events` count `{val}`")))?;
            events = Some(parsed);
        } else {
            return Err(CliError::new(format!(
                "unknown argument `{arg}` for `bench`"
            )));
        }
        i += 1;
    }
    run_bench(events)
}

#[cfg(test)]
mod tests {
    use super::*;
    use mesh_core::Value;
    use mesh_runtime::HostCapabilityRouter;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEMP_SEQ: AtomicU64 = AtomicU64::new(1);

    struct TempWorkDir(PathBuf);

    impl TempWorkDir {
        fn new(tag: &str) -> Self {
            let id = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
            let dir = std::env::temp_dir()
                .join(format!("mesh_cli_unit_{tag}_{}_{id}", std::process::id()));
            fs::create_dir_all(&dir).expect("create temp dir");
            Self(dir)
        }

        fn path(&self, name: &str) -> PathBuf {
            self.0.join(name)
        }
    }

    impl Drop for TempWorkDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn cli_check_compile_inspect_and_run_roundtrip() {
        let dir = TempWorkDir::new("roundtrip");
        let src_path = dir.path("hello.mesh");
        let bin_path = dir.path("hello.meshb");
        fs::write(
            &src_path,
            "module unit.hello\nfn add(a: Int, b: Int) -> Int { a + b }\nfn main() { log(\"sum=\" + toString(add(4, 5))) }\n",
        )
        .unwrap();

        let chk = execute_cli(
            "meshc",
            &["check".into(), src_path.to_string_lossy().into()],
        )
        .unwrap();
        assert!(chk.contains("unit.hello"));

        let comp = execute_cli(
            "meshc",
            &[
                "compile".into(),
                src_path.to_string_lossy().into(),
                "-o".into(),
                bin_path.to_string_lossy().into(),
            ],
        )
        .unwrap();
        assert!(comp.contains("compiled"));
        assert!(bin_path.exists());

        let insp = execute_cli(
            "meshc",
            &["inspect".into(), bin_path.to_string_lossy().into()],
        )
        .unwrap();
        assert!(insp.contains("fn #0 add"));

        let run_src =
            execute_cli("mesh", &["run".into(), src_path.to_string_lossy().into()]).unwrap();
        let run_bin =
            execute_cli("mesh", &["run".into(), bin_path.to_string_lossy().into()]).unwrap();
        assert!(run_src.contains("sum=9"));
        assert!(run_bin.contains("sum=9"));
    }

    #[test]
    fn cli_enforces_grants_fuel_and_rejects_bad_inputs_cleanly() {
        let dir = TempWorkDir::new("security");
        let ctrl_path = dir.path("ctrl.mesh");
        fs::write(
            &ctrl_path,
            "module unit.ctrl\nuse music\ncapability media.control\nfn main() { let _b = music.togglePlayback() }\n",
        )
        .unwrap();

        let denied = execute_cli(
            "mesh",
            &[
                "run".into(),
                ctrl_path.to_string_lossy().into(),
                "--grant".into(),
                "media.observe".into(),
            ],
        )
        .unwrap_err();
        assert!(denied.message.contains("media.control"));

        let granted = execute_cli(
            "mesh",
            &[
                "run".into(),
                ctrl_path.to_string_lossy().into(),
                "--grant".into(),
                "media.control".into(),
            ],
        );
        assert!(granted.is_ok());

        let spin_path = dir.path("spin.mesh");
        fs::write(
            &spin_path,
            "module unit.spin\nfn spin(n: Int) -> Int { spin(n + 1) }\nfn main() { let _x = spin(0) }\n",
        )
        .unwrap();
        let fuel_err = execute_cli(
            "mesh",
            &[
                "run".into(),
                spin_path.to_string_lossy().into(),
                "--fuel".into(),
                "100".into(),
            ],
        )
        .unwrap_err();
        assert!(fuel_err.message.to_ascii_lowercase().contains("fuel"));

        assert!(execute_cli("meshc", &[]).is_err());
        assert!(execute_cli("mesh", &["unknown".into()]).is_err());
    }

    #[test]
    fn moodm_host_router_cold_start_and_qualified_listen_thresholds() {
        let fabric = EventFabric::new();
        let router = MoodmHostRouter::new_sim(fabric, CapabilityPolicy::all());

        let pulse = router
            .call(
                Some(Capability::AnalysisRead),
                "intelligence",
                "queryPulse",
                &[Value::Int(30)],
            )
            .unwrap();
        assert_eq!(pulse.get_field("totalHours"), Some(&Value::Float(0.0)));

        let mem = router
            .call(
                Some(Capability::AnalysisRead),
                "intelligence",
                "queryMemory",
                &[Value::String("Unknown".into())],
            )
            .unwrap();
        assert_eq!(mem.as_list().map(|l| l.len()), Some(0));

        let short_rec = make_listen_rec("s-short", 29_999, false);
        assert_eq!(
            router
                .call(
                    Some(Capability::HistoryWrite),
                    "intelligence",
                    "recordListen",
                    &[short_rec]
                )
                .unwrap(),
            Value::Bool(false)
        );

        let qual_rec = make_listen_rec("s-qual", 30_000, false);
        assert_eq!(
            router
                .call(
                    Some(Capability::HistoryWrite),
                    "intelligence",
                    "recordListen",
                    std::slice::from_ref(&qual_rec),
                )
                .unwrap(),
            Value::Bool(true)
        );
        // Duplicate is idempotently rejected
        assert_eq!(
            router
                .call(
                    Some(Capability::HistoryWrite),
                    "intelligence",
                    "recordListen",
                    &[qual_rec]
                )
                .unwrap(),
            Value::Bool(false)
        );
    }

    #[test]
    fn cli_e2e_and_bench_succeed_within_sla() {
        let e2e_out = execute_cli("mesh", &["e2e".into()]).unwrap();
        assert!(e2e_out.contains("Spotify"));
        assert!(e2e_out.contains("Apple Music"));
        assert!(e2e_out.contains("MiniPlayer"));
        assert!(e2e_out.contains("media.control"));

        let bench_out =
            execute_cli("mesh", &["bench".into(), "--events".into(), "1000".into()]).unwrap();
        assert!(bench_out.contains("p50="));
        assert!(bench_out.contains("p95="));
        assert!(bench_out.contains("p99="));
    }

    fn make_listen_rec(session_id: &str, listened_ms: i64, completed: bool) -> Value {
        let mut fields = std::collections::BTreeMap::new();
        fields.insert("sessionId".into(), Value::String(session_id.into()));
        fields.insert(
            "trackId".into(),
            Value::String(mesh_core::compute_track_id(
                "Nights",
                "Frank Ocean",
                "Blonde",
            )),
        );
        fields.insert("title".into(), Value::String("Nights".into()));
        fields.insert("artist".into(), Value::String("Frank Ocean".into()));
        fields.insert("album".into(), Value::String("Blonde".into()));
        fields.insert("sourceId".into(), Value::String("Apple Music".into()));
        fields.insert("listenedMs".into(), Value::Int(listened_ms));
        fields.insert("durationMs".into(), Value::Int(307_000));
        fields.insert("completed".into(), Value::Bool(completed));
        Value::record("ListenRecord", fields)
    }
}
