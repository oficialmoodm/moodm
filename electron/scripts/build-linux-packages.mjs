import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import * as tar from "tar";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const electronRoot = path.resolve(__dirname, "..");
const releaseDir = path.join(electronRoot, "release");
const unpackedDir = path.join(releaseDir, "linux-unpacked");
const pkg = JSON.parse(fs.readFileSync(path.join(electronRoot, "package.json"), "utf8"));
const version = pkg.version;

const scratchAsar =
  process.env.MOODM_PREBUILT_ASAR ||
  "C:/Users/urite/.gemini/antigravity/brain/7cc65992-92a7-4652-9131-68fe031aef2b/scratch/app.asar.15136";

if (!fs.existsSync(unpackedDir)) {
  throw new Error(`Missing ${unpackedDir}. Run electron-builder --linux --dir first to fetch the Electron Linux runtime.`);
}
if (!fs.existsSync(scratchAsar)) {
  throw new Error(`Missing built app.asar at ${scratchAsar}`);
}

// 1. Prepare linux-unpacked cleanly
const oldBin = path.join(unpackedDir, "electron");
const newBin = path.join(unpackedDir, "moodm");
if (fs.existsSync(oldBin) && !fs.existsSync(newBin)) {
  fs.renameSync(oldBin, newBin);
} else if (fs.existsSync(oldBin) && fs.existsSync(newBin)) {
  fs.rmSync(oldBin, { force: true });
}

const resourcesDir = path.join(unpackedDir, "resources");
fs.mkdirSync(resourcesDir, { recursive: true });
fs.copyFileSync(scratchAsar, path.join(resourcesDir, "app.asar"));

const licenseSrc = path.join(electronRoot, "THIRD-PARTY-MOODM-LICENSE.txt");
if (fs.existsSync(licenseSrc)) {
  fs.copyFileSync(licenseSrc, path.join(resourcesDir, "THIRD-PARTY-MOODM-LICENSE.txt"));
}
const iconPngSrc = path.join(electronRoot, "build", "icon.png");
if (fs.existsSync(iconPngSrc)) {
  fs.copyFileSync(iconPngSrc, path.join(resourcesDir, "icon.png"));
}
const iconsDirSrc = path.join(electronRoot, "build", "icons");
const iconsDirDst = path.join(resourcesDir, "icons");
if (fs.existsSync(iconsDirSrc)) {
  fs.cpSync(iconsDirSrc, iconsDirDst, { recursive: true });
}

// Clean stray default_app.asar if present
const defaultAsar = path.join(resourcesDir, "default_app.asar");
if (fs.existsSync(defaultAsar)) fs.rmSync(defaultAsar, { force: true });

// 2. Launcher wrapper script (handles Wayland/X11 & unprivileged userns gracefully)
const launcherScript = `#!/usr/bin/env bash
set -euo pipefail
SELF_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
EXTRA_FLAGS=()
if [[ "\${XDG_SESSION_TYPE:-}" == "wayland" ]]; then
  EXTRA_FLAGS+=(--ozone-platform-hint=auto --enable-features=WaylandWindowDecorations)
fi
if [[ ! -u "$SELF_DIR/chrome-sandbox" ]]; then
  EXTRA_FLAGS+=(--no-sandbox)
fi
exec "$SELF_DIR/moodm" "\${EXTRA_FLAGS[@]}" "$@"
`;
fs.writeFileSync(path.join(unpackedDir, "moodm-launch.sh"), launcherScript.replace(/\r\n/g, "\n"), "utf8");

// 3. User-space installer & uninstaller scripts inside the tarball
const installSh = `#!/usr/bin/env bash
set -euo pipefail
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="\${HOME}/.local/opt/moodm"
BIN_DIR="\${HOME}/.local/bin"
DESKTOP_DIR="\${HOME}/.local/share/applications"
ICON_DIR="\${HOME}/.local/share/icons/hicolor"

echo "Instalando Moodm v${version} en $APP_DIR ..."
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR" "$BIN_DIR" "$DESKTOP_DIR"
cp -a "$SRC_DIR/." "$APP_DIR/"
chmod +x "$APP_DIR/moodm" "$APP_DIR/moodm-launch.sh" "$APP_DIR/chrome_crashpad_handler" "$APP_DIR/install.sh" "$APP_DIR/uninstall.sh" 2>/dev/null || true

ln -sf "$APP_DIR/moodm-launch.sh" "$BIN_DIR/moodm"

for size in 16 32 48 64 128 256 512; do
  if [[ -f "$APP_DIR/resources/icons/\${size}x\${size}.png" ]]; then
    mkdir -p "$ICON_DIR/\${size}x\${size}/apps"
    cp "$APP_DIR/resources/icons/\${size}x\${size}.png" "$ICON_DIR/\${size}x\${size}/apps/moodm.png"
  fi
done

cat > "$DESKTOP_DIR/moodm.desktop" <<EOF
[Desktop Entry]
Name=Moodm
Comment=Tu música, con contexto
Exec=$APP_DIR/moodm-launch.sh %U
Icon=moodm
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Player;
StartupWMClass=Moodm
MimeType=x-scheme-handler/moodm;
EOF

update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true
gtk-update-icon-cache -f -t "$ICON_DIR" 2>/dev/null || true

echo "Listo. Moodm v${version} quedó instalado."
echo "Ábrelo desde tu menú de aplicaciones o ejecutando: moodm"
`;
fs.writeFileSync(path.join(unpackedDir, "install.sh"), installSh.replace(/\r\n/g, "\n"), "utf8");

const uninstallSh = `#!/usr/bin/env bash
set -euo pipefail
rm -rf "\${HOME}/.local/opt/moodm"
rm -f "\${HOME}/.local/bin/moodm" "\${HOME}/.local/share/applications/moodm.desktop"
for size in 16 32 48 64 128 256 512; do
  rm -f "\${HOME}/.local/share/icons/hicolor/\${size}x\${size}/apps/moodm.png"
done
echo "Moodm desinstalado."
`;
fs.writeFileSync(path.join(unpackedDir, "uninstall.sh"), uninstallSh.replace(/\r\n/g, "\n"), "utf8");

// Helper: collect all files under a directory
function walkFiles(dir, base = "") {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, rel));
    } else if (entry.isFile()) {
      out.push({ full, rel });
    }
  }
  return out;
}

const EXEC_BASENAMES = new Set([
  "moodm",
  "moodm-launch.sh",
  "install.sh",
  "uninstall.sh",
  "chrome_crashpad_handler",
  "chrome-sandbox",
]);

function posixModeFor(rel) {
  const base = path.posix.basename(rel);
  if (EXEC_BASENAMES.has(base) || base.endsWith(".sh") || base.endsWith(".so") || base.includes(".so.")) {
    return 0o755;
  }
  return 0o644;
}

// Pure POSIX USTAR tar builder (guarantees exact 0755/0644 modes from Windows!)
function createPosixTarBuffer(entries) {
  const chunks = [];
  const dirSet = new Set();

  function addHeader(name, size, mode, typeflag) {
    const buf = Buffer.alloc(512, 0);
    let prefix = "";
    let shortName = name;
    if (Buffer.byteLength(name) > 100) {
      const slash = name.lastIndexOf("/", 155);
      if (slash > 0 && Buffer.byteLength(name.slice(slash + 1)) <= 100) {
        prefix = name.slice(0, slash);
        shortName = name.slice(slash + 1);
      }
    }
    buf.write(shortName, 0, 100, "utf8");
    buf.write(mode.toString(8).padStart(7, "0") + "\0", 100, 8, "ascii");
    buf.write("0000000\0", 108, 8, "ascii"); // uid 0
    buf.write("0000000\0", 116, 8, "ascii"); // gid 0
    buf.write(size.toString(8).padStart(11, "0") + "\0", 124, 12, "ascii");
    buf.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, "0") + "\0", 136, 12, "ascii");
    buf.fill(0x20, 148, 156); // checksum placeholder
    buf.write(typeflag, 156, 1, "ascii");
    buf.write("ustar\0", 257, 6, "ascii");
    buf.write("00", 263, 2, "ascii");
    buf.write("root", 265, 32, "ascii");
    buf.write("root", 297, 32, "ascii");
    if (prefix) buf.write(prefix, 345, 155, "utf8");

    let sum = 0;
    for (let i = 0; i < 512; i++) sum += buf[i];
    buf.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
    chunks.push(buf);
  }

  function ensureDirs(tarPath) {
    const parts = tarPath.split("/");
    parts.pop();
    let cur = "";
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      const dirKey = `${cur}/`;
      if (!dirSet.has(dirKey)) {
        dirSet.add(dirKey);
        addHeader(dirKey, 0, 0o755, "5");
      }
    }
  }

  for (const e of entries) {
    ensureDirs(e.tarPath);
    const data = e.data ?? fs.readFileSync(e.full);
    addHeader(e.tarPath, data.length, e.mode, "0");
    chunks.push(data);
    const rem = data.length % 512;
    if (rem !== 0) chunks.push(Buffer.alloc(512 - rem, 0));
  }

  chunks.push(Buffer.alloc(1024, 0)); // EOF blocks
  return Buffer.concat(chunks);
}

// 4. Build Moodm-v<version>-Linux-x64.tar.gz
const allUnpacked = walkFiles(unpackedDir);
const tarEntries = allUnpacked.map((f) => ({
  full: f.full,
  tarPath: `Moodm-v${version}-Linux-x64/${f.rel}`,
  mode: posixModeFor(f.rel),
}));

const tarGzPath = path.join(releaseDir, `Moodm-v${version}-Linux-x64.tar.gz`);
console.log(`Building ${path.basename(tarGzPath)} (${tarEntries.length} files)...`);
const tarBuf = createPosixTarBuffer(tarEntries);
const tarGzBuf = zlib.gzipSync(tarBuf, { level: 6 });
fs.writeFileSync(tarGzPath, tarGzBuf);

// 5. Build native Debian/Ubuntu .deb package: moodm_<version>_amd64.deb
const debPath = path.join(releaseDir, `moodm_${version}_amd64.deb`);
console.log(`Building ${path.basename(debPath)}...`);

const debDataEntries = [];
let installedBytes = 0;

for (const f of allUnpacked) {
  const st = fs.statSync(f.full);
  installedBytes += st.size;
  debDataEntries.push({
    full: f.full,
    tarPath: `./opt/Moodm/${f.rel}`,
    mode: posixModeFor(f.rel),
  });
}

// /usr/bin/moodm wrapper
const usrBinWrapper = Buffer.from(
  `#!/usr/bin/env bash\nexec /opt/Moodm/moodm-launch.sh "$@"\n`,
  "utf8",
);
debDataEntries.push({
  tarPath: "./usr/bin/moodm",
  data: usrBinWrapper,
  mode: 0o755,
});

// /usr/share/applications/moodm.desktop
const debDesktop = Buffer.from(
  `[Desktop Entry]
Name=Moodm
Comment=Tu música, con contexto
Exec=/opt/Moodm/moodm-launch.sh %U
Icon=moodm
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Player;
StartupWMClass=Moodm
MimeType=x-scheme-handler/moodm;
`,
  "utf8",
);
debDataEntries.push({
  tarPath: "./usr/share/applications/moodm.desktop",
  data: debDesktop,
  mode: 0o644,
});

// /usr/share/icons/hicolor/<size>x<size>/apps/moodm.png
for (const sz of [16, 32, 48, 64, 128, 256, 512]) {
  const iconFile = path.join(iconsDirSrc, `${sz}x${sz}.png`);
  if (fs.existsSync(iconFile)) {
    debDataEntries.push({
      full: iconFile,
      tarPath: `./usr/share/icons/hicolor/${sz}x${sz}/apps/moodm.png`,
      mode: 0o644,
    });
  }
}

const dataTarGz = zlib.gzipSync(createPosixTarBuffer(debDataEntries), { level: 6 });

const installedKb = Math.ceil(installedBytes / 1024);
const controlFile = Buffer.from(
  `Package: moodm
Version: ${version}
Section: sound
Priority: optional
Architecture: amd64
Installed-Size: ${installedKb}
Depends: libgtk-3-0, libnotify4, libnss3, libxss1, libxtst6, xdg-utils, libatspi2.0-0, libuuid1, libsecret-1-0
Recommends: playerctl
Maintainer: Moodm <soporte@moodm.app>
Homepage: https://moodm.app
Description: Moodm — tu musica, con contexto
 Escritorio de Moodm para Linux con deteccion nativa MPRIS2, letras sincronizadas, Replay, Playlists y conexiones con Spotify, Apple Music y YouTube.
`,
  "utf8",
);

const postinst = Buffer.from(
  `#!/bin/sh
set -e
if [ -f /opt/Moodm/chrome-sandbox ]; then
  chmod 4755 /opt/Moodm/chrome-sandbox || true
fi
update-desktop-database /usr/share/applications 2>/dev/null || true
gtk-update-icon-cache -f -t /usr/share/icons/hicolor 2>/dev/null || true
`,
  "utf8",
);

const controlTarGz = zlib.gzipSync(
  createPosixTarBuffer([
    { tarPath: "./control", data: controlFile, mode: 0o644 },
    { tarPath: "./postinst", data: postinst, mode: 0o755 },
  ]),
  { level: 6 },
);

function arMember(name, data) {
  const mtime = String(Math.floor(Date.now() / 1000)).padEnd(12, " ");
  const header = Buffer.from(
    name.padEnd(16, " ") +
      mtime +
      "0     " +
      "0     " +
      "100644  " +
      String(data.length).padEnd(10, " ") +
      "`\n",
    "ascii",
  );
  const pad = data.length % 2 === 1 ? Buffer.from("\n", "ascii") : Buffer.alloc(0);
  return Buffer.concat([header, data, pad]);
}

const debBuf = Buffer.concat([
  Buffer.from("!<arch>\n", "ascii"),
  arMember("debian-binary", Buffer.from("2.0\n", "ascii")),
  arMember("control.tar.gz", controlTarGz),
  arMember("data.tar.gz", dataTarGz),
]);
fs.writeFileSync(debPath, debBuf);

function sha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

// Keep reference to tar import unused warning away
void tar;

console.log("\n=== LINUX BUILD COMPLETE ===");
for (const p of [tarGzPath, debPath]) {
  const st = fs.statSync(p);
  console.log(`${path.basename(p)} | ${(st.size / 1024 / 1024).toFixed(2)} MB | SHA256=${sha256(p)}`);
}
