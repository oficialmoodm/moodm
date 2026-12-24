import { describe,it,expect } from 'vitest';
import { buildReplay } from './replayModel';
import type { ListeningSession } from './state';
const row=(id:string,date:string,ms=60000):ListeningSession=>({Id:id,TrackId:'song',Title:'Song',Artist:'Artist',Album:'Album',Source:'test',StartedAt:date,ListenedMs:ms,PositionEndMs:ms,DurationMs:180000,Genres:['Rock','Pop']});
describe('Replay calendar and totals',()=>{
  it('uses exclusive next-month boundary and ignores excluded or duplicated sessions',()=>{
    const a=row('a',new Date(2026,0,31,23,59).toISOString());
    const b=row('b',new Date(2026,1,1).toISOString());
    const result=buildReplay([a,a,b,{...a,Id:'excluded',Excluded:true}],2026,0);
    expect(result.ms).toBe(60000);expect(result.days).toBe(1);expect(result.buckets[30]).toBe(60000);expect(result.tracks[0].plays).toBe(1);
  });
  it('preserves legitimate repeat listens and divides multi-genre time without inflating totals',()=>{
    const result=buildReplay([row('a',new Date(2026,2,1).toISOString()),row('b',new Date(2026,2,2).toISOString())],2026);
    expect(result.ms).toBe(120000);expect(result.tracks[0].plays).toBe(2);expect(result.genres.reduce((n,g)=>n+g[1],0)).toBe(result.ms);expect(result.buckets).toHaveLength(12);
  });
  it('ignores invalid dates and invalid durations',()=>{
    expect(buildReplay([row('a','invalid'),row('b',new Date(2026,0,1).toISOString(),NaN)],2026).ms).toBe(0);
  });
});
