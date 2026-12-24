"use client";
import { useEffect, useRef, useState } from "react";
type Result = { artistId?:number;trackId?:number;collectionId?:number;artistName?:string;trackName?:string;collectionName?:string;artistLinkUrl?:string;trackViewUrl?:string;collectionViewUrl?:string };
const kinds = { Artistas: "musicArtist", Canciones: "song", Álbumes: "album" };
export function MusicSearch(){
 const [query,setQuery]=useState("");const [kind,setKind]=useState<keyof typeof kinds>("Artistas");
 const [results,setResults]=useState<Result[]>([]);const [status,setStatus]=useState("");const [busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 function changeKind(next:keyof typeof kinds){pending.current?.abort();pending.current=null;setKind(next);setResults([]);setStatus("");setBusy(false);}
 async function search(e:React.FormEvent){
  e.preventDefault();pending.current?.abort();if(query.trim().length<2){setStatus("Escribe al menos dos letras.");return;}
  const controller=new AbortController();pending.current=controller;setBusy(true);setResults([]);setStatus("Buscando…");
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const params=new URLSearchParams({media:"music",country:"MX",limit:"18",entity:kinds[kind],term:query.trim()});
   const response=await fetch("https://itunes.apple.com/search?"+params,{signal:controller.signal});
   if(!response.ok)throw new Error("catalog");const data=await response.json();if(controller.signal.aborted)return;
   setResults(data.results??[]);setStatus(data.results?.length?`${data.results.length} resultados · ${kind}`:"Sin coincidencias. Prueba otro nombre.");
  }catch{if(pending.current===controller)setStatus("No pudimos consultar el catálogo. Inténtalo de nuevo.");}
  finally{clearTimeout(timeout);if(pending.current===controller)setBusy(false);}
 }
 return <section className="music-search" aria-label="Buscar música"><span className="eyebrow">ENCUENTRA TU PRÓXIMA ESCUCHA</span><h2>Un nombre. Un universo.</h2><p>Cantantes, canciones y álbumes del catálogo de Apple. En la app también puedes buscar en tu biblioteca local con Ctrl + K.</p>
 <div className="tabs" role="group" aria-label="Tipo de búsqueda">{Object.keys(kinds).map(k=><button key={k} aria-pressed={kind===k} onClick={()=>changeKind(k as keyof typeof kinds)}>{k}</button>)}</div>
 <form onSubmit={search} className="music-search-form"><label className="searchbox"><span className="sr-only">Buscar música</span><input value={query} maxLength={120} onChange={e=>setQuery(e.target.value)} placeholder="Busca un artista, canción o álbum…"/></label><button className="button primary" disabled={busy} type="submit">{busy?"Buscando…":"Buscar"}</button></form>
 <p className="preview-caption">Solo se envía tu búsqueda a Apple al pulsar Buscar.</p><p role="status" aria-live="polite">{status}</p>
 <div className="music-results">{results.map((r,i)=>{const name=kind==="Artistas"?r.artistName:kind==="Canciones"?r.trackName:r.collectionName;const url=kind==="Artistas"?r.artistLinkUrl:kind==="Canciones"?r.trackViewUrl:r.collectionViewUrl;let safe=false;try{const u=new URL(url??"");safe=u.protocol==="https:"&&["music.apple.com","itunes.apple.com"].includes(u.hostname);}catch{}
 return <article key={`${r.trackId??r.collectionId??r.artistId}-${i}`}><span className="eyebrow">{kind}</span><h3>{name}</h3><p>{r.artistName}</p>{kind==="Canciones"&&<p>{r.collectionName}</p>}{safe&&<a href={url} target="_blank" rel="noopener noreferrer">Ver en Apple Music ↗</a>}</article>;})}</div></section>;
}
