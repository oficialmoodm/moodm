import type {
  MomentFinderMatch,
  UndertoneAnalysis,
  UndertoneChordEvent,
  UndertoneCorrectionsRecord,
  UndertoneExplanationTopic,
  UndertoneFragmentIntelligence,
  UndertoneFragmentIntelligenceItem,
} from './types';

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const NOTE_NAMES_ES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'] as const;

// Krumhansl-Schmuckler key profiles (major & harmonic/natural minor)
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];

export const COMMON_KEYS = [
  'Do Mayor', 'La menor', 'Sol Mayor', 'Mi menor', 'Re Mayor', 'Si menor',
  'La Mayor', 'Fa# menor', 'Mi Mayor', 'Do# menor', 'Si Mayor', 'Sol# menor',
  'Fa Mayor', 'Re menor', 'Sib Mayor', 'Sol menor', 'Mib Mayor', 'Do menor',
  'Lab Mayor', 'Fa menor', 'Reb Mayor', 'Sib menor', 'Solb Mayor', 'Mib menor',
];

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = a.length;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den > 1e-9 ? num / den : 0;
}

export function buildScaleNotes(rootIdx: number, mode: 'Mayor' | 'menor'): string[] {
  const intervals = mode === 'Mayor' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10];
  return intervals.map((step) => NOTE_NAMES[(rootIdx + step) % 12]);
}

/**
 * Estimates musical key, mode, Camelot code and confidence from a 12-bin chromagram.
 */
export function detectKeyFromChroma(chromaTotals: number[]): {
  keyLabel: string;
  rootIdx: number;
  rootNote: string;
  mode: 'Mayor' | 'menor';
  scaleNotes: string[];
  camelot: string;
  confidence: number;
} {
  const normalized = chromaTotals.length === 12 ? chromaTotals : new Array(12).fill(1);
  let bestScore = -Infinity;
  let secondScore = -Infinity;
  let bestRoot = 9;
  let bestMode: 'Mayor' | 'menor' = 'menor';

  for (let root = 0; root < 12; root++) {
    const rotated = new Array<number>(12);
    for (let i = 0; i < 12; i++) rotated[i] = normalized[(root + i) % 12];

    const majCorr = pearsonCorrelation(rotated, MAJOR_PROFILE);
    if (majCorr > bestScore) {
      secondScore = bestScore;
      bestScore = majCorr;
      bestRoot = root;
      bestMode = 'Mayor';
    } else if (majCorr > secondScore) {
      secondScore = majCorr;
    }

    const minCorr = pearsonCorrelation(rotated, MINOR_PROFILE);
    if (minCorr > bestScore) {
      secondScore = bestScore;
      bestScore = minCorr;
      bestRoot = root;
      bestMode = 'menor';
    } else if (minCorr > secondScore) {
      secondScore = minCorr;
    }
  }

  const margin = Math.max(0, bestScore - Math.max(0, secondScore));
  const confidence = Math.round(Math.max(38, Math.min(96, 52 + bestScore * 32 + margin * 80)));

  return {
    keyLabel: `${NOTE_NAMES_ES[bestRoot]} ${bestMode}`,
    rootIdx: bestRoot,
    rootNote: NOTE_NAMES[bestRoot],
    mode: bestMode,
    scaleNotes: buildScaleNotes(bestRoot, bestMode),
    camelot: bestMode === 'Mayor' ? CAMELOT_MAJOR[bestRoot] : CAMELOT_MINOR[bestRoot],
    confidence,
  };
}

type ChordQuality = { suffix: string; intervals: number[] };
const CHORD_TEMPLATES: ChordQuality[] = [
  { suffix: '', intervals: [0, 4, 7] },
  { suffix: 'm', intervals: [0, 3, 7] },
  { suffix: 'm7', intervals: [0, 3, 7, 10] },
  { suffix: 'maj7', intervals: [0, 4, 7, 11] },
  { suffix: '7', intervals: [0, 4, 7, 10] },
  { suffix: 'sus4', intervals: [0, 5, 7] },
];

export function romanNumeralForChord(
  chordRootIdx: number,
  suffix: string,
  keyRootIdx: number,
  keyMode: 'Mayor' | 'menor',
): string {
  const semi = (chordRootIdx - keyRootIdx + 12) % 12;
  const isMinorChord = suffix.startsWith('m') && !suffix.startsWith('maj');
  if (keyMode === 'Mayor') {
    const map: Record<number, string> = {
      0: 'I', 1: 'bII', 2: 'ii', 3: 'bIII', 4: 'iii', 5: 'IV',
      6: '#IV', 7: 'V', 8: 'bVI', 9: 'vi', 10: 'bVII', 11: 'vii°',
    };
    const base = map[semi] || 'I';
    return isMinorChord ? base.toLowerCase() : base;
  }
  const mapMinor: Record<number, string> = {
    0: 'i', 1: 'bII', 2: 'ii°', 3: 'III', 4: '#III', 5: 'iv',
    6: '#iv', 7: 'v', 8: 'VI', 9: '#vi', 10: 'VII', 11: 'vii°',
  };
  const base = mapMinor[semi] || 'i';
  if (semi === 7 && !isMinorChord) return 'V';
  return isMinorChord ? base.toLowerCase() : base;
}

/**
 * Matches the closest triad / seventh chord to a 12-pitch chroma slice.
 */
export function matchChordFromChroma(
  chroma12: number[],
  keyRootIdx = 9,
  keyMode: 'Mayor' | 'menor' = 'menor',
): { chord: string; romanNumeral: string; confidence: number; bassNote: string } {
  let maxVal = 0;
  for (let i = 0; i < 12; i++) if (chroma12[i] > maxVal) maxVal = chroma12[i];
  if (maxVal <= 1e-6) {
    return { chord: NOTE_NAMES[keyRootIdx], romanNumeral: keyMode === 'Mayor' ? 'I' : 'i', confidence: 40, bassNote: NOTE_NAMES[keyRootIdx] };
  }

  let bestScore = -Infinity;
  let secondScore = -Infinity;
  let bestChord = 'Am';
  let bestRoot = keyRootIdx;
  let bestSuffix = 'm';

  const totalEnergy = chroma12.reduce((a, b) => a + b, 0) || 1;
  for (let root = 0; root < 12; root++) {
    for (const tpl of CHORD_TEMPLATES) {
      let inChord = 0;
      const inSet = new Set(tpl.intervals.map((iv) => (root + iv) % 12));
      for (const noteIdx of inSet) {
        inChord += chroma12[noteIdx] * (noteIdx === root ? 1.35 : 1.0);
      }
      let outChord = 0;
      for (let i = 0; i < 12; i++) {
        if (!inSet.has(i)) outChord += chroma12[i];
      }
      // Mild preference for triads unless 7th color note is prominent
      const penalty = tpl.intervals.length > 3 ? 0.08 * totalEnergy : 0;
      const diatonicBonus = (root === keyRootIdx ? 0.06 : 0) * totalEnergy;
      const score = inChord - outChord * 0.55 - penalty + diatonicBonus;
      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        bestRoot = root;
        bestSuffix = tpl.suffix;
        bestChord = `${NOTE_NAMES[root]}${tpl.suffix}`;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }
  }

  const ratio = Math.max(0, (bestScore - Math.max(0, secondScore)) / totalEnergy);
  const confidence = Math.round(Math.max(46, Math.min(94, 58 + ratio * 110)));

  return {
    chord: bestChord,
    romanNumeral: romanNumeralForChord(bestRoot, bestSuffix, keyRootIdx, keyMode),
    confidence,
    bassNote: NOTE_NAMES[bestRoot],
  };
}

function describeRomanFunction(roman: string): string {
  const clean = roman.replace(/[°#]/g, '').toLowerCase();
  if (clean === 'i') return 'Tónica: centro de gravedad de la tonalidad, aporta reposo y resolución.';
  if (clean === 'iv') return 'Subdominante: abre el discurso armónico y crea movimiento alejándose del reposo.';
  if (clean === 'v') return 'Dominante: genera tensión armónica que pide resolver de vuelta hacia la tónica.';
  if (clean === 'vi') return 'Submediante / Relativa: aporta color introspectivo y continuidad melódica suave.';
  if (clean === 'iii') return 'Mediante: puente cálido que conecta estabilidad con expansión emocional.';
  if (clean === 'vii') return 'Subtónica / Sensible: empuje ascendente frecuente en música pop, hip-hop y rock.';
  return 'Acorde de paso o intercambio modal que añade contraste tímbrico a la progresión.';
}

function getChordNotesFromSymbol(chord: string): string[] {
  const m = /^([A-G]#?)(.*)$/.exec(chord.trim());
  if (!m) return ['A', 'C', 'E'];
  const rootIdx = NOTE_NAMES.indexOf(m[1] as (typeof NOTE_NAMES)[number]);
  if (rootIdx < 0) return [m[1]];
  const suffix = m[2];
  const tpl = CHORD_TEMPLATES.find((t) => t.suffix === suffix) || CHORD_TEMPLATES[0];
  return tpl.intervals.map((iv) => NOTE_NAMES[(rootIdx + iv) % 12]);
}

/**
 * Generates contextual music-theory & production explanations when the user clicks
 * a chord, section, instrument, key, or stem inside UNDERTONE (Phase 5 Intelligence).
 */
export function explainMusicalElement(
  topic: UndertoneExplanationTopic,
  analysis: UndertoneAnalysis,
): { title: string; badge: string; explanation: string; listeningTip: string } {
  if (topic.kind === 'chord') {
    const notes = getChordNotesFromSymbol(topic.chord.chord).join(' – ');
    return {
      title: `Acorde ${topic.chord.chord} (${topic.chord.romanNumeral})`,
      badge: `Confianza ${topic.chord.confidence}% · Bajo en ${topic.chord.bassNote}`,
      explanation: `En ${analysis.theory.keyLabel}, ${topic.chord.chord} cumple función ${topic.chord.romanNumeral}. ${describeRomanFunction(topic.chord.romanNumeral)} Sus notas base son ${notes}.`,
      listeningTip: `Para escucharlo con claridad, activa Solo (S) en «Instrumental» y «Bajo» en Studio View alrededor de ${Math.floor(topic.chord.timeSec / 60)}:${String(Math.floor(topic.chord.timeSec % 60)).padStart(2, '0')}.`,
    };
  }

  if (topic.kind === 'section') {
    return {
      title: `Sección: ${topic.segment.label}`,
      badge: `${topic.segment.energyPct}% energía · ${topic.segment.harmonyDensityPct}% densidad armónica`,
      explanation: topic.segment.description,
      listeningTip: `Observa cómo cambia la intensidad vertical del espectrograma entre ${Math.round(topic.segment.startSec)}s y ${Math.round(topic.segment.endSec)}s respecto a las secciones vecinas.`,
    };
  }

  if (topic.kind === 'instrument') {
    return {
      title: `Instrumento: ${topic.instrument.name}`,
      badge: `${topic.instrument.presencePct}% presencia · ${topic.instrument.dominantRange}`,
      explanation: `${topic.instrument.role} Ocupa principalmente la región de ${topic.instrument.dominantRange}, evitando competir con otros planos cuando la mezcla mantiene balance estéreo (${analysis.production.stereoWidthPct}%).`,
      listeningTip: `En Studio View puedes usar Mute (M) o Solo (S) sobre el canal asociado para comprobar cómo cambia el peso de la canción sin esta capa.`,
    };
  }

  if (topic.kind === 'stem') {
    return {
      title: `Pista aislada: ${topic.stem.label}`,
      badge: `${topic.stem.dominantRange} · ${topic.stem.methodLabel}`,
      explanation: `${topic.stem.subtitle} Recuerda que a partir de un archivo estéreo final se realiza separación espectral y espacial en tiempo real para estudiar cada componente.`,
      listeningTip: `Combina Solo (S) en Bajo + Batería para analizar exclusivamente el groove rítmico a ${analysis.rhythm.bpm} BPM.`,
    };
  }

  return {
    title: `Centro tonal: ${analysis.theory.keyLabel} (${analysis.theory.camelot})`,
    badge: `Escala: ${analysis.theory.scaleNotes.join(' · ')}`,
    explanation: `La distribución cromática global ubica la pieza en ${analysis.theory.keyLabel} con un ${analysis.theory.keyConfidence}% de coincidencia armónica según los perfiles tonales de Krumhansl-Schmuckler.`,
    listeningTip: `Si notas modulación o una afinación especial (p. ej. 432 Hz o medio tono abajo), puedes corregir la tonalidad manualmente en el panel de calibración.`,
  };
}

/**
 * Compares two cached Undertone analyses (Phase 6 Anatomy Advanced).
 */
export function compareAnalyses(a: UndertoneAnalysis, b: UndertoneAnalysis): {
  bpmDelta: number;
  harmonicCompatibility: string;
  energyDelta: number;
  dynamicDeltaDb: number;
  summary: string;
} {
  const bpmA = a.overrides?.bpm || a.rhythm.bpm;
  const bpmB = b.overrides?.bpm || b.rhythm.bpm;
  const bpmDelta = Math.round((bpmB - bpmA) * 10) / 10;

  const camA = parseInt(a.theory.camelot, 10) || 8;
  const camB = parseInt(b.theory.camelot, 10) || 8;
  const ringDiff = Math.min(Math.abs(camA - camB), 12 - Math.abs(camA - camB));
  const harmonicCompatibility =
    ringDiff === 0
      ? 'Compatible directa (misma zona Camelot)'
      : ringDiff === 1
        ? 'Transición armónica suave (±1 paso Camelot)'
        : ringDiff <= 2
          ? 'Contraste moderado (útil en puente/drop)'
          : 'Salto armónico pronunciado';

  const energyDelta = Math.round(b.production.energyPct - a.production.energyPct);
  const dynamicDeltaDb = Math.round((b.production.dynamicRangeDb - a.production.dynamicRangeDb) * 10) / 10;
  const summary = `Diferencia de ${Math.abs(bpmDelta)} BPM, energía ${energyDelta >= 0 ? `+${energyDelta}` : energyDelta}% y rango dinámico ${dynamicDeltaDb >= 0 ? `+${dynamicDeltaDb}` : dynamicDeltaDb} dB. ${harmonicCompatibility}.`;

  return { bpmDelta, harmonicCompatibility, energyDelta, dynamicDeltaDb, summary };
}

/**
 * Builds a clean downloadable Markdown report of the full analysis (Phase 6 export).
 */
export function buildAnalysisMarkdownReport(analysis: UndertoneAnalysis): string {
  const effBpm = analysis.overrides?.bpm || analysis.rhythm.bpm;
  const effKey = analysis.overrides?.keyLabel || analysis.theory.keyLabel;
  const effMeter = analysis.overrides?.timeSignature || analysis.rhythm.timeSignature;
  const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  return [
    `# MOODM / UNDERTONE — Informe Anatómico`,
    ``,
    `- **Pista:** ${analysis.title} — ${analysis.artist}${analysis.album ? ` (${analysis.album})` : ''}`,
    `- **Duración:** ${fmt(analysis.audio.durationSec)} · **Formato:** ${analysis.audio.format} · ${analysis.audio.sampleRateHz} Hz · ${analysis.audio.channels} canales`,
    `- **Origen de análisis:** ${analysis.isDemo ? 'Demostración conceptual ficticia' : analysis.isEstimatedOnly ? 'Metadatos públicos (sin archivo PCM)' : 'Señal de audio real decodificada'}`,
    `- **Fecha:** ${analysis.analyzedAt}`,
    ``,
    `## 1. Teoría Musical y Ritmo`,
    `- **BPM:** ${effBpm} (${analysis.rhythm.bpmConfidence}% confianza · estabilidad ${analysis.rhythm.tempoStabilityPct}%)`,
    `- **Tonalidad / Escala:** ${effKey} (${analysis.theory.camelot}) — Notas: ${analysis.theory.scaleNotes.join(', ')}`,
    `- **Compás:** ${effMeter} · Feel: ${analysis.rhythm.grooveFeel}`,
    `- **Progresión principal:** ${analysis.theory.topProgression.join(' → ')}`,
    ``,
    `## 2. Producción y Espectro`,
    `- **Energía:** ${analysis.production.energyPct}% · **RMS:** ${analysis.production.rmsDb} dBFS · **Pico:** ${analysis.production.peakDb} dBFS · **Rango Dinámico:** ${analysis.production.dynamicRangeDb} dB`,
    `- **Centroide espectral:** ${analysis.production.spectralCentroidHz} Hz · **Amplitud estéreo:** ${analysis.production.stereoWidthPct}%`,
    ...analysis.production.frequencyBands.map((b) => `  - ${b.label} (${b.rangeHz}): ${b.energyPct}%`),
    ``,
    `## 3. Estructura detectada`,
    ...analysis.structure.map((s) => `- **${s.label}** [${fmt(s.startSec)} – ${fmt(s.endSec)}] (${s.energyPct}% energía): ${s.description}`),
    ``,
    `## 4. Créditos (${analysis.credits.source})`,
    `- **Productores:** ${analysis.credits.producers.map((p) => p.name).join(', ') || 'No publicado'}`,
    `- **Compositores:** ${analysis.credits.composers.map((p) => p.name).join(', ') || 'No publicado'}`,
    `- **Ingenieros:** ${analysis.credits.engineers.map((p) => p.name).join(', ') || 'No publicado'}`,
    analysis.overrides?.notes ? `\n## 5. Notas personales\n${analysis.overrides.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Applies user non-destructive corrections (chords, BPM, key, meter) onto an analysis clone
 * while preserving original algorithmic detections in `originalChord`.
 */
export function applyNonDestructiveCorrections(
  analysis: UndertoneAnalysis,
  corrections?: UndertoneCorrectionsRecord | null,
): UndertoneAnalysis {
  if (!corrections) return analysis;
  const editsByStart = new Map(
    (corrections.chordEdits || []).map((e) => [`${Math.round(e.timeSec * 10)}:${Math.round(e.endSec * 10)}`, e]),
  );

  const nextChords = analysis.theory.chordsTimeline.map((ch) => {
    const key = `${Math.round(ch.timeSec * 10)}:${Math.round(ch.endSec * 10)}`;
    const edit = editsByStart.get(key);
    const originalChord = ch.originalChord || ch.chord;
    if (!edit || !edit.correctedChord.trim()) {
      return { ...ch, originalChord };
    }
    const cleanChord = edit.correctedChord.trim();
    const bassNote = cleanChord.includes('/') ? cleanChord.split('/')[1] : cleanChord.replace(/[^A-G#b].*$/, '') || ch.bassNote;
    return {
      ...ch,
      originalChord,
      chord: cleanChord,
      bassNote,
      inversion: edit.inversion || (cleanChord.includes('/') ? cleanChord.split('/')[1] : ch.inversion),
      correctedByUser: cleanChord !== originalChord,
    };
  });

  const effBpm = typeof corrections.bpm === 'number' && corrections.bpm > 20 ? corrections.bpm : analysis.rhythm.bpm;
  const effKey = corrections.keyLabel?.trim() || analysis.theory.keyLabel;
  const effMeter = corrections.meter?.trim() || analysis.rhythm.timeSignature;

  return {
    ...analysis,
    theory: {
      ...analysis.theory,
      keyLabel: effKey,
      chordsTimeline: nextChords,
    },
    rhythm: {
      ...analysis.rhythm,
      bpm: effBpm,
      timeSignature: effMeter,
      halfTimeBpm: Math.round((effBpm / 2) * 10) / 10,
      doubleTimeBpm: Math.round(effBpm * 2 * 10) / 10,
    },
    estimates: analysis.estimates
      ? {
          ...analysis.estimates,
          bpm: {
            ...analysis.estimates.bpm,
            value: effBpm,
            source: typeof corrections.bpm === 'number' ? 'user_corrected' : analysis.estimates.bpm.source,
          },
          key: {
            ...analysis.estimates.key,
            value: effKey,
            source: corrections.keyLabel ? 'user_corrected' : analysis.estimates.key.source,
          },
          meter: {
            ...analysis.estimates.meter,
            value: effMeter,
            source: corrections.meter ? 'user_corrected' : analysis.estimates.meter.source,
          },
        }
      : undefined,
  };
}

/**
 * Searches the analyzed timeline across stems, transients, energy bands, chords & structure
 * using musical natural-language queries ("batería se detiene", "solo voz", "entrada de bajo", etc.).
 */
export function findMomentsByQuery(analysis: UndertoneAnalysis, rawQuery: string): MomentFinderMatch[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const matches: MomentFinderMatch[] = [];
  const mf = analysis.momentFeatures;
  const duration = Math.max(1, analysis.audio.durationSec);

  const wantNoDrums =
    (q.includes('bater') || q.includes('drum') || q.includes('percu')) &&
    (q.includes('detien') || q.includes('sin') || q.includes('para') || q.includes('cae') || q.includes('stop') || q.includes('drop') || q.includes('solo'));
  const wantSoloVocals = q.includes('voz') || q.includes('vocal') || q.includes('canto');
  const wantBass = q.includes('bajo') || q.includes('sub') || q.includes('grave') || q.includes('bass');
  const wantClimax = q.includes('climax') || q.includes('clímax') || q.includes('fuerte') || q.includes('explos') || q.includes('energ') || q.includes('coro');
  const wantTransient = q.includes('transien') || q.includes('golpe') || q.includes('ataque') || q.includes('ritmo');
  const wantChordChange = q.includes('acorde') || q.includes('armon') || q.includes('cambio') || q.includes('modul');

  if (mf && mf.rmsCurve.length > 0) {
    const frames = mf.rmsCurve.length;
    const step = mf.frameStepSec || duration / frames;
    for (let f = 0; f < frames; f++) {
      const t0 = Math.round(f * step * 10) / 10;
      const t1 = Math.min(duration, Math.round((f + 1) * step * 10) / 10);
      const drums = mf.drumActivity[f] ?? 0.5;
      const vocals = mf.vocalActivity[f] ?? 0.5;
      const bass = mf.bassActivity[f] ?? 0.5;
      const rms = mf.rmsCurve[f] ?? 0.5;
      const trans = mf.transientDensity[f] ?? 0.5;

      if (wantNoDrums && wantSoloVocals && drums <= 0.25 && vocals >= 0.65) {
        matches.push({
          id: `mf-nodrum-voc-${f}`,
          timeSec: t0,
          endSec: t1,
          title: 'Batería detenida · Protagonismo vocal',
          reason: `Actividad de batería en ${Math.round(drums * 100)}% mientras la banda vocal alcanza ${Math.round(vocals * 100)}%.`,
          source: 'estimated',
          score: Math.min(99, Math.round(68 + (vocals - drums) * 36)),
        });
      } else if (wantNoDrums && !wantSoloVocals && drums <= 0.24) {
        matches.push({
          id: `mf-nodrum-${f}`,
          timeSec: t0,
          endSec: t1,
          title: 'Descanso percusivo / batería ausente',
          reason: `Caída marcada de transitorios y batería (${Math.round(drums * 100)}% actividad).`,
          source: 'estimated',
          score: Math.round((1 - drums) * 90),
        });
      } else if (wantSoloVocals && !wantNoDrums && vocals >= 0.72) {
        matches.push({
          id: `mf-voc-${f}`,
          timeSec: t0,
          endSec: t1,
          title: 'Presencia vocal dominante',
          reason: `Formantes vocales medios en ${Math.round(vocals * 100)}% de actividad relativa.`,
          source: 'estimated',
          score: Math.round(vocals * 95),
        });
      } else if (wantBass && bass >= 0.7) {
        matches.push({
          id: `mf-bass-${f}`,
          timeSec: t0,
          endSec: t1,
          title: 'Empuje de sub-graves y bajo',
          reason: `Banda sub/graves (20–210 Hz) al ${Math.round(bass * 100)}% en este tramo.`,
          source: 'measured',
          score: Math.round(bass * 92),
        });
      } else if (wantClimax && rms >= 0.78) {
        matches.push({
          id: `mf-climax-${f}`,
          timeSec: t0,
          endSec: t1,
          title: 'Pico energético / clímax',
          reason: `RMS normalizado en ${Math.round(rms * 100)}% del máximo global de la pista.`,
          source: 'measured',
          score: Math.round(rms * 95),
        });
      } else if (wantTransient && trans >= 0.75) {
        matches.push({
          id: `mf-trans-${f}`,
          timeSec: t0,
          endSec: t1,
          title: 'Alta densidad de transitorios',
          reason: `Ataques rítmicos medidos al ${Math.round(trans * 100)}% de densidad.`,
          source: 'measured',
          score: Math.round(trans * 90),
        });
      }
    }
  }

  // Merge adjacent consecutive frame matches cleanly so results are coherent regions
  const consolidated: MomentFinderMatch[] = [];
  for (const m of matches) {
    const prev = consolidated[consolidated.length - 1];
    if (prev && prev.title === m.title && m.timeSec - prev.endSec <= 2.5) {
      prev.endSec = m.endSec;
      prev.score = Math.max(prev.score, m.score);
    } else {
      consolidated.push({ ...m });
    }
  }

  // Also search structure labels & chord changes directly
  for (const seg of analysis.structure) {
    const hay = `${seg.label} ${seg.description}`.toLowerCase();
    if (hay.includes(q) || q.includes(seg.label.toLowerCase())) {
      consolidated.push({
        id: `mf-seg-${seg.id}`,
        timeSec: seg.startSec,
        endSec: seg.endSec,
        title: `Sección: ${seg.label}`,
        reason: seg.description,
        source: 'estimated',
        score: 88,
      });
    }
  }

  if (wantChordChange || q.length <= 4) {
    for (const ch of analysis.theory.chordsTimeline) {
      if (wantChordChange || ch.chord.toLowerCase() === q) {
        consolidated.push({
          id: `mf-chord-${ch.timeSec}`,
          timeSec: ch.timeSec,
          endSec: ch.endSec,
          title: `Acorde ${ch.chord} (${ch.romanNumeral})`,
          reason: ch.correctedByUser
            ? `Corregido manualmente (estimación original: ${ch.originalChord || ch.chord}).`
            : `Armonía estimada con bajo en ${ch.bassNote} (${ch.confidence}% confianza).`,
          source: ch.correctedByUser ? 'user_corrected' : 'estimated',
          score: ch.correctedByUser ? 96 : ch.confidence,
        });
      }
    }
  }

  return consolidated.sort((a, b) => b.score - a.score).slice(0, 8);
}

/**
 * Generates contextual explanation strictly scoped to `[startSec, endSec]` separating
 * MEDIDO (signal math), ESTIMADO (MIR inference), DOCUMENTADO (external DB), and INTERPRETADO.
 * Never fabricates credits, tracks, or audio events not present in `analysis`.
 */
export function analyzeFragmentIntelligence(
  analysis: UndertoneAnalysis,
  startSec: number,
  endSec: number,
  question = '',
): UndertoneFragmentIntelligence {
  const s0 = Math.max(0, Math.min(startSec, analysis.audio.durationSec));
  const s1 = Math.max(s0 + 0.5, Math.min(endSec, analysis.audio.durationSec));
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const windowChords = analysis.theory.chordsTimeline.filter((c) => c.endSec >= s0 && c.timeSec <= s1);
  const windowSegs = analysis.structure.filter((seg) => seg.endSec >= s0 && seg.startSec <= s1);
  const items: UndertoneFragmentIntelligenceItem[] = [];

  // 1. MEDIDO
  const mf = analysis.momentFeatures;
  let localRmsText = `Nivel global ${analysis.production.rmsDb} dBFS`;
  if (mf && mf.rmsCurve.length > 0) {
    const dur = Math.max(1, analysis.audio.durationSec);
    const f0 = Math.max(0, Math.floor((s0 / dur) * mf.rmsCurve.length));
    const f1 = Math.min(mf.rmsCurve.length, Math.max(f0 + 1, Math.ceil((s1 / dur) * mf.rmsCurve.length)));
    let rmsSum = 0;
    let drumSum = 0;
    let vocSum = 0;
    let bassSum = 0;
    for (let f = f0; f < f1; f++) {
      rmsSum += mf.rmsCurve[f] ?? 0;
      drumSum += mf.drumActivity[f] ?? 0;
      vocSum += mf.vocalActivity[f] ?? 0;
      bassSum += mf.bassActivity[f] ?? 0;
    }
    const cnt = Math.max(1, f1 - f0);
    localRmsText = `Energía relativa media ${Math.round((rmsSum / cnt) * 100)}%, presencia vocal ${Math.round((vocSum / cnt) * 100)}%, empuje sub/graves ${Math.round((bassSum / cnt) * 100)}% y percusión ${Math.round((drumSum / cnt) * 100)}%`;
  }

  items.push({
    label: 'Señal y Dinámica del Fragmento',
    category: 'MEDIDO',
    source: 'measured',
    detail: `${localRmsText}. Medición de pista: True Peak ${analysis.production.truePeakDbtp ?? analysis.production.peakDb} dBTP · LUFS ~${analysis.production.lufsIntegrated ?? analysis.production.rmsDb} · Correlación estéreo ${analysis.production.stereoCorrelation ?? 'N/D'} (${analysis.audio.sampleRateHz} Hz, ${analysis.audio.channels}ch).`,
  });

  // 2. ESTIMADO
  const effBpm = analysis.overrides?.bpm || analysis.rhythm.bpm;
  const effKey = analysis.overrides?.keyLabel || analysis.theory.keyLabel;
  const effMeter = analysis.overrides?.timeSignature || analysis.rhythm.timeSignature;
  const chordSeq = windowChords.map((c) => `${c.chord} (${c.romanNumeral})`).join(' → ') || 'Sin acordes en este rango';
  const segText = windowSegs.map((s) => `${s.label}: ${s.description}`).join(' | ') || 'Sin segmento clasificado';

  items.push({
    label: 'Armonía, Tempo y Estructura',
    category: 'ESTIMADO',
    source: analysis.overrides?.bpm || analysis.overrides?.keyLabel ? 'user_corrected' : 'estimated',
    detail: `Tempo ${effBpm} BPM · Compás ${effMeter} · Tonalidad ${effKey} (${analysis.theory.camelot}). Progresión en el tramo [${fmt(s0)}–${fmt(s1)}]: ${chordSeq}. Secciones: ${segText}.`,
  });

  // 3. DOCUMENTADO
  if (analysis.credits.found && (analysis.credits.producers.length > 0 || analysis.credits.composers.length > 0)) {
    const prods = analysis.credits.producers.map((p) => p.name).join(', ') || 'No especificado';
    const comps = analysis.credits.composers.map((p) => p.name).join(', ') || 'No especificado';
    items.push({
      label: `Créditos externos (${analysis.credits.source})`,
      category: 'DOCUMENTADO',
      source: 'documented',
      detail: `Productores: ${prods} · Compositores: ${comps}${analysis.credits.label ? ` · Sello: ${analysis.credits.label}` : ''}.`,
    });
  } else {
    items.push({
      label: 'Créditos discográficos',
      category: 'DOCUMENTADO',
      source: 'documented',
      detail: 'No existen créditos verificados en MusicBrainz para esta grabación en este momento. UNDERTONE no inventa colaboradores no documentados.',
    });
  }

  // 4. INTERPRETADO
  const qLower = question.trim().toLowerCase();
  let interp = `En el rango [${fmt(s0)}–${fmt(s1)}] predomina la relación ${chordSeq} dentro de ${effKey}. Para estudiar el arreglo, aisla Voz + Instrumental o reduce la velocidad al 80% en Loop Lab manteniendo el compás ${effMeter}.`;
  if (qLower.includes('práctic') || qLower.includes('tocar') || qLower.includes('practic')) {
    interp = `Sugerencia de práctica para [${fmt(s0)}–${fmt(s1)}]: activa un loop exacto en las barras de ${chordSeq}, reduce a 0.75x (${Math.round(effBpm * 0.75)} BPM) y usa 1 compás de conteo previo antes de entrar.`;
  } else if (qLower.includes('mezcla') || qLower.includes('dinám') || qLower.includes('estéreo') || qLower.includes('mix')) {
    interp = `Lectura de mezcla: el factor de cresta es ${analysis.production.crestFactorDb} dB con amplitud estéreo de ${analysis.production.stereoWidthPct}%. Utiliza el conmutador Mid/Side en Espectro y el bypass A/B en Studio para validar cuánto espacio ocupan los medios bajos frente a la voz.`;
  }

  items.push({
    label: question.trim() ? `Respuesta contextual: "${question.trim()}"` : 'Lectura musical sugerida',
    category: 'INTERPRETADO',
    source: 'estimated',
    detail: interp,
  });

  return {
    startSec: s0,
    endSec: s1,
    headline: `${analysis.title} · Tramo ${fmt(s0)} – ${fmt(s1)}`,
    items,
  };
}

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

/**
 * Generates a valid Standard MIDI File (SMF Type 0) containing tempo, time signature,
 * and chord block voicings from the analyzed/corrected progression.
 */
export function buildMidiBinary(analysis: UndertoneAnalysis): Uint8Array {
  const bpm = Math.max(30, Math.min(280, analysis.overrides?.bpm || analysis.rhythm.bpm || 92));
  const tpqn = 480;
  const mpqn = Math.round(60000000 / bpm);
  const [numStr, denStr] = (analysis.overrides?.timeSignature || analysis.rhythm.timeSignature || '4/4').split('/');
  const tsNum = Math.max(1, parseInt(numStr, 10) || 4);
  const tsDen = Math.max(1, parseInt(denStr, 10) || 4);
  const tsDenPow = Math.max(0, Math.round(Math.log2(tsDen)));

  const secToTicks = (sec: number) => Math.max(0, Math.round((sec * bpm * tpqn) / 60));

  interface MidiEvt {
    tick: number;
    data: number[];
  }
  const events: MidiEvt[] = [
    { tick: 0, data: [0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff] },
    { tick: 0, data: [0xff, 0x58, 0x04, tsNum, tsDenPow, 24, 8] },
  ];

  const pitchMap: Record<string, number> = {
    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
    'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
  };

  for (const ch of analysis.theory.chordsTimeline) {
    const clean = ch.chord.replace(/\/.*$/, '');
    const m = clean.match(/^([A-G][#b]?)(.*)$/);
    const rootName = m ? m[1] : 'A';
    const qual = m ? m[2] : '';
    const pc = pitchMap[rootName] ?? 9;
    const isMinor = qual.includes('m') && !qual.includes('maj');
    const isDim = qual.includes('dim');
    const intervals = isDim ? [0, 3, 6] : isMinor ? [0, 3, 7] : [0, 4, 7];
    if (qual.includes('7')) intervals.push(qual.includes('maj7') ? 11 : 10);

    const startTick = secToTicks(ch.timeSec);
    const endTick = Math.max(startTick + tpqn / 2, secToTicks(ch.endSec) - 20);
    const notes = [48 + pc, ...intervals.map((iv) => 60 + pc + iv)];
    for (const midiNote of notes) {
      events.push({ tick: startTick, data: [0x90, midiNote & 0x7f, 88] });
      events.push({ tick: endTick, data: [0x80, midiNote & 0x7f, 0] });
    }
  }

  events.sort((a, b) => a.tick - b.tick);
  const trackBytes: number[] = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    trackBytes.push(...encodeVlq(delta), ...ev.data);
  }
  trackBytes.push(0x00, 0xff, 0x2f, 0x00); // End of track

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // header length 6
    0x00, 0x00, // SMF format 0
    0x00, 0x01, // 1 track
    (tpqn >> 8) & 0xff, tpqn & 0xff,
  ];
  const tLen = trackBytes.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (tLen >> 24) & 0xff, (tLen >> 16) & 0xff, (tLen >> 8) & 0xff, tLen & 0xff,
  ];

  return new Uint8Array([...header, ...trackHeader, ...trackBytes]);
}

export function buildCsvExport(analysis: UndertoneAnalysis): string {
  const effBpm = analysis.overrides?.bpm || analysis.rhythm.bpm;
  const effKey = analysis.overrides?.keyLabel || analysis.theory.keyLabel;
  const rows: string[] = [
    'type,start_sec,end_sec,label,secondary,confidence,source',
    `meta,0,${analysis.audio.durationSec},"${analysis.title.replace(/"/g, '""')}","${effBpm} BPM | ${effKey}",${analysis.overallConfidence},${analysis.isDemo ? 'demo' : 'measured'}`,
  ];
  for (const ch of analysis.theory.chordsTimeline) {
    rows.push(
      `chord,${ch.timeSec},${ch.endSec},"${ch.chord}","${ch.romanNumeral} (orig:${ch.originalChord || ch.chord})",${ch.confidence},${ch.correctedByUser ? 'user_corrected' : 'estimated'}`,
    );
  }
  for (const seg of analysis.structure) {
    rows.push(`section,${seg.startSec},${seg.endSec},"${seg.label}","${seg.energyPct}% energy",${seg.harmonyDensityPct},estimated`);
  }
  for (const band of analysis.production.frequencyBands) {
    rows.push(`band,0,${analysis.audio.durationSec},"${band.label}","${band.rangeHz}",${band.energyPct},measured`);
  }
  return rows.join('\n');
}

export function buildJsonV2Export(analysis: UndertoneAnalysis): string {
  return JSON.stringify({ ...analysis, schemaVersion: 2 }, null, 2);
}
