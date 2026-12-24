import fs from 'node:fs';

const content = fs.readFileSync('C:/Users/urite/AppData/Roaming/@moodm/desktop/Local Storage/leveldb/000003.log', 'latin1');
const idx = content.indexOf('"user":');
console.log(content.substring(idx, idx + 400));
