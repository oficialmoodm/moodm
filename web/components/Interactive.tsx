"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { 
  Search, ArrowUpRight, Copy, Mail, Monitor, CheckCircle2, 
  Terminal, ShieldCheck, Sparkles, Award, AlertTriangle, 
  HelpCircle, ArrowRight, ExternalLink 
} from "lucide-react";
import { articles } from "@/lib/content";

export function SupportSearch(){
  const [query,setQuery]=useState("");
  const clean=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const results=articles.filter(a=>clean(a.title+" "+a.category+" "+a.summary).includes(clean(query)));
  return (
    <>
      <label className="searchbox">
        <Search size={21}/>
        <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar en soporte…" aria-label="Buscar en soporte"/>
      </label>
      <p className="sr-only" role="status">{results.length} artículos encontrados</p>
      <div className="article-grid">
        {results.map(a=>(
          <Link className="article-link" href={"/soporte/"+a.slug} key={a.slug}>
            <span className="eyebrow">{a.category}</span>
            <h2>{a.title}</h2>
            <p>{a.summary}</p>
            <ArrowUpRight size={19}/>
          </Link>
        ))}
      </div>
      {!results.length&&<div className="callout">No encontramos artículos con esa búsqueda. Prueba con «medallas», «perfil» o «privacidad».</div>}
    </>
  );
}

const libraryTabs: Record<string,[string,string]>={
  Artistas:["Conoce al artista.\nConoce tu historia con él.","Biografía, discografía y colaboraciones, junto al tiempo que has pasado escuchando su música."],
  Álbumes:["Un álbum.\nMuchos momentos.","Explora cada disco y descubre cuáles se han convertido en parte de tu vida."],
  Canciones:["Esa canción\na la que siempre vuelves.","Una ficha para cada tema: información, escuchas, duración y repeticiones."],
  Géneros:["Tu música cambia.\nTus géneros también.","La distribución se calculará por tiempo escuchado, sin dar el mismo peso a una escucha de diez segundos y a una de cinco minutos."],
  Favoritos:["Lo que eliges.\nLo que redescubres.","Favorita personal y favorita estimada serán conceptos separados. Moodm no decide tus gustos por ti."],
  Historial:["Cada escucha,\nen su momento.","Ya disponible en el MVP: consulta las últimas escuchas, busca por canción o artista y exporta el historial completo en CSV."]
};

export function LibraryTabs(){
  const [tab,setTab]=useState("Artistas");
  return (
    <>
      <div className="tabs" role="group" aria-label="Categoría de biblioteca">
        {Object.keys(libraryTabs).map(t=>(
          <button key={t} aria-pressed={t===tab} onClick={()=>setTab(t)}>{t}</button>
        ))}
      </div>
      <div className="library-layout">
        <div>
          <span className={"availability "+(tab==="Historial"?"":"future")}>{tab==="Historial"?"Disponible en el MVP":"En desarrollo"}</span>
          <h2 style={{whiteSpace:"pre-line"}}>{libraryTabs[tab][0]}</h2>
          <p>{libraryTabs[tab][1]}</p>
          <Link href="/soporte/historial" className="text-link">Conocer el historial <ArrowUpRight size={17}/></Link>
        </div>
        <figure style={{margin:0}}>
          <div className="library-image">
            <img src="/images/moodm-listening-room-74.png" alt="Escena editorial creada para Moodm: una escucha nocturna"/>
          </div>
          <figcaption className="preview-caption">Imagen editorial creada para Moodm</figcaption>
        </figure>
      </div>
    </>
  );
}

export function DownloadPanel(){
  const [activeTab, setActiveTab] = useState<"installer" | "medal3d" | "captura">("installer");
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("Listo para iniciar");
  const [detailText, setDetailText] = useState("Haz clic en descargar para comenzar la experiencia");
  const [selectedMetal, setSelectedMetal] = useState<"gold" | "silver" | "bronze" | "platinum" | "diamond">("gold");
  const [message, setMessage] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const medalCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // 3D Medal rotation state
  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(0);
  const isDraggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  // The browser can request the download; installation progress is shown by the Windows installer.
  function startDownload(){
    setInstalling(true);
    setProgress(0);
    setStatusText("Descarga solicitada");
    setDetailText("Abre el archivo descargado para instalar Moodm y su widget.");

    // Trigger browser download
    const link = document.createElement("a");
    link.href = "/downloads/Moodm-v15.0.1-Windows.exe";
    link.download = "Moodm-v15.0.1-Windows.exe";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // Installer Canvas Animation (Aurora Orbs + 42-bar Audio Spectrum + Specular Progress)
  useEffect(() => {
    if (activeTab !== "installer") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let t = 0;

    function render() {
      t += 0.025;
      const w = canvas!.width;
      const h = canvas!.height;

      // 1. Clear with deep obsidian background
      ctx!.fillStyle = "#06090B";
      ctx!.fillRect(0, 0, w, h);

      // 2. Three dynamic Aurora Atmosphere Orbs (sinusoidal drift)
      const cx = w / 2;
      const cy = h / 2 - 15;

      // Orb 1: Amber / Noble Gold
      const o1x = cx + Math.sin(t * 0.7) * (w * 0.22);
      const o1y = cy + Math.cos(t * 0.5) * (h * 0.16);
      const g1 = ctx!.createRadialGradient(o1x, o1y, 5, o1x, o1y, 140);
      g1.addColorStop(0, "rgba(197, 160, 70, 0.22)");
      g1.addColorStop(1, "rgba(197, 160, 70, 0)");
      ctx!.fillStyle = g1;
      ctx!.beginPath();
      ctx!.arc(o1x, o1y, 140, 0, Math.PI * 2);
      ctx!.fill();

      // Orb 2: Deep Slate / Atmospheric Cyan
      const o2x = cx - Math.cos(t * 0.6) * (w * 0.26);
      const o2y = cy + Math.sin(t * 0.8) * (h * 0.18);
      const g2 = ctx!.createRadialGradient(o2x, o2y, 5, o2x, o2y, 160);
      g2.addColorStop(0, "rgba(114, 137, 148, 0.20)");
      g2.addColorStop(1, "rgba(114, 137, 148, 0)");
      ctx!.fillStyle = g2;
      ctx!.beginPath();
      ctx!.arc(o2x, o2y, 160, 0, Math.PI * 2);
      ctx!.fill();

      // Orb 3: Noble Bronze
      const o3x = cx + Math.sin(t * 0.4 + 1.5) * (w * 0.18);
      const o3y = cy - Math.cos(t * 0.9) * (h * 0.14);
      const g3 = ctx!.createRadialGradient(o3x, o3y, 5, o3x, o3y, 130);
      g3.addColorStop(0, "rgba(158, 96, 56, 0.16)");
      g3.addColorStop(1, "rgba(158, 96, 56, 0)");
      ctx!.fillStyle = g3;
      ctx!.beginPath();
      ctx!.arc(o3x, o3y, 130, 0, Math.PI * 2);
      ctx!.fill();

      // 3. 42-Bar Harmonic Audio Equalizer (matching C# installer math)
      const barCount = 42;
      const barGap = 3;
      const availW = w - 80;
      const barW = Math.max(2, (availW - (barCount - 1) * barGap) / barCount);
      const startX = 40;
      const baseBarY = h - 68;

      for (let i = 0; i < barCount; i++) {
        const v = Math.sin(t * 2.8 + i * 0.28) * 0.45 
                + Math.sin(t * 1.4 - i * 0.42) * 0.35 
                + Math.cos(t * 4.2 + i * 0.15) * 0.20;
        const norm = Math.max(0.08, Math.min(1.0, (v + 1.0) * 0.5));
        const maxH = installing ? 48 : 28;
        const minH = 4;
        const barH = minH + norm * (maxH - minH);

        const bx = startX + i * (barW + barGap);
        const by = baseBarY - barH;

        // Equalizer bar gradient
        const bg = ctx!.createLinearGradient(bx, by, bx, baseBarY);
        bg.addColorStop(0, `rgba(197, 160, 70, ${0.45 + norm * 0.5})`);
        bg.addColorStop(1, `rgba(114, 137, 148, ${0.15 + norm * 0.3})`);

        ctx!.fillStyle = bg;
        ctx!.beginPath();
        // Rounded top bar
        const r = Math.min(barW / 2, 2);
        if (typeof ctx!.roundRect === "function") {
          ctx!.roundRect(bx, by, barW, barH, [r, r, 0, 0]);
        } else {
          ctx!.rect(bx, by, barW, barH);
        }
        ctx!.fill();
      }

      // 4. Specular Progress Bar
      const pbX = 40;
      const pbY = h - 42;
      const pbW = w - 80;
      const pbH = 6;

      // Trough
      ctx!.fillStyle = "#12181C";
      ctx!.beginPath();
      if (typeof ctx!.roundRect === "function") {
        ctx!.roundRect(pbX, pbY, pbW, pbH, 3);
      } else {
        ctx!.rect(pbX, pbY, pbW, pbH);
      }
      ctx!.fill();

      // Active fill
      const currentFillW = (progress / 100) * pbW;
      if (currentFillW > 0) {
        const pbg = ctx!.createLinearGradient(pbX, pbY, pbX + currentFillW, pbY);
        pbg.addColorStop(0, "#728994");
        pbg.addColorStop(1, "#C5A046");
        ctx!.fillStyle = pbg;
        ctx!.beginPath();
        if (typeof ctx!.roundRect === "function") {
          ctx!.roundRect(pbX, pbY, currentFillW, pbH, 3);
        } else {
          ctx!.rect(pbX, pbY, currentFillW, pbH);
        }
        ctx!.fill();

        // Traveling specular glint beam
        const glintCycle = (Math.sin(t * 3.5) + 1) * 0.5;
        const glintX = pbX + currentFillW * glintCycle;
        const glintG = ctx!.createRadialGradient(glintX, pbY + 3, 1, glintX, pbY + 3, 16);
        glintG.addColorStop(0, "rgba(255, 255, 255, 0.85)");
        glintG.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx!.fillStyle = glintG;
        ctx!.fillRect(glintX - 16, pbY - 2, 32, pbH + 4);
      }

      // 5. Header branding & status in Canvas
      ctx!.fillStyle = "#ECEEED";
      ctx!.font = "bold 20px 'EB Garamond', Garamond, serif";
      ctx!.fillText("moodm.", 40, 48);

      ctx!.fillStyle = "rgba(142, 156, 166, 0.75)";
      ctx!.font = "11px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx!.fillText("15.0.1 PULSE · Paquete para Windows", 112, 46);

      // Main status text
      ctx!.fillStyle = "#F2F2EF";
      ctx!.font = "15px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx!.fillText(statusText, 40, 110);

      // Detail subtitle
      ctx!.fillStyle = "#8E9CA6";
      ctx!.font = "12px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx!.fillText(detailText, 40, 132);

      // Percentage
      ctx!.fillStyle = "#C5A046";
      ctx!.font = "bold 13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx!.textAlign = "right";
      ctx!.fillText(installing ? "DESCARGA" : "LISTO", w - 62, pbY - 10);
      ctx!.textAlign = "left";

      animId = requestAnimationFrame(render);
    }

    render();
    return () => cancelAnimationFrame(animId);
  }, [activeTab, installing, progress, statusText, detailText]);

  // 3D Medal Canvas rendering
  useEffect(() => {
    if (activeTab !== "medal3d") return;
    const canvas = medalCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let localTime = 0;

    const metalColors: Record<string, { base: string; rim: string; spec: string; name: string }> = {
      gold: { base: "#C5A046", rim: "#54431B", spec: "#F6E4A8", name: "Oro Envejecido" },
      silver: { base: "#8E9CA6", rim: "#3B4247", spec: "#DFE5E8", name: "Plata Noble" },
      bronze: { base: "#9E6038", rim: "#432817", spec: "#DFA079", name: "Bronce Imperial" },
      platinum: { base: "#728994", rim: "#2F393E", spec: "#B7CBD3", name: "Platino Pizarra" },
      diamond: { base: "#8A78A5", rim: "#3A3246", spec: "#CFC4E3", name: "Diamante Ceniza" }
    };

    function render3D() {
      if (!isDraggingRef.current) {
        localTime += 0.02;
        setYaw(y => y + Math.sin(localTime) * 0.008);
        setPitch(p => p + Math.cos(localTime * 0.8) * 0.004);
      }

      const w = canvas!.width;
      const h = canvas!.height;
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.36;
      const thickness = radius * 0.28;
      const camDist = 360.0;

      ctx!.fillStyle = "#06090B";
      ctx!.fillRect(0, 0, w, h);

      // Subtle atmospheric halo in the background
      const halo = ctx!.createRadialGradient(cx, cy, 10, cx, cy, radius * 1.5);
      halo.addColorStop(0, "rgba(197, 160, 70, 0.12)");
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx!.fillStyle = halo;
      ctx!.fillRect(0, 0, w, h);

      const colorData = metalColors[selectedMetal];
      const segments = 24;
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch), sinP = Math.sin(pitch);

      function project(x: number, y: number, z: number) {
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y2 = y * cosP - z1 * sinP;
        const z2 = y * sinP + z1 * cosP;
        const s = camDist / (camDist + z2);
        return { x: cx + x1 * s, y: cy + y2 * s, z: z2 };
      }

      const frontPts: { x: number; y: number; z: number }[] = [];
      const backPts: { x: number; y: number; z: number }[] = [];

      for (let i = 0; i < segments; i++) {
        const a = (2.0 * Math.PI * i) / segments;
        const px = Math.cos(a) * radius;
        const py = Math.sin(a) * radius;
        frontPts.push(project(px, py, thickness * 0.5));
        backPts.push(project(px, py, -thickness * 0.5));
      }

      // Draw cylindrical rim quads
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        const f0 = frontPts[i];
        const f1 = frontPts[next];
        const b0 = backPts[i];
        const b1 = backPts[next];

        const avgZ = (f0.z + f1.z + b0.z + b1.z) * 0.25;
        const angle = (2.0 * Math.PI * (i + 0.5)) / segments;
        const nx = Math.cos(angle);
        const ny = Math.sin(angle);
        const light = Math.max(0.2, (nx * 0.6 + ny * 0.4 + 1) * 0.5);

        ctx!.fillStyle = light > 0.6 ? colorData.base : colorData.rim;
        ctx!.beginPath();
        ctx!.moveTo(f0.x, f0.y);
        ctx!.lineTo(f1.x, f1.y);
        ctx!.lineTo(b1.x, b1.y);
        ctx!.lineTo(b0.x, b0.y);
        ctx!.closePath();
        ctx!.fill();
      }

      // Front Face
      ctx!.fillStyle = colorData.base;
      ctx!.beginPath();
      ctx!.moveTo(frontPts[0].x, frontPts[0].y);
      for (let i = 1; i < segments; i++) {
        ctx!.lineTo(frontPts[i].x, frontPts[i].y);
      }
      ctx!.closePath();
      ctx!.fill();
      ctx!.strokeStyle = colorData.spec;
      ctx!.lineWidth = 2;
      ctx!.stroke();

      // Concentric inner bevel
      ctx!.fillStyle = colorData.rim;
      ctx!.beginPath();
      for (let i = 0; i < segments; i++) {
        const a = (2.0 * Math.PI * i) / segments;
        const p = project(Math.cos(a) * radius * 0.75, Math.sin(a) * radius * 0.75, thickness * 0.55);
        if (i === 0) ctx!.moveTo(p.x, p.y);
        else ctx!.lineTo(p.x, p.y);
      }
      ctx!.closePath();
      ctx!.fill();

      // Center Insignia / Roman Numeral "XVI"
      const cp = project(0, 0, thickness * 0.6);
      ctx!.fillStyle = colorData.spec;
      ctx!.font = `bold ${Math.round(radius * 0.38)}px 'EB Garamond', Garamond, serif`;
      ctx!.textAlign = "center";
      ctx!.textBaseline = "middle";
      ctx!.fillText("XVI", cp.x, cp.y);

      animId = requestAnimationFrame(render3D);
    }

    render3D();
    return () => cancelAnimationFrame(animId);
  }, [activeTab, yaw, pitch, selectedMetal]);

  function handlePointerDown(e: React.PointerEvent){
    isDraggingRef.current = true;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
  }
  function handlePointerMove(e: React.PointerEvent){
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastPosRef.current.x;
    const dy = e.clientY - lastPosRef.current.y;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    setYaw(y => y + dx * 0.02);
    setPitch(p => Math.max(-1.1, Math.min(1.1, p - dy * 0.02)));
  }
  function handlePointerUp(){
    isDraggingRef.current = false;
  }

  return (
    <div style={{
      background: "linear-gradient(145deg, #070a0d 0%, #030507 100%)",
      border: "1px solid rgba(255,255,255,0.06)",
      borderRadius: 18,
      overflow: "hidden",
      boxShadow: "0 24px 70px rgba(0,0,0,0.85)"
    }}>
      {/* Top Experience Tabs */}
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "16px 24px",
        borderBottom: "1px solid rgba(255,255,255,0.05)",
        background: "rgba(0,0,0,0.3)"
      }}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <Monitor size={18} style={{color:"#8E9CA6"}}/>
          <strong style={{color:"#fff",fontSize:15}}>Experiencia de Descarga e Instalación</strong>
          <span style={{fontSize:11,background:"rgba(255,255,255,0.06)",color:"#C5A046",padding:"2px 8px",borderRadius:4}}>11.3</span>
        </div>
        <div style={{display:"flex",gap:8}}>
          <button 
            onClick={()=>setActiveTab("installer")}
            style={{
              padding:"6px 12px",
              borderRadius:6,
              fontSize:12,
              background: activeTab === "installer" ? "rgba(255,255,255,0.1)" : "transparent",
              color: activeTab === "installer" ? "#fff" : "#8E9CA6",
              border: "1px solid " + (activeTab === "installer" ? "rgba(255,255,255,0.2)" : "transparent")
            }}
          >
            Instalador animado
          </button>
          <button 
            onClick={()=>setActiveTab("medal3d")}
            style={{
              padding:"6px 12px",
              borderRadius:6,
              fontSize:12,
              background: activeTab === "medal3d" ? "rgba(255,255,255,0.1)" : "transparent",
              color: activeTab === "medal3d" ? "#fff" : "#8E9CA6",
              border: "1px solid " + (activeTab === "medal3d" ? "rgba(255,255,255,0.2)" : "transparent")
            }}
          >
            Medalla 3D en vivo
          </button>
          <button 
            onClick={()=>setActiveTab("captura")}
            style={{
              padding:"6px 12px",
              borderRadius:6,
              fontSize:12,
              background: activeTab === "captura" ? "rgba(255,255,255,0.1)" : "transparent",
              color: activeTab === "captura" ? "#fff" : "#8E9CA6",
              border: "1px solid " + (activeTab === "captura" ? "rgba(255,255,255,0.2)" : "transparent")
            }}
          >
            Captura real de la app
          </button>
        </div>
      </div>

      {/* Main Showcase Body */}
      <div style={{padding: 28, display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 32, alignItems: "center"}}>
        
        {/* Left Column: Visual Simulator / Canvas */}
        <div>
          {activeTab === "installer" && (
            <div style={{
              background: "#06090B",
              borderRadius: 14,
              border: "1px solid rgba(255,255,255,0.08)",
              overflow: "hidden",
              boxShadow: "0 20px 50px rgba(0,0,0,0.9)",
              position: "relative"
            }}>
              <canvas 
                ref={canvasRef} 
                width={540} 
                height={320}
                style={{width:"100%",height:"auto",display:"block"}}
              />
              <div style={{
                position: "absolute",
                top: 12,
                right: 12,
                display: "flex",
                gap: 6
              }}>
                <button 
                  onClick={() => { setProgress(0); setInstalling(false); setStatusText("Listo para iniciar"); setDetailText("Haz clic en descargar para comenzar la experiencia"); }}
                  style={{background:"rgba(212,184,155,0.08)",border:"1px solid rgba(212,184,155,0.24)",color:"#d4b89b",borderRadius:999,padding:"6px 11px",fontSize:11,cursor:"pointer",letterSpacing:".02em"}}
                  title="Reiniciar animación"
                >
                  Reiniciar
                </button>
              </div>
            </div>
          )}

          {activeTab === "medal3d" && (
            <div style={{
              background: "#06090B",
              borderRadius: 14,
              border: "1px solid rgba(255,255,255,0.08)",
              overflow: "hidden",
              boxShadow: "0 20px 50px rgba(0,0,0,0.9)",
              position: "relative",
              textAlign: "center"
            }}>
              <canvas 
                ref={medalCanvasRef} 
                width={540} 
                height={300}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                style={{width:"100%",height:"auto",display:"block",cursor:"grab"}}
              />
              <div style={{padding: 10, background:"rgba(0,0,0,0.4)", display:"flex", justifyContent:"center", gap: 8}}>
                {[
                  ["gold", "Oro", "#C5A046"],
                  ["silver", "Plata", "#8E9CA6"],
                  ["bronze", "Bronce", "#9E6038"],
                  ["platinum", "Platino", "#728994"],
                  ["diamond", "Diamante", "#8A78A5"]
                ].map(([id, label, color]) => (
                  <button
                    key={id}
                    onClick={() => setSelectedMetal(id as any)}
                    style={{
                      padding: "3px 9px",
                      borderRadius: 4,
                      fontSize: 11,
                      background: selectedMetal === id ? color : "rgba(255,255,255,0.06)",
                      color: selectedMetal === id ? "#06090B" : "#8E9CA6",
                      border: "none",
                      fontWeight: 600,
                      cursor: "pointer"
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p style={{fontSize: 11, color: "rgba(255,255,255,0.4)", margin: "6px 0 8px 0"}}>
                Arrastra libremente con el ratón o dedo para rotar en 360° en cualquier ángulo
              </p>
            </div>
          )}

          {activeTab === "captura" && (
            <div style={{
              borderRadius: 14,
              border: "1px solid rgba(255,255,255,0.08)",
              overflow: "hidden",
              boxShadow: "0 20px 50px rgba(0,0,0,0.9)",
              background: "#06090c"
            }}>
              <img 
                src="/images/moodm-app-screen-highres.png" 
                alt="Diseño de Moodm 11.3 para Windows"
                style={{width:"100%",height:"auto",display:"block"}}
              />
              <div style={{padding:"8px 14px",fontSize:12,color:"#8E9CA6",background:"#080c10",display:"flex",justifyContent:"space-between"}}>
                <span>Moodm 11.3 para Windows</span>
                <span style={{color:"#C5A046"}}>Atmósfera integrada y letras sincrónicas</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Actions & Real-World Flow */}
        <div>
          <h2 style={{fontSize: 26, margin: "0 0 12px 0", color: "#fff"}}>
            La nueva experiencia de instalación
          </h2>
          <p style={{color: "rgba(255,255,255,0.7)", fontSize: 14, lineHeight: 1.6, margin: "0 0 20px 0"}}>
            Al abrir Moodm 11.3 en Windows, el instalador muestra el progreso real mientras prepara la aplicación y configura el widget para iniciarse contigo.
          </p>

          <div style={{display:"flex",flexDirection:"column",gap:12,marginBottom:22}}>
            <button 
              onClick={startDownload}
              className="button primary"
              style={{
                display:"inline-flex",
                alignItems:"center",
                justifyContent:"center",
                gap:10,
                fontSize:15,
                padding:"14px 22px"
              }}
            >
              <Monitor size={18}/> Descargar Paquete para Windows (.exe)
            </button>
            <div style={{display:"flex",gap:14,fontSize:12,color:"#8E9CA6",alignItems:"center"}}>
              <span>Versión oficial para Windows 10 y 11 (64-bit)</span>
              <span>•</span>
              <a href="/descargar/" style={{color:"#d4b89b",textDecoration:"underline"}}>
                Paquete fragmentado verificable
              </a>
            </div>
          </div>

          <div style={{
            background: "rgba(255,255,255,0.02)",
            border: "1px solid rgba(255,255,255,0.06)",
            borderRadius: 10,
            padding: 16,
            fontSize: 13,
            lineHeight: 1.5,
            color: "rgba(255,255,255,0.75)"
          }}>
            <p style={{margin:"0 0 14px",color:"#b9a58f",fontSize:12}}>El ejecutable todavía necesita una firma Authenticode de editor reconocido para que SmartScreen no lo marque como aplicación desconocida. Mientras se incorpora el certificado, puedes usar el paquete ZIP y comprobar su SHA-256.</p>
            <code style={{display:"block",fontSize:11,color:"#9da7aa",overflowWrap:"anywhere",marginBottom:14}}>76108DB9C96DC152822B1D0E913617FB32A418E47BFEABF6CF4F59607E8E0AB7</code>
            <strong style={{color:"#C5A046",display:"block",marginBottom:6}}>Qué sucede al abrir el archivo:</strong>
            <ul style={{margin:0,paddingLeft:18}}>
              <li style={{marginBottom:4}}>Descarga y verifica el paquete completo antes de reemplazar una versión anterior.</li>
              <li style={{marginBottom:4}}>Crea accesos directos y configura el inicio automático del widget.</li>
              <li>Abre Moodm y mantiene el widget visible cuando cierras la ventana principal.</li>
            </ul>
          </div>
        </div>

      </div>

      {/* Bottom Technical Overview Table (Purged of Technical Specs) */}
      <div style={{
        padding: "20px 28px",
        borderTop: "1px solid rgba(255,255,255,0.05)",
        background: "rgba(0,0,0,0.25)",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        gap: 16
      }}>
        {[
          ["Versión", "11.3 para Windows"],
          ["Compatibilidad", "Windows 10 y Windows 11 (x64)"],
          ["Instalador", "Ventana de cristal animada con ecualizador"],
          ["Medallas", "Modelos 3D procedurales interactivos"],
          ["Privacidad", "Almacenamiento personal en tu equipo"],
          ["Letras", "Seguimiento sincrónico letra por letra"]
        ].map(([k, v]) => (
          <div key={k}>
            <span style={{fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 0.5}}>{k}</span>
            <strong style={{display: "block", fontSize: 13, color: "#ECEEED", marginTop: 2, fontWeight: 500}}>{v}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// Official @moodm Profile & Feed Component
// -------------------------------------------------------------

export function OfficialProfileView(){
  const [activeTab, setActiveTab] = useState<"novedades"|"proximo"|"versiones"|"funciones"|"estado"|"consejos">("novedades");
  const [following, setFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(1);

  function toggleFollow(){
    if(!following){
      setFollowing(true);
      setFollowersCount(prev => prev + 1);
    } else {
      setFollowing(false);
      setFollowersCount(prev => prev - 1);
    }
  }

  return (
    <div className="official-account-container" style={{maxWidth:860,margin:"0 auto"}}>
      {/* Header Profile Box */}
      <div style={{
        background:"rgba(255,255,255,0.03)",
        border:"1px solid rgba(255,255,255,0.1)",
        borderRadius:20,
        padding:32,
        marginBottom:36,
        position:"relative",
        boxShadow:"0 12px 36px rgba(0,0,0,0.3)"
      }}>
        <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",flexWrap:"wrap",gap:20}}>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:6}}>
              <h1 style={{fontSize:32,fontWeight:700,letterSpacing:"-0.03em",margin:0}}>moodm.</h1>
              <span style={{
                background:"#1c2821",
                color:"#8E9CA6",
                border:"1px solid rgba(142,156,166,0.3)",
                borderRadius:999,
                padding:"2px 8px",
                fontSize:12,
                fontWeight:600,
                display:"inline-flex",
                alignItems:"center",
                gap:4
              }}>
                Oficial
              </span>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
              <span style={{color:"rgba(255,255,255,0.5)",fontSize:15}}>@moodm</span>
              <button 
                onClick={toggleFollow}
                style={{
                  background: following ? "rgba(45,69,54,0.3)" : "#eceeed",
                  color: following ? "#8E9CA6" : "#030507",
                  border: following ? "1px solid rgba(142,156,166,0.4)" : "none",
                  borderRadius: 999,
                  padding: "4px 14px",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  transition: "all 0.2s"
                }}
              >
                {following ? "Siguiendo" : "Seguir a @moodm"}
              </button>
              <span style={{fontSize:13,color:"rgba(255,255,255,0.6)"}}>
                <strong>{followersCount}</strong> seguidor{followersCount !== 1 ? "es" : ""}
              </span>
            </div>
            
            <p style={{fontSize:16,lineHeight:1.6,color:"rgba(255,255,255,0.85)",maxWidth:480,margin:"0 0 12px 0"}}>
              Cuenta oficial de Moodm. Novedades, actualizaciones, nuevas funciones y cambios importantes de la aplicación.
            </p>
            
            <span style={{fontSize:13,color:"#8E9CA6",display:"inline-flex",alignItems:"center",gap:4}}>
              moodm.com <ExternalLink size={13}/>
            </span>
          </div>

          {/* Product Stats instead of musical vanity metrics */}
          <div style={{
            background:"rgba(0,0,0,0.4)",
            border:"1px solid rgba(255,255,255,0.08)",
            borderRadius:14,
            padding:"16px 20px",
            minWidth:220
          }}>
            <div style={{marginBottom:10}}>
              <span style={{fontSize:11,textTransform:"uppercase",letterSpacing:1,color:"rgba(255,255,255,0.4)"}}>Versión actual</span>
              <div style={{fontSize:18,fontWeight:600,color:"#fff"}}>11.3</div>
            </div>
            <div style={{marginBottom:10}}>
              <span style={{fontSize:11,textTransform:"uppercase",letterSpacing:1,color:"rgba(255,255,255,0.4)"}}>Canal</span>
              <div style={{fontSize:14,color:"#fff"}}>Estable</div>
            </div>
            <div style={{marginBottom:10}}>
              <span style={{fontSize:11,textTransform:"uppercase",letterSpacing:1,color:"rgba(255,255,255,0.4)"}}>Última actualización</span>
              <div style={{fontSize:14,color:"#fff"}}>18 oct 2026</div>
            </div>
            <div>
              <span style={{fontSize:11,textTransform:"uppercase",letterSpacing:1,color:"rgba(255,255,255,0.4)"}}>Estado</span>
              <div style={{fontSize:14,color:"#8E9CA6",display:"flex",alignItems:"center",gap:6}}>
                <span style={{width:8,height:8,borderRadius:4,background:"#6B8E78"}}></span> Operativo
              </div>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div style={{
          display:"flex",
          gap:12,
          marginTop:32,
          borderTop:"1px solid rgba(255,255,255,0.08)",
          paddingTop:20,
          overflowX:"auto"
        }}>
          {[
            {id:"novedades",label:"Novedades (Lo nuevo)"},
            {id:"proximo",label:"Próximamente (En desarrollo)"},
            {id:"versiones",label:"Versiones"},
            {id:"funciones",label:"Funciones"},
            {id:"estado",label:"Estado"},
            {id:"consejos",label:"Consejos"}
          ].map(tab=>(
            <button
              key={tab.id}
              onClick={()=>setActiveTab(tab.id as any)}
              style={{
                background: activeTab === tab.id ? "rgba(255,255,255,0.12)" : "transparent",
                color: activeTab === tab.id ? "#fff" : "rgba(255,255,255,0.6)",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                fontSize: 14,
                fontWeight: activeTab === tab.id ? 600 : 400,
                cursor: "pointer",
                transition: "all 0.2s"
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB CONTENT: PROXIMO (EN DESARROLLO) */}
      {activeTab === "proximo" && (
        <div style={{display:"flex",flexDirection:"column",gap:20}}>
          <div style={{background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.08)",borderRadius:14,padding:20}}>
            <span className="eyebrow" style={{color:"#8E9CA6"}}>ROADMAP OFICIAL Y PRÓXIMAS FUNCIONES</span>
            <h2 style={{fontSize:22,marginTop:6,marginBottom:10,color:"#fff"}}>Lo que estamos construyendo</h2>
            <p style={{color:"rgba(255,255,255,0.75)",lineHeight:1.6,margin:0}}>
              Adelanto de características en desarrollo para Moodm. No publicamos fechas estimadas hasta que las funciones hayan completado sus pruebas técnicas de precisión y privacidad.
            </p>
          </div>

          {[
            {
              title: "Comparación entre perfiles",
              status: "En desarrollo",
              tagColor: "#8E9CA6",
              description: "Compara tu afinidad musical, artistas compartidos y medallas con amigos directamente desde la aplicación sin compartir información privada o historiales detallados."
            },
            {
              title: "Importador de historial CSV",
              status: "Pruebas internas",
              tagColor: "#C5A046",
              description: "Herramienta nativa para importar tus registros antiguos desde archivos exportados de Spotify o Last.fm directamente a tu biblioteca personal local."
            },
            {
              title: "Notificaciones nativas configurables",
              status: "Planificado",
              tagColor: "#8A78A5",
              description: "Alertas no intrusivas en Windows para nuevos hitos alcanzados, advertencias de suspensión prolongada y avisos de nuevas versiones de Moodm."
            },
            {
              title: "Control remoto de Spotify Connector",
              status: "En investigación",
              tagColor: "#9E6038",
              description: "Controles de reproducción integrados dentro de Moodm para pausar, reanudar o cambiar de canción sin alternar ventanas."
            }
          ].map(item => (
            <article key={item.title} style={{
              background:"rgba(255,255,255,0.02)",
              border:"1px solid rgba(255,255,255,0.08)",
              borderRadius:14,
              padding:24
            }}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                <h3 style={{fontSize:18,margin:0,color:"#fff"}}>{item.title}</h3>
                <span style={{
                  background:"rgba(255,255,255,0.06)",
                  color: item.tagColor,
                  border: `1px solid ${item.tagColor}44`,
                  padding:"3px 10px",
                  borderRadius:999,
                  fontSize:12,
                  fontWeight:600
                }}>
                  {item.status}
                </span>
              </div>
              <p style={{margin:0,color:"rgba(255,255,255,0.75)",lineHeight:1.6,fontSize:14}}>{item.description}</p>
            </article>
          ))}
        </div>
      )}

      {/* TAB CONTENT: NOVEDADES */}
      {activeTab === "novedades" && (
        <div style={{display:"flex",flexDirection:"column",gap:24}}>
          {/* Post: 6.0.4 Release */}
          <article className="official-post" style={{
            background:"rgba(255,255,255,0.02)",
            border:"1px solid rgba(255,255,255,0.1)",
            borderRadius:16,
            padding:28
          }}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <strong style={{color:"#fff"}}>moodm.</strong>
                <span style={{color:"rgba(255,255,255,0.4)",fontSize:13}}>@moodm</span>
                <span style={{background:"rgba(255,255,255,0.08)",padding:"2px 8px",borderRadius:4,fontSize:11,textTransform:"uppercase",letterSpacing:0.5}}>Lanzamiento</span>
              </div>
              <time style={{color:"rgba(255,255,255,0.4)",fontSize:13}}>hace pocos minutos</time>
            </div>

            <h2 style={{fontSize:22,margin:"0 0 12px 0",color:"#fff"}}>Moodm 11.3 ya está disponible.</h2>
            <p style={{color:"rgba(255,255,255,0.8)",lineHeight:1.6,marginBottom:20}}>
              Gran actualización de arquitectura a Electron/React, letras sincronizadas con shader reactivo Kawarp, widget flotante mood & moodom sin bordes, nuevo login Frank Ocean con Circle Dithering, afinación en 432 Hz / SoundTouchJS y perfiles de personas con 16 medallas.
            </p>

            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))",gap:16,background:"rgba(0,0,0,0.25)",padding:18,borderRadius:12,marginBottom:24}}>
              <div>
                <strong style={{color:"#8E9CA6",fontSize:13,textTransform:"uppercase",letterSpacing:0.5}}>Nuevo</strong>
                <ul style={{margin:"8px 0 0 16px",padding:0,fontSize:14,color:"rgba(255,255,255,0.85)",lineHeight:1.6}}>
                  <li>Migración completa a Electron/React con alta fluidez y rendimiento</li>
                  <li>Letras sincronizadas letra por letra con shader WebGL dinámico de portada</li>
                  <li>Widget flotante sin marcos con modos mood y moodom (Ctrl + 0)</li>
                  <li>Login Frank Ocean con Circle Dithering Canvas interactivo</li>
                  <li>Afinación 440/432 Hz, SoundTouchJS (tono, velocidad, saturación y reverb)</li>
                  <li>Importador de canciones por enlace o archivo con metadatos y letras</li>
                </ul>
              </div>
              <div>
                <strong style={{color:"#728994",fontSize:13,textTransform:"uppercase",letterSpacing:0.5}}>Mejorado</strong>
                <ul style={{margin:"8px 0 0 16px",padding:0,fontSize:14,color:"rgba(255,255,255,0.85)",lineHeight:1.6}}>
                  <li>HUD de navegación superior desacoplado del contenido de Inicio</li>
                  <li>Buscador unificado con filtros por canciones, artistas, álbumes y personas</li>
                  <li>13 variantes de marca oficiales seleccionables en Personalización</li>
                  <li>Perfiles de personas con biografía editable, 16 medallas y comunidad</li>
                </ul>
              </div>
              <div>
                <strong style={{color:"#9E6038",fontSize:13,textTransform:"uppercase",letterSpacing:0.5}}>Instalador</strong>
                <ul style={{margin:"8px 0 0 16px",padding:0,fontSize:14,color:"rgba(255,255,255,0.85)",lineHeight:1.6}}>
                  <li>Instalador nativo robusto con reintentos automáticos por fragmento</li>
                  <li>Codificación UTF-8 estricta sin caracteres o símbolos anómalos</li>
                  <li>Cierre seguro de procesos y preservación de sesión de usuario</li>
                </ul>
              </div>
            </div>

            <div style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
              <Link href="/descargar" className="button primary" style={{fontSize:14,padding:"8px 16px"}}>
                Actualizar / Descargar 11.3
              </Link>
              <button onClick={()=>setActiveTab("versiones")} className="button" style={{fontSize:14,padding:"8px 16px",background:"transparent",border:"1px solid rgba(255,255,255,0.2)"}}>
                Ver todos los cambios
              </button>
            </div>
          </article>

          {/* Post: Feature Profiles */}
          <article className="official-post" style={{
            background:"rgba(255,255,255,0.02)",
            border:"1px solid rgba(255,255,255,0.1)",
            borderRadius:16,
            padding:28
          }}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
              <strong style={{color:"#fff"}}>moodm.</strong>
              <span style={{color:"rgba(255,255,255,0.4)",fontSize:13}}>@moodm</span>
              <span style={{background:"rgba(142,156,166,0.15)",color:"#8E9CA6",padding:"2px 8px",borderRadius:4,fontSize:11,textTransform:"uppercase"}}>Función</span>
            </div>
            <h3 style={{fontSize:20,margin:"0 0 10px 0"}}>Perfiles musicales: tu historia sin publicar de más</h3>
            <p style={{color:"rgba(255,255,255,0.8)",lineHeight:1.6,marginBottom:16}}>
              Tu perfil ahora puede mostrar tu relación con la música sin publicar información que no quieras compartir. Todo queda privado por defecto y puedes elegir mostrar artistas principales, álbumes favoritos, canciones, géneros y medallas.
            </p>
            <div style={{display:"flex",gap:12}}>
              <Link href="/soporte/perfil-social" className="text-link">Cómo configurar la privacidad del perfil <ArrowRight size={15}/></Link>
            </div>
          </article>

          {/* Post: Medals */}
          <article className="official-post" style={{
            background:"rgba(255,255,255,0.02)",
            border:"1px solid rgba(255,255,255,0.1)",
            borderRadius:16,
            padding:28
          }}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
              <strong style={{color:"#fff"}}>moodm.</strong>
              <span style={{color:"rgba(255,255,255,0.4)",fontSize:13}}>@moodm</span>
              <span style={{background:"rgba(197,160,70,0.15)",color:"#C5A046",padding:"2px 8px",borderRadius:4,fontSize:11,textTransform:"uppercase"}}>Logros</span>
            </div>
            <h3 style={{fontSize:20,margin:"0 0 10px 0"}}>16 nuevas medallas disponibles</h3>
            <p style={{color:"rgba(255,255,255,0.8)",lineHeight:1.6,marginBottom:16}}>
              Hemos añadido 16 reconocimientos automáticos basados únicamente en tus escuchas reales observadas:
            </p>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(180px, 1fr))",gap:12,marginBottom:20}}>
              <div style={{background:"rgba(255,255,255,0.04)",padding:12,borderRadius:8}}>
                <strong style={{color:"#fff",fontSize:14}}>Explorador</strong>
                <p style={{margin:"4px 0 0 0",fontSize:12,color:"rgba(255,255,255,0.6)"}}>Descubre 25 artistas diferentes.</p>
              </div>
              <div style={{background:"rgba(255,255,255,0.04)",padding:12,borderRadius:8}}>
                <strong style={{color:"#fff",fontSize:14}}>Coleccionista</strong>
                <p style={{margin:"4px 0 0 0",fontSize:12,color:"rgba(255,255,255,0.6)"}}>Escucha 50 álbumes completos.</p>
              </div>
              <div style={{background:"rgba(255,255,255,0.04)",padding:12,borderRadius:8}}>
                <strong style={{color:"#fff",fontSize:14}}>Mapa sonoro</strong>
                <p style={{margin:"4px 0 0 0",fontSize:12,color:"rgba(255,255,255,0.6)"}}>Explora más de 10 géneros musicales.</p>
              </div>
            </div>
            <Link href="/soporte/medallas" className="text-link">Conocer las 16 medallas <ArrowRight size={15}/></Link>
          </article>

          {/* Post: Maintenance Incident */}
          <article className="official-post" style={{
            background:"rgba(255,255,255,0.02)",
            border:"1px solid rgba(255,255,255,0.1)",
            borderRadius:16,
            padding:28
          }}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
              <strong style={{color:"#fff"}}>moodm.</strong>
              <span style={{color:"rgba(255,255,255,0.4)",fontSize:13}}>@moodm</span>
              <span style={{background:"rgba(114,137,148,0.15)",color:"#8E9CA6",padding:"2px 8px",borderRadius:4,fontSize:11,textTransform:"uppercase"}}>Mantenimiento</span>
            </div>
            <h3 style={{fontSize:20,margin:"0 0 10px 0"}}>Incidencia de sincronización: Resuelto</h3>
            <p style={{color:"rgba(255,255,255,0.8)",lineHeight:1.6,marginBottom:14}}>
              El seguimiento local de música continuó funcionando normalmente en los equipos. La sincronización con los servicios comunitarios está completamente restablecida.
            </p>
            <div style={{display:"flex",gap:20,fontSize:13,color:"rgba(255,255,255,0.6)"}}>
              <span>Estado: <strong style={{color:"#8E9CA6"}}>Resuelto</strong></span>
              <span>Resolución: <strong>15:08 UTC</strong></span>
            </div>
          </article>
        </div>
      )}

      {/* TAB CONTENT: VERSIONES */}
      {activeTab === "versiones" && (
        <div style={{display:"flex",flexDirection:"column",gap:20}}>
          {[
            {
              version: "11.3",
              date: "18 oct 2026",
              title: "Migración a Electron/React, Letras Dinámicas y Personalización Completa",
              changes: [
                "Transición integral de WinUI/.NET a Electron/React con máxima estabilidad.",
                "Letras sincronizadas con shader WebGL adaptativo según los colores del álbum.",
                "Widget flotante sin bordes con modos mood y moodom sin retraso de portada (Ctrl + 0).",
                "Reforma de Login con efecto Circle Dithering interactivo sobre fotografía de Frank Ocean.",
                "Configuración de audio avanzada: afinación 432 Hz / 440 Hz, SoundTouchJS y ecualizador de 5 bandas.",
                "Perfiles de usuario/personas con biografía editable, 16 medallas e importación de temas por link o archivo."
              ]
            },
            {
              version: "7.0",
              date: "14 oct 2026",
              title: "Atmósfera Integrada, Fondo Animado y Seguimiento Ultra-Fluido",
              changes: [
                "Atmósfera ambiental difuminada integrada de forma nativa en Inicio y Split con orbes animados.",
                "Nuevo reloj monótono extrapolado para letras sincronizadas: erradica retrasos, atascos y repetición de versos.",
                "Optimización de barrido de caracteres sin recreación de objetos Inlines en la interfaz.",
                "Nuevo instalador visual enriquecido con ondas armónicas, partículas boreales y diseño aero obsidiana.",
                "Tipografías auténticas Akzidenz-Grotesk (Aileron) y EB Garamond aplicadas en toda la experiencia."
              ]
            },
            {
              version: "6.0.4",
              date: "14 oct 2026",
              title: "Medallas 3D, Letra por Letra y Atmósfera",
              changes: [
                "Modelos 3D de medallas con proyección en perspectiva, inspección interactiva por arrastre y reflejo dinámico de la portada.",
                "Seguimiento de letras letra por letra de alta fluidez en tiempo real.",
                "Modo Atmósfera integrado orgánicamente en Inicio y Modo Split.",
                "Nuevo instalador inmersivo para Windows con ecualizador dinámico y partículas boreales.",
                "Rediseño visual en tonos obsidiana profunda, tipografía noble y sin tonos fluorescentes."
              ]
            },
            {
              version: "5.0.0",
              date: "12 oct 2026",
              title: "Letras sincronizadas, Modo Atmósfera y Traducción",
              changes: [
                "Experiencia de letras sincronizadas en tiempo real inspirada en Apple Music.",
                "Modo atmósfera de color y bruma derivado de la portada en Inicio, Letras y Split.",
                "Traducción automática bidireccional de letras (Español ↔ Inglés).",
                "Modo Split con visualizador de carátula y tipografía flotante libre de recuadros.",
                "Corrección de cierre al alternar Split y nuevo instalador nativo de Windows (Moodm-v5.0-Windows.exe)."
              ]
            },
            {
              version: "0.5.0",
              date: "25 sep 2026",
              title: "Perfil y base social",
              changes: [
                "Perfil musical con foto local, usuario, biografía y país opcional.",
                "16 medallas automáticas calculadas desde sesiones reales.",
                "Configuración secundaria y privacidad social (social-privacy.json).",
                "Búsqueda de perfiles, seguir, bloqueo, reporte y feed social con Me gusta.",
                "Ejecutable oficial windows/release-0.5/Moodm.App.exe listo."
              ]
            },
            {
              version: "0.4.0",
              date: "25 sep 2026",
              title: "Biblioteca y personalización",
              changes: [
                "Biblioteca enriquecida con desglose por canciones, artistas y álbumes.",
                "Explorador de géneros con ponderación por tiempo real escuchado.",
                "Temas visuales e idiomas en configuración.",
                "Foto de perfil local guardada en %LOCALAPPDATA%/Moodm."
              ]
            },
            {
              version: "0.3.0",
              date: "24 sep 2026",
              title: "Cuentas y recuperación",
              changes: [
                "Servicio de cuentas y sincronización comunitaria privada.",
                "Recuperación de contraseña vía código de correo electrónico.",
                "Clave de emergencia privada para rescate de cuenta.",
                "Compatibilidad con cliente iOS."
              ]
            },
            {
              version: "0.1.0",
              date: "24 sep 2026",
              title: "Motor local y detección GSMTC",
              changes: [
                "Detector de sesiones multimedia separado de la ventana de interfaz.",
                "Medición de tiempo observado sin sumar pausas.",
                "Almacenamiento local privado y exportador CSV."
              ]
            }
          ].map(v=>(
            <article key={v.version} style={{
              background:"rgba(255,255,255,0.02)",
              border:"1px solid rgba(255,255,255,0.08)",
              borderRadius:14,
              padding:24
            }}>
              <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",marginBottom:8}}>
                <h3 style={{fontSize:20,margin:0,color:"#fff"}}>Versión {v.version} — {v.title}</h3>
                <span style={{color:"rgba(255,255,255,0.4)",fontSize:13}}>{v.date}</span>
              </div>
              <ul style={{margin:"12px 0 0 18px",padding:0,color:"rgba(255,255,255,0.75)",lineHeight:1.6}}>
                {v.changes.map(c=><li key={c}>{c}</li>)}
              </ul>
            </article>
          ))}
        </div>
      )}

      {/* TAB CONTENT: FUNCIONES */}
      {activeTab === "funciones" && (
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(240px, 1fr))",gap:16}}>
          {[
            {icon:ShieldCheck,title:"Privacidad desde el inicio",desc:"Tu perfil es privado por defecto. Tu configuración se guarda en social-privacy.json."},
            {icon:Award,title:"16 Medallas Verificadas",desc:"Construidas a partir de tus sesiones reales terminadas, no de estimaciones ficticias."},
            {icon:Monitor,title:"Detección en segundo plano",desc:"Observa sesiones multimedia de Windows (Spotify, navegadores, reproductores locales)."},
            {icon:Sparkles,title:"Feed Comunitario",desc:"Sigue perfiles públicos y comparte hitos musicales con confirmación explícita."}
          ].map(f=>(
            <div key={f.title} style={{background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.08)",borderRadius:12,padding:20}}>
              <f.icon size={26} strokeWidth={1.4} style={{color:"#8E9CA6",marginBottom:12}}/>
              <h3 style={{fontSize:16,margin:"0 0 8px 0",color:"#fff"}}>{f.title}</h3>
              <p style={{fontSize:13,color:"rgba(255,255,255,0.7)",lineHeight:1.5,margin:0}}>{f.desc}</p>
            </div>
          ))}
        </div>
      )}

      {/* TAB CONTENT: ESTADO DE SERVICIOS */}
      {activeTab === "estado" && (
        <div style={{background:"rgba(255,255,255,0.02)",border:"1px solid rgba(255,255,255,0.08)",borderRadius:14,padding:24}}>
          <h3 style={{fontSize:18,marginBottom:18,color:"#fff"}}>Monitor en tiempo real de servicios</h3>
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            {[
              ["Moodm Core","Operativo","#6B8E78"],
              ["Moodm Cloud","Operativo","#6B8E78"],
              ["Perfiles Sociales","Operativo","#6B8E78"],
              ["Sincronización","Operativo","#6B8E78"],
              ["Spotify Connector","Estable","#728994"],
              ["Actualizaciones","Operativo","#6B8E78"]
            ].map(([service,status,color])=>(
              <div key={service} style={{
                display:"flex",
                alignItems:"center",
                justifyContent:"space-between",
                padding:"10px 14px",
                background:"rgba(0,0,0,0.3)",
                borderRadius:8
              }}>
                <span style={{fontSize:14,color:"#fff"}}>{service}</span>
                <span style={{fontSize:13,color,display:"flex",alignItems:"center",gap:6,fontWeight:600}}>
                  {/* dot removed */}
                  {status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB CONTENT: CONSEJOS */}
      {activeTab === "consejos" && (
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          {[
            {
              title: "¿Sabías que puedes excluir una escucha?",
              text: "Si Moodm identifica un vídeo o podcast como música: Ve a Actividad → ··· → Excluir de estadísticas. La reproducción se conserva en el historial pero deja de alterar tus métricas."
            },
            {
              title: "Clave de emergencia privada",
              text: "Genera tu clave de recuperación en Configuración → Cuenta. Guárdala de forma segura: te permite restablecer tu contraseña aunque pierdas el acceso a tu correo."
            },
            {
              title: "Cerrar la ventana no detiene el detector",
              text: "Para mantener el historial continuo, el agente permanece activo. Si quieres cerrarlo por completo, usa Preferencias → Detener detector y cerrar Moodm."
            }
          ].map(c=>(
            <div key={c.title} style={{background:"rgba(255,255,255,0.02)",border:"1px solid rgba(255,255,255,0.08)",borderRadius:12,padding:20}}>
              <h3 style={{fontSize:16,margin:"0 0 8px 0",color:"#C5A046"}}>{c.title}</h3>
              <p style={{fontSize:14,color:"rgba(255,255,255,0.8)",lineHeight:1.6,margin:0}}>{c.text}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

