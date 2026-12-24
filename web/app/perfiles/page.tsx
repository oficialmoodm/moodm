import type { Metadata } from 'next';
import { FeaturePage } from '@/components/FeaturePage';

export const metadata: Metadata = {
  title: 'Social & Perfiles · Moodm v15.13.9 PULSE',
  description: 'Comparte, sigue y descubre tu historia musical en Moodm.',
};

export default function ProfilesPage() {
  return <FeaturePage section="social" />;
}
