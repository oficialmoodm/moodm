import { useEffect, useRef, useState } from "react";
import { LuBatteryFull, LuFolder, LuGlobe, LuMusic, LuRefreshCw, LuSearch, LuVolume2, LuWifi } from "react-icons/lu";
import { NovaPill, type NovaPillProps } from "./NovaPill";
import type { NovaTaskbarLayout } from "./contracts";
import "./placement-editor.css";

type Bounds = { x: number; y: number; width: number; height: number };
interface Props {
  layout: NovaTaskbarLayout | null;
  bounds: Bounds | null;
  width: number;
  center: number;
  pill: NovaPillProps;
  enabled: boolean;
  desktop: boolean;
  loading: boolean;
  onCapture: () => void;
  onPlace: (center: number) => void;
}

function SampleBar() {
  return <div className="nova-sample" aria-hidden="true">
    <span className="nova-start"><i/><i/><i/><i/></span><span className="nova-search"><LuSearch/> Buscar</span>
    <LuFolder color="#ffbf48"/><LuGlobe color="#57b1ff"/><LuMusic color="#67d590"/>
    <span className="nova-systray"><LuVolume2/><LuWifi/><LuBatteryFull/></span>
  </div>;
}

const clamp = (n: number, max = 1) => Math.max(0, Math.min(max, n));

export function NovaPlacementEditor({layout,bounds,width,center,pill,enabled,desktop,loading,onCapture,onPlace}: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; start: number; center: number; scale: number; next: number } | null>(null);
  const [stageWidth, setStageWidth] = useState(760);
  const [draft, setDraft] = useState<number | null>(null);
  const [actual, setActual] = useState(false);

  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => setStageWidth(Math.max(1, entry.contentRect.width)));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!enabled) { gesture.current = null; setDraft(null); }
  }, [enabled]);

  const rect = layout?.taskbarRect;
  const barWidth = rect?.width || 1280;
  const barLeft = rect?.x || 0;
  const measuredWidth = Math.min(bounds?.width || width, barWidth);
  const current = bounds ? clamp((bounds.x - barLeft + measuredWidth / 2) / barWidth) : center;
  const editing = draft !== null;
  const fraction = draft ?? current;
  const snapshot = layout?.snapshotDataUrl;
  const above = !!(rect && bounds && bounds.y + bounds.height <= rect.y);
  const blocked = editing && layout?.ok && !!layout.freeIntervals?.length && !layout.freeIntervals.some(interval => {
    const left = barLeft + fraction * barWidth - width / 2;
    return left >= interval.x && left + width <= interval.x + interval.width;
  });
  const collision = layout?.collision;
  const cancel = () => { gesture.current = null; setDraft(null); };
  function row(detail: boolean) {
    const scale = detail || actual ? Math.min(1, stageWidth / Math.min(194, barWidth)) : Math.min(1, stageWidth / barWidth);
    const surfaceWidth = Math.max(stageWidth, barWidth * scale);
    const origin = clamp((gesture.current?.center ?? current) * surfaceWidth - stageWidth / 2, surfaceWidth - stageWidth);
    const w = Math.min((editing ? width : measuredWidth) * scale, surfaceWidth);
    const left = clamp(fraction * surfaceWidth - w / 2, surfaceWidth - w) - origin;
    return <div className="nova-strip" data-above={!editing && above} aria-label={detail ? "Detalle de la ubicación" : "Vista de la barra completa"}>
      <div className="nova-strip-background" style={{left: -origin, width:surfaceWidth}}>
        {snapshot ? <img src={snapshot} alt="" draggable={false}/> : <SampleBar/>}
      </div>
      <div role="slider" aria-label={detail ? "Ajustar ubicación de Nova" : "Mover Nova en la barra"} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(fraction*100)} aria-disabled={!enabled} tabIndex={enabled ? 0 : -1}
        className="nova-grip" data-moving={editing} style={{left,width:w}}
        onPointerDown={e=>{
          if (!enabled || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.focus({preventScroll:true});
          e.currentTarget.setPointerCapture(e.pointerId);
          gesture.current = {id:e.pointerId,start:e.clientX,center:current,scale:surfaceWidth,next:current};
          setDraft(current);
        }}
        onPointerMove={e=>{
          const g = gesture.current;
          if (!g || g.id !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          g.next = clamp(g.center + (e.clientX-g.start)/g.scale);
          setDraft(g.next);
        }}
        onPointerUp={e=>{
          const g = gesture.current;
          if (g?.id !== e.pointerId) return;
          if (enabled && Math.abs(e.clientX-g.start)>1) onPlace(clamp(g.center+(e.clientX-g.start)/g.scale));
          cancel();
        }}
        onLostPointerCapture={cancel} onPointerCancel={cancel}
        onKeyDown={e=>{
          if (e.key === "Escape") { cancel(); return; }
          if (!enabled || !["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
          e.preventDefault();
          const step = (e.shiftKey ? 24 : 4)/barWidth;
          onPlace(e.key === "Home" ? 0 : e.key === "End" ? 1 : clamp(fraction + (e.key === "ArrowLeft" ? -step : step)));
        }}>
        <div className="nova-grip-face" style={{width:w/scale,transform:`scale(${scale})`}}><NovaPill {...pill}/></div>
      </div>
    </div>;
  }
  return <section className="nova-editor" ref={stage} aria-label="Ubicación de Nova">
    <div className="nova-editor-head"><div><strong>{snapshot ? "Captura de la barra de tareas" : "Vista previa de la barra de tareas"}</strong>
      {blocked || (!editing && collision?.adjusted && !above) ? <span className="nova-warning">{editing ? "Zona ocupada" : "Colisión evitada"}</span> : null}
      <small>{layout?.ok ? `Barra ${layout.alignment === "left" ? "alineada a la izquierda" : "centrada"} · ${layout.items?.length ?? 0} apps · Nova ${measuredWidth} px` : "Barra de ejemplo"}</small></div>
      <div className="nova-preview-tools"><button type="button" aria-pressed={actual} onClick={()=>setActual(v=>!v)}>{actual ? "Escala 1:1" : "Panorámico"}</button>
      {desktop && <button type="button" disabled={!enabled || loading} onClick={onCapture}><LuRefreshCw/>{loading ? "Capturando…" : "Capturar barra real"}</button>}</div>
    </div>
    {row(false)}
    <div className="nova-strip-caption"><span>{above && !editing ? "Nova está encima de la barra." : "Arrastra la cápsula para colocarla."}</span><span>{rect ? `Barra ${rect.width} × ${rect.height} px` : "Vista previa"}</span></div>
    {row(true)}
  </section>;
}
