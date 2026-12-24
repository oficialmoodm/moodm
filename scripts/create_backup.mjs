import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function sha256(filePath) {
  const data = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(data).digest('hex');
}

const localAppData = process.env.LOCALAPPDATA || '';
const appData = process.env.APPDATA || '';

const now = new Date();
const timestamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const backupDir = path.join(localAppData, 'Moodm', 'Backups', `pre-p02-${timestamp}`);
fs.mkdirSync(backupDir, { recursive: true });

const appDir = path.join(localAppData, 'Moodm', 'App');
const asarPath = path.join(appDir, 'resources', 'app.asar');
const meshResDir = path.join(appDir, 'resources', 'mesh');

const candidateDbs = [
  path.join(appData, 'Moodm', 'moodm.db'),
  path.join(appData, '@moodm', 'desktop', 'moodm.db'),
  path.join(localAppData, 'Moodm', 'moodm.db'),
];

let foundDb = null;
for (const c of candidateDbs) {
  if (fs.existsSync(c)) {
    foundDb = c;
    break;
  }
}

const manifest = {
  createdAt: now.toISOString(),
  phase: 'P0.2 — Pre-packaging backup',
  backupDir,
  files: {},
};

if (fs.existsSync(asarPath)) {
  const dest = path.join(backupDir, 'app.asar');
  fs.copyFileSync(asarPath, dest);
  manifest.files['app.asar'] = {
    source: asarPath,
    sha256: sha256(dest),
    size: fs.statSync(dest).size,
  };
  console.log(`Backed up app.asar -> ${dest}`);
}

if (fs.existsSync(meshResDir)) {
  const destMeshDir = path.join(backupDir, 'mesh');
  fs.mkdirSync(destMeshDir, { recursive: true });
  for (const item of fs.readdirSync(meshResDir)) {
    const s = path.join(meshResDir, item);
    const d = path.join(destMeshDir, item);
    fs.copyFileSync(s, d);
    manifest.files[`mesh/${item}`] = {
      source: s,
      sha256: sha256(d),
      size: fs.statSync(d).size,
    };
  }
  console.log(`Backed up resources/mesh -> ${destMeshDir}`);
}

if (foundDb) {
  const destDb = path.join(backupDir, 'moodm.db');
  fs.copyFileSync(foundDb, destDb);
  manifest.files['moodm.db'] = {
    source: foundDb,
    sha256: sha256(destDb),
    size: fs.statSync(destDb).size,
  };
  console.log(`Backed up moodm.db -> ${destDb} (SHA256: ${manifest.files['moodm.db'].sha256})`);
}

// Write rollback script
const rollbackPs1 = `
# MOODM MESH 0.7.1 - Rollback Script
$ErrorActionPreference = 'Stop'
Write-Host 'Deteniendo Moodm...'
Stop-Process -Name Moodm -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1

$appDir = "$env:LOCALAPPDATA\\Moodm\\App"
$backupDir = $PSScriptRoot

Write-Host 'Restaurando app.asar...'
Copy-Item "$backupDir\\app.asar" "$appDir\\resources\\app.asar" -Force

if (Test-Path "$backupDir\\mesh") {
  Write-Host 'Restaurando resources/mesh...'
  Copy-Item "$backupDir\\mesh" "$appDir\\resources\\mesh" -Recurse -Force
}

Write-Host 'Restauracion completada exitosamente.'
`;

fs.writeFileSync(path.join(backupDir, 'rollback.ps1'), rollbackPs1.trim(), 'utf8');
fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

console.log('Backup manifest created successfully:', manifest);
