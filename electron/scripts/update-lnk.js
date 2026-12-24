const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const targetExe = 'C:\\Users\\urite\\AppData\\Local\\Moodm\\App\\Moodm.exe';
const appDir = 'C:\\Users\\urite\\AppData\\Local\\Moodm\\App';
const iconPath = 'C:\\Users\\urite\\AppData\\Local\\Moodm\\App\\moodm.ico';
const desktopDir = path.join(process.env.USERPROFILE, 'Desktop');
const lnkPath = path.join(desktopDir, 'Moodm.lnk');

const vbsScript = `
Set oWS = WScript.CreateObject("WScript.Shell")
sLinkFile = "${lnkPath.replace(/\\/g, '\\\\')}"
Set oLink = oWS.CreateShortcut(sLinkFile)
oLink.TargetPath = "${targetExe.replace(/\\/g, '\\\\')}"
oLink.WorkingDirectory = "${appDir.replace(/\\/g, '\\\\')}"
oLink.Description = "Moodm Desktop"
oLink.IconLocation = "${iconPath.replace(/\\/g, '\\\\')},0"
oLink.Save
`;

const vbsFile = path.join(process.env.TEMP, 'update_moodm_lnk.vbs');
fs.writeFileSync(vbsFile, vbsScript, 'utf8');

try {
  execSync(`cscript //nologo "${vbsFile}"`);
  console.log('Shortcut successfully created/updated at:', lnkPath);
} finally {
  try { fs.unlinkSync(vbsFile); } catch(e) {}
}
