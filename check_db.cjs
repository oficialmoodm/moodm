const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const p = path.join(process.env.LOCALAPPDATA, 'Moodm', 'WindowsMvp', 'moodm.db');
const tempCopy = path.join(process.env.TEMP, 'moodm_inspect.db');
fs.copyFileSync(p, tempCopy);
const db = new DatabaseSync(tempCopy);
console.log('Tables:', db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all());
try {
  console.log('Settings:', db.prepare("SELECT * FROM settings").all());
} catch (e) {
  console.log('Settings err:', e.message);
}
db.close();
fs.unlinkSync(tempCopy);
