const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const root = __dirname;
const electronPkgPath = path.join(root, 'electron', 'package.json');
const electronPkg = JSON.parse(fs.readFileSync(electronPkgPath, 'utf8'));
const version = process.argv[2] || electronPkg.version || '11.3.2';

const stage = path.join(root, 'temp-asar-stage');
if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({
  name: '@moodm/desktop',
  version: version,
  type: 'module',
  main: 'dist-electron/main.js'
}, null, 2));

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const item of fs.readdirSync(src)) {
    const s = path.join(src, item);
    const d = path.join(dest, item);
    if (fs.statSync(s).isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

copyDir(path.join(root, 'electron', 'dist'), path.join(stage, 'dist'));
copyDir(path.join(root, 'electron', 'dist-electron'), path.join(stage, 'dist-electron'));
if (fs.existsSync(path.join(root, 'electron', 'data'))) {
  copyDir(path.join(root, 'electron', 'data'), path.join(stage, 'data'));
}

console.log('Staged files successfully. Packing app.asar...');
const targetDir = path.join(root, 'work', `moodm-v${version}-win-unpacked`, 'resources');
if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
const targetAsar = path.join(targetDir, 'app.asar');

cp.execSync(`npx @electron/asar pack "${stage}" "${targetAsar}"`, { stdio: 'inherit' });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`Packed app.asar successfully for v${version}!`);

// Deploy mesh.exe outside app.asar into extraResources
const releaseMeshBin = path.join(root, 'mesh', 'target', 'release', 'mesh.exe');
if (fs.existsSync(releaseMeshBin)) {
  const stagingMeshDir = path.join(targetDir, 'mesh');
  if (!fs.existsSync(stagingMeshDir)) fs.mkdirSync(stagingMeshDir, { recursive: true });
  const stagingMeshBin = path.join(stagingMeshDir, 'mesh.exe');
  fs.copyFileSync(releaseMeshBin, stagingMeshBin);
  console.log(`Placed mesh.exe outside app.asar into ${stagingMeshBin}`);
}

const installedAsarDir = path.join(process.env.LOCALAPPDATA || '', 'Moodm', 'App', 'resources');
if (fs.existsSync(installedAsarDir)) {
  const installedAsar = path.join(installedAsarDir, 'app.asar');
  try {
    fs.copyFileSync(targetAsar, installedAsar);
    console.log(`Copied updated app.asar directly to ${installedAsar}`);
  } catch (err) {
    console.warn(`Warning: Could not copy directly to installed location (Moodm may be running): ${err.message}`);
  }

  if (fs.existsSync(releaseMeshBin)) {
    const installedMeshDir = path.join(installedAsarDir, 'mesh');
    if (!fs.existsSync(installedMeshDir)) fs.mkdirSync(installedMeshDir, { recursive: true });
    const installedMeshBin = path.join(installedMeshDir, 'mesh.exe');
    try {
      fs.copyFileSync(releaseMeshBin, installedMeshBin);
      console.log(`Copied validated mesh.exe directly to ${installedMeshBin}`);
    } catch (err) {
      console.warn(`Warning: Could not copy mesh.exe to installed resources: ${err.message}`);
    }
  }
}
