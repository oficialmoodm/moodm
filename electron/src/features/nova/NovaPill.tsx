import { LuDisc3, LuPause, LuPlay, LuSkipBack, LuSkipForward } from "react-icons/lu";
import type { NovaTheme } from "./contracts";
import "./nova-pill.css";

export interface NovaPillProps {
  title: string;
  artist: string;
  cover?: string | null;
  playing: boolean;
  theme: NovaTheme;
  progress?: number;
  onExpand?: () => void;
  onTransport?: (action: "prev" | "togglePlay" | "next") => void;
  onSeek?: (fraction: number) => void;
}

export function NovaPill({ title, artist, cover, playing, theme, progress, onExpand, onTransport, onSeek }: NovaPillProps) {
  const details = <>
    <span className="nova-disc">{cover ? <img src={cover} alt="" draggable={false} /> : <LuDisc3 />}</span>
    <span className="nova-track"><strong>{title}</strong><small>{artist}</small></span>
  </>;
  return <div className="nova-pill" data-theme={theme}>
    {onExpand ? <button type="button" className="nova-details" onClick={onExpand} aria-label={`Abrir o cerrar Nova · ${title}`}>{details}</button>
      : <span className="nova-details">{details}</span>}
    <span className="nova-transport">{([
      ["prev", "Anterior", LuSkipBack],
      ["togglePlay", playing ? "Pausar" : "Reproducir", playing ? LuPause : LuPlay],
      ["next", "Siguiente", LuSkipForward],
    ] as const).map(([action, label, Icon]) => onTransport
      ? <button type="button" key={action} data-action={action} onClick={() => onTransport(action)} aria-label={label}><Icon /></button>
      : <span key={action} data-action={action}><Icon /></span>)}</span>
    {onSeek && <input className="nova-seek" type="range" aria-label="Posición de reproducción" min={0} max={1000}
      value={Math.round((progress ?? 0) * 1000)} onChange={e => onSeek(Number(e.currentTarget.value) / 1000)} />}
  </div>;
}
