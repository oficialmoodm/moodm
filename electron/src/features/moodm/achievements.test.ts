import { describe, expect, it } from 'vitest';
import { evaluateAchievements } from './achievements';
import type { ListeningSession } from './state';
const session=(changes:Partial<ListeningSession>={}):ListeningSession=>({Id:'1',TrackId:'track',Title:'Song',Artist:'Artist',Album:'Album',Source:'Spotify',StartedAt:'2026-10-17T12:00:00Z',EndedAt:'2026-10-17T12:01:00Z',ListenedMs:7_200_000,PositionEndMs:0,DurationMs:0,...changes});
describe('medallas originales de Moodm',()=>{
 it('desbloquea por tiempo solo con sesiones terminadas y no excluidas',()=>{
  const find=(rows:ListeningSession[])=>evaluateAchievements(rows).find(a=>a.name==='Primer ritmo')!;
  expect(find([session()]).unlocked).toBe(true);
  expect(find([session({Excluded:true}),session({EndedAt:null})]).progress).toBe(0);
 });
 it('cuenta artistas sin distinguir mayúsculas y detecta repeticiones',()=>{
  const result=evaluateAchievements([session({Artist:'Artist',RepeatCandidate:true}),session({Id:'2',Artist:'artist'})]);
  expect(result.find(a=>a.name==='Voces nuevas')?.progress).toBe(1);
  expect(result.find(a=>a.name==='En rotación')?.progress).toBe(1);
 });
 it('calcula Constancia por días seguidos y Nocturno por intersección real de horario',()=>{
  const d1=new Date(2026,9,10,12,0,0).toISOString();
  const d1End=new Date(2026,9,10,12,30,0).toISOString();
  const d2=new Date(2026,9,11,12,0,0).toISOString();
  const d2End=new Date(2026,9,11,12,30,0).toISOString();
  const d4=new Date(2026,9,13,21,30,0).toISOString();
  const d4End=new Date(2026,9,13,23,30,0).toISOString();
  const result=evaluateAchievements([
   session({Id:'a',StartedAt:d1,EndedAt:d1End,ListenedMs:1_800_000}),
   session({Id:'b',StartedAt:d2,EndedAt:d2End,ListenedMs:1_800_000}),
   session({Id:'c',StartedAt:d4,EndedAt:d4End,ListenedMs:7_200_000}),
  ]);
  expect(result.find(a=>a.name==='Constancia')?.progress).toBe(2);
  expect(result.find(a=>a.name==='Nocturno')?.progress).toBeCloseTo(1.5,2);
 });
});
