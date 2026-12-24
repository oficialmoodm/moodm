import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionRedirect } from '@/components/SectionRedirect';

export function generateStaticParams() {
  return [{ version: '0-1-0' }, { version: '12-0' }, { version: '15-4-0' }];
}

export const dynamicParams = false;
export const metadata: Metadata = { title: 'Moodm v15.13.9 PULSE — Novedades' };

export default async function Release({
  params,
}: {
  params: Promise<{ version: string }>;
}) {
  const { version } = await params;
  if (version !== '0-1-0' && version !== '12-0' && version !== '15-4-0') notFound();
  return <SectionRedirect section="novedades" />;
}
