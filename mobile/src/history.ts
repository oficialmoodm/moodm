export type Listen = {
  id: string;
  title: string;
  artist: string;
  album: string;
  source: string;
  date: string;
  ms: number;
  qualified: boolean;
  excluded: boolean;
};
export function parseHistory(csv: string): Listen[] {
  if (csv.length > 15_000_000)
    throw new Error("El archivo es demasiado grande. Máximo 15 MB.");
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"') {
      if (quoted && csv[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && csv[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) throw new Error("El CSV contiene comillas sin cerrar.");
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const header = rows.shift()?.map((h) => h.replace(/^\uFEFF/, "")) || [];
  if (
    !["id", "titulo", "artista", "album", "inicio", "escuchado_ms"].every((h) =>
      header.includes(h),
    )
  )
    throw new Error("Selecciona un CSV exportado por Moodm para Windows.");
  const get = (r: string[], h: string) => r[header.indexOf(h)] || "";
  const unique = new Map<string, Listen>();
  for (const r of rows) {
    const ms = Number(get(r, "escuchado_ms")),
      date = get(r, "inicio");
    if (!Number.isFinite(ms) || ms < 0 || !Number.isFinite(Date.parse(date)))
      continue;
    const id = get(r, "id");
    if (!id) continue;
    unique.set(id, {
      id,
      title: get(r, "titulo"),
      artist: get(r, "artista"),
      album: get(r, "album"),
      source: get(r, "aplicacion"),
      date,
      ms,
      qualified: get(r, "valida").toLowerCase() === "true",
      excluded: get(r, "excluida").toLowerCase() === "true",
    });
  }
  return [...unique.values()].sort(
    (a, b) => Date.parse(b.date) - Date.parse(a.date),
  );
}
export function duration(ms: number) {
  const minutes = Math.floor(ms / 60000);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)} h ${minutes % 60} min`
    : `${minutes} min`;
}
export function library(listens: Listen[], kind: "title" | "artist" | "album") {
  const map = new Map<
    string,
    { name: string; artist: string; ms: number; plays: number; rows: Listen[] }
  >();
  for (const s of listens.filter((s) => !s.excluded)) {
    const name = s[kind];
    if (!name) continue;
    const key = JSON.stringify(
      kind === "title"
        ? [s.artist, s.album, name]
        : kind === "album"
          ? [s.artist, name]
          : [name],
    );
    const g = map.get(key) || {
      name,
      artist: s.artist,
      ms: 0,
      plays: 0,
      rows: [],
    };
    g.ms += s.ms;
    g.plays += s.qualified ? 1 : 0;
    g.rows.push(s);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.ms - a.ms);
}
