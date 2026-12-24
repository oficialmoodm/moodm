import { expect,it } from 'vitest';
import { completedRecent } from './recent';
import type { ListeningSession } from './state';
it('keeps one completed track and hides fragments or partial listens without changing history',()=>{
 const rows=[{Id:'a',TrackId:'t',Title:'Song',Artist:'Artist',StartedAt:'2026-10-23',EndedAt:'2026-10-23',DurationMs:200000,ListenedMs:200000},{Id:'b',TrackId:'t',Title:'Song',Artist:'Artist',StartedAt:'2026-10-22',EndedAt:'2026-10-22',DurationMs:200000,ListenedMs:200000},{Id:'c',TrackId:'x',Title:'Partial',Artist:'Artist',StartedAt:'2026-10-23',EndedAt:'2026-10-23',DurationMs:200000,ListenedMs:45000}] as ListeningSession[];
 expect(completedRecent(rows).map(s=>s.Id)).toEqual(['a']);expect(rows).toHaveLength(3);
});
