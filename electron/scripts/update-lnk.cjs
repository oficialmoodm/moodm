const path = require('path');
const { execSync } = require('child_process');

const targetExe = 'C:\\Users\\urite\\AppData\\Local\\Moodm\\App\\Moodm.exe';
const appDir = 'C:\\Users\\urite\\AppData\\Local\\Moodm\\App';
const iconPath = 'C:\\Users\\urite\\AppData\\Local\\Moodm\\App\\moodm.ico';
const desktopDir = path.join(process.env.USERPROFILE, 'Desktop');
const lnkPath = path.join(desktopDir, 'Moodm.lnk');

const psScript = `
$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut("${lnkPath}")
$shortcut.TargetPath = "${targetExe}"
$shortcut.WorkingDirectory = "${appDir}"
$shortcut.IconLocation = "${iconPath},0"
$shortcut.Description = "Moodm Desktop"
$shortcut.Save()
`;

execSync(`powershell -NoProfile -Command "${psScript.replace(/\n/g, '; ')}"`, { stdio: 'inherit' });
console.log('Fixed shortcut successfully created at:', lnkPath);
