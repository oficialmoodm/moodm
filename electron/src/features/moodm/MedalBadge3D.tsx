import { useState } from 'react';

export type MedalTier = 'copper' | 'silver' | 'gold' | 'obsidian';

export function resolveMedalTier(index: number): MedalTier {
  if ([5, 6, 7, 15].includes(index)) return 'obsidian';
  if ([3, 4, 11, 12].includes(index)) return 'gold';
  if ([1, 2, 9, 10].includes(index)) return 'silver';
  return 'copper';
}

export function MedalBadge3D({index,title,unlocked,progressPct=0,compact=false}:{index:number;title:string;unlocked:boolean;progressPct?:number;compact?:boolean}) {
 const [details,setDetails]=useState(false);
 return <button type="button" className="mo-medal-button" data-locked={!unlocked} style={{maxWidth:compact?100:200}} aria-label={`${title}: ${unlocked?'Desbloqueada':`${progressPct}% completado`}`} aria-expanded={details} onClick={()=>setDetails(!details)}>
 <img className="mo-medal-render" src={index===15?"media/mo/mo-companion-medal.png":`media/mo/medal-${String(index%20+1).padStart(2,'0')}.png`} alt={title} loading="lazy"/>
 {details&&<span>{title} · {unlocked?'Desbloqueada':`${progressPct}% completado`}</span>}
 </button>;
}
