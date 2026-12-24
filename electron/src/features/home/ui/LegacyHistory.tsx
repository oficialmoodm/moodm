import { useEffect, useState } from "react";
type Inspection = { sessions: number; tracks: number; artists: number };
type Report = { sessionsFound: number; sessionsImported: number; tracksCreated: number; artistsCreated: number; albumsCreated: number; duplicatesSkipped: number; errors: number };
type Summary = { stats: { sessions: number; listenedMs: number; tracks: number; artists: number }; errors: Array<{ legacy_record_id: string; reason: string }>; recent: Array<{ title: string; artist: string; album: string; started_at: string }> };
export default function LegacyHistory() {
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showOffer, setShowOffer] = useState(true);
  useEffect(() => {
    window.moodmElectron?.moodmHistory("inspect").then(setInspection).catch(() => setError("No se pudo inspeccionar el historial anterior."));
    window.moodmElectron?.moodmHistory("summary").then(setSummary).catch(() => {});
  }, []);
  const migrate = async () => {
    setBusy(true); setError("");
    try {
      const result: Report = await window.moodmElectron!.moodmHistory("import");
      setReport(result); setInspection(null); setSummary(await window.moodmElectron!.moodmHistory("summary"));
    } catch { setError("No se pudo importar el historial. El archivo original permanece intacto."); }
    finally { setBusy(false); }
  };
  if (!inspection && !summary && !error && !report) return null;
  return <section className="relative z-10 mx-8 mt-12 rounded-2xl bg-white/5 p-6 text-white" aria-label="Historial local de Moodm">
    {inspection && <div>
      <h2 className="text-xl font-semibold">Encontramos tu historial de Moodm</h2>
      <p className="mt-2 text-white/70">{inspection.sessions.toLocaleString()} reproducciones · {inspection.tracks.toLocaleString()} canciones · {inspection.artists.toLocaleString()} artistas</p>
      {showOffer ? <><p className="mt-2 text-white/60">Podemos importarlo a esta versión y guardar una copia de seguridad sin modificar el archivo original.</p><div className="mt-4 flex gap-3"><button className="rounded-lg bg-white px-4 py-2 text-black" disabled={busy} onClick={migrate}>{busy ? "Importando…" : "Importar historial"}</button><button className="rounded-lg border border-white/20 px-4 py-2" disabled={busy} onClick={() => setShowOffer(false)}>Ahora no</button></div></> : <button className="mt-3 underline" onClick={() => setShowOffer(true)}>Revisar importación</button>}
    </div>}
    {report && <div><h2 className="text-xl font-semibold">Historial importado</h2><p className="mt-2 text-white/70">{report.sessionsFound} procesadas · {report.sessionsImported} importadas · {report.duplicatesSkipped} duplicadas · {report.errors} con errores</p><p className="text-white/60">{report.tracksCreated} canciones · {report.artistsCreated} artistas · {report.albumsCreated} álbumes</p></div>}
    {error && <p role="alert" className="mt-2 text-amber-200">{error}</p>}
    {summary && <div className="mt-4"><h2 className="text-lg font-semibold">Tu historial local</h2><p className="text-white/60">{summary.stats.sessions} reproducciones · {Math.floor(summary.stats.listenedMs / 3600000)} h escuchadas · {summary.stats.tracks} canciones · {summary.stats.artists} artistas</p><ul className="mt-3 max-h-56 overflow-y-auto text-sm text-white/70">{summary.recent.map((item, i) => <li key={i} className="border-t border-white/10 py-2">{item.title} · {item.artist} <span className="text-white/40">{item.album}</span></li>)}</ul>{summary.errors.length > 0 && <details className="mt-3 text-sm text-amber-200"><summary>Revisar registros no importados</summary><ul>{summary.errors.map((item) => <li key={item.legacy_record_id}>{item.legacy_record_id}: {item.reason}</li>)}</ul></details>}</div>}
  </section>;
}
