"use client";
import { useState } from "react";
import { BarChart3, Home, Library, Disc3, Users, Music2, Clock3, Settings2, Heart, ArrowUpRight } from "lucide-react";
const periods={Hoy:{time:"2 h 14 min",plays:"38",artists:"16",genre:35},Semana:{time:"12 h 38 min",plays:"214",artists:"62",genre:31},Mes:{time:"48 h 27 min",plays:"1,284",artists:"387",genre:28},Año:{time:"526 h 12 min",plays:"9,406",artists:"1,203",genre:25}};
export function Dashboard({compact=false}:{compact?:boolean}){
 const [period,setPeriod]=useState<keyof typeof periods>("Mes"); const data=periods[period];
 return <div className={"dashboard "+(compact?"compact":"")} aria-label="Vista ilustrativa del futuro panel de Moodm">
 <aside className="dash-sidebar"><span className="dash-logo">moodm.</span>{[[Home,"Inicio"],[BarChart3,"Estadísticas"],[Library,"Biblioteca"],[Users,"Artistas"],[Disc3,"Álbumes"],[Music2,"Canciones"],[Clock3,"Línea de tiempo"]].map(([Icon,label],i)=>{const C=Icon as typeof Home;return <div className={i===0?"selected":""} key={label as string}><C size={13}/><span>{label as string}</span></div>})}<div className="dash-settings"><Settings2 size={13}/><span>Configuración</span></div></aside>
 <div className="dash-content"><div className="dash-top"><h3>Tu música, con contexto.</h3><span className="preview-tag">VISTA PREVIA</span></div>
 <div className="periods" role="group" aria-label="Periodo del ejemplo">{Object.keys(periods).map(p=><button key={p} aria-pressed={period===p} onClick={()=>setPeriod(p as keyof typeof periods)}>{p}</button>)}</div>
 <div className="dash-grid"><div className="dash-card"><p>Tiempo escuchado</p><strong>{data.time}</strong><small>Tu tiempo, canción a canción</small><div className="bars" aria-label={"Tiempo por día de ejemplo en "+period}>{Array.from({length:28},(_,i)=><i key={i} style={{height:((i*17+period.length*11)%62+18)+"%"}}/>)}</div><div className="chart-axis"><span>01</span><span>{period}</span><span>28</span></div></div>
 <div className="dash-card"><p>Tu género más escuchado</p><div className="genre-demo"><div className="donut"><span>Indie Rock<strong>{data.genre}%</strong></span></div><div className="legend">{[["Indie Rock","#9baed3"],["Hip Hop","#81a7b4"],["Alternative","#81bca4"],["Electronic","#d8b777"],["Pop","#c67c77"]].map(([name,color])=><span key={name}><i style={{background:color}}/>{name}</span>)}</div></div></div></div>
 <div className="dash-bottom"><div><Music2 size={17}/><small>Reproducciones</small><strong>{data.plays}</strong></div><div><Users size={17}/><small>Artistas diferentes</small><strong>{data.artists}</strong></div><div><Heart size={17}/><small>Más repetida</small><strong>Space Song</strong></div></div>
 <div className="dash-foot"><span>Tu música también te define.</span><ArrowUpRight size={14}/></div></div></div>
}
