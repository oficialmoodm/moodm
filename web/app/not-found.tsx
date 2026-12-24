import type { Metadata } from 'next';
import { SectionRedirect } from '@/components/SectionRedirect';

export const metadata: Metadata = {
  title: 'Redirigiendo | Moodm NOVA 12.0',
};

export default function NotFound() {
  return <SectionRedirect section="inicio" />;
}
