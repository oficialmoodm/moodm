const fs = require('fs');
const lines = fs.readFileSync('C:/Users/urite/.gemini/antigravity/brain/7cc65992-92a7-4652-9131-68fe031aef2b/.system_generated/logs/transcript.jsonl', 'utf8').split('\n');

for (let i = 0; i < lines.length; i++) {
  if (!lines[i].trim()) continue;
  try {
    const obj = JSON.parse(lines[i]);
    if (obj.step_index >= 21935 && obj.step_index <= 21938) {
      console.log('--- STEP ' + obj.step_index + ' (' + obj.type + ') ---');
      if (obj.content) console.log(obj.content.slice(0, 1500));
    }
  } catch(e) {}
}
