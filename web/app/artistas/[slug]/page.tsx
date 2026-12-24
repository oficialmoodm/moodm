import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ARTISTS_CATALOG, ARTISTS_LIST } from '@/lib/artists';
import { ArtistProfileView } from '@/components/ArtistProfileView';

export function generateStaticParams() {
  return ARTISTS_LIST.map((artist) => ({ slug: artist.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const artist = ARTISTS_CATALOG[slug];
  if (!artist) return { title: 'Artista · Moodm v15.13.9 PULSE' };
  return {
    title: `${artist.displayName} · Perfil de Artista · Moodm v15.13.9 PULSE`,
    description: artist.bio,
  };
}

export default async function ArtistSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const artist = ARTISTS_CATALOG[slug];
  if (!artist) notFound();
  return <ArtistProfileView artist={artist} />;
}
