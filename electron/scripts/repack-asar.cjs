const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const distDir = path.join(rootDir, 'dist');
const distElectronDir = path.join(rootDir, 'dist-electron');

const releaseAsar = path.join(rootDir, 'release', 'win-unpacked', 'resources', 'app.asar');
const appAsar = path.join('C:', 'Users', 'urite', 'AppData', 'Local', 'Moodm', 'App', 'resources', 'app.asar');
const programsAsar = path.join('C:', 'Users', 'urite', 'AppData', 'Local', 'Programs', 'Moodm', 'resources', 'app.asar');
const workAsar = path.resolve(rootDir, '..', 'work', `moodm-v${rootPkg.version}-win-unpacked`, 'resources', 'app.asar');
const workAsarPrev = path.resolve(rootDir, '..', 'work', 'moodm-v15.0.2-win-unpacked', 'resources', 'app.asar');

function grantAppContainerAcl(targetRoot) {
  if (process.platform !== 'win32' || !fs.existsSync(targetRoot)) return;
  try {
    execSync(`icacls "${targetRoot}" /grant *S-1-15-2-1:(OI)(CI)(RX) /T`, { stdio: 'ignore' });
  } catch {}
}

const tempExtractDir = path.join(process.env.TEMP || 'C:\\Temp', 'moodm-asar-unpack');

console.log('1. Cleaning temp directory:', tempExtractDir);
if (fs.existsSync(tempExtractDir)) {
  fs.rmSync(tempExtractDir, { recursive: true, force: true });
}
fs.mkdirSync(tempExtractDir, { recursive: true });

const sourceAsar = fs.existsSync(releaseAsar)
  ? releaseAsar
  : (fs.existsSync(workAsar) ? workAsar : (fs.existsSync(workAsarPrev) ? workAsarPrev : appAsar));

console.log('2. Extracting app.asar from:', sourceAsar);
execSync(`npx asar extract "${sourceAsar}" "${tempExtractDir}"`, { stdio: 'inherit' });

console.log('3. Copying fresh dist to extracted asar...');
const targetDist = path.join(tempExtractDir, 'dist');
if (fs.existsSync(targetDist)) {
  fs.rmSync(targetDist, { recursive: true, force: true });
}
fs.cpSync(distDir, targetDist, { recursive: true });

console.log('4. Copying fresh dist-electron to extracted asar...');
const targetDistElectron = path.join(tempExtractDir, 'dist-electron');
if (fs.existsSync(targetDistElectron)) {
  fs.rmSync(targetDistElectron, { recursive: true, force: true });
}
fs.cpSync(distElectronDir, targetDistElectron, { recursive: true });

const extractedPkgPath = path.join(tempExtractDir, 'package.json');
if (fs.existsSync(extractedPkgPath)) {
  const extractedPkg = JSON.parse(fs.readFileSync(extractedPkgPath, 'utf8'));
  extractedPkg.version = rootPkg.version;
  fs.writeFileSync(extractedPkgPath, JSON.stringify(extractedPkg, null, 2) + '\n', 'utf8');
}

const tempPackedAsar = path.join(process.env.TEMP || 'C:\\Temp', 'app-new.asar');
if (fs.existsSync(tempPackedAsar)) {
  fs.rmSync(tempPackedAsar, { force: true });
}

console.log('5. Packing new app.asar...');
execSync(`npx asar pack "${tempExtractDir}" "${tempPackedAsar}"`, { stdio: 'inherit' });

console.log('6. Replacing release win-unpacked asar...');
if (fs.existsSync(path.dirname(releaseAsar))) {
  fs.copyFileSync(tempPackedAsar, releaseAsar);
}

if (fs.existsSync(path.dirname(workAsar))) {
  fs.copyFileSync(tempPackedAsar, workAsar);
  console.log('Successfully updated work unpacked asar!');
}

console.log('7. Replacing installed App asar...');
try {
  // Ensure no stale Moodm.exe process is locking app.asar
  try { execSync('taskkill /F /IM Moodm.exe 2>nul'); } catch {}
  fs.copyFileSync(tempPackedAsar, appAsar);
  console.log('Successfully updated installed App asar! Size:', fs.statSync(appAsar).size);
} catch (e) {
  console.warn('Could not update App asar directly, retrying after 1s:', e.message);
  execSync('timeout /t 1 /nobreak >nul 2>&1');
  try { execSync('taskkill /F /IM Moodm.exe 2>nul'); } catch {}
  fs.copyFileSync(tempPackedAsar, appAsar);
  console.log('Successfully updated installed App asar on retry! Size:', fs.statSync(appAsar).size);
}

if (fs.existsSync(path.dirname(programsAsar))) {
  console.log('8. Replacing Programs installed asar...');
  try {
    try { execSync('taskkill /F /IM Moodm.exe 2>nul'); } catch {}
    fs.copyFileSync(tempPackedAsar, programsAsar);
    console.log('Successfully updated Programs asar! Size:', fs.statSync(programsAsar).size);
  } catch (e) {
    console.warn('Could not update Programs asar directly, retrying after 1s:', e.message);
    execSync('timeout /t 1 /nobreak >nul 2>&1');
    try { execSync('taskkill /F /IM Moodm.exe 2>nul'); } catch {}
    fs.copyFileSync(tempPackedAsar, programsAsar);
    console.log('Successfully updated Programs asar on retry! Size:', fs.statSync(programsAsar).size);
  }
  grantAppContainerAcl(path.resolve(programsAsar, '..', '..'));
}
grantAppContainerAcl(path.resolve(appAsar, '..', '..'));
grantAppContainerAcl(path.resolve(releaseAsar, '..', '..'));
if (fs.existsSync(workAsar)) grantAppContainerAcl(path.resolve(workAsar, '..', '..'));

console.log('Cleaning up temp files...');
fs.rmSync(tempExtractDir, { recursive: true, force: true });
fs.rmSync(tempPackedAsar, { force: true });
console.log('DONE!');
