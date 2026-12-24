import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

const dbPath = 'c:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/recovery/shadowcopy3-2026-10-18-0111/original-history-consolidated.db';
const db = new DatabaseSync(dbPath);
const row = db.prepare("SELECT payload FROM listening_sessions WHERE id='106f1f06b52e422084fcd8271472ce9a'").get();
console.log('Payload:', row?.payload);
