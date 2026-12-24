import type { Metadata } from 'next';
import { FeaturePage } from '@/components/FeaturePage';

export const metadata: Metadata = {
  title: 'Letras inmersivas | Moodm',
  description: 'Vive cada canción con letras sincronizadas, limpias y en tiempo real.',
};

export default function LyricsPage() {
  return <FeaturePage section="letras" />;
}
