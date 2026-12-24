import { AutoStickerVideo } from './AutoStickerVideo';
const TITLES: Record<string, string> = {
  experiencia: 'Reproducción', widget: 'Widget flotante', letras: 'Letras sincronizadas',
  biblioteca: 'Biblioteca', estadisticas: 'Estadísticas', playlists: 'Playlists', replay: 'Replay', social: 'Social',
  'moodm-dj': 'Moodm DJ', 'replay-intelligence': 'Crónica Replay',
  'lyrics-intelligence': 'Pronunciación', 'descubrimiento-inteligente': 'Descubrimiento',
  'biblioteca-inteligente': 'Organización de biblioteca',
};
export default function FeatureSticker({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const key = TITLES[slug] ? slug : 'experiencia';
  return <AutoStickerVideo src={`/media/features-v3/${key}.mp4`} poster={`/media/features-v3/${key}.jpg`}
    title={TITLES[key]} compact={compact}
    badgeText={key.includes('intelig') || key.includes('intellig') || key === 'moodm-dj' ? 'Concepto · vista previa con datos de ejemplo' : 'Demostración · datos de ejemplo'} />;
}
