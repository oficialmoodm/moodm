import type { Metadata } from 'next';
import { FeaturePage } from '@/components/FeaturePage';

export const metadata: Metadata = {
  title: 'Experiencia & Widget | Moodm',
  description: 'Escucha sin límites con el reproductor y widget de Moodm para Windows.',
};

export default function WidgetPage() {
  return <FeaturePage section="widget" />;
}
