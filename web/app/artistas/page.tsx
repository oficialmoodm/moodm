import type { Metadata } from 'next';
import { ArtistCatalogDirectory } from '@/components/ArtistCatalogDirectory';

export const metadata: Metadata = {
  title: 'Buscador y Catálogo de Artistas · Moodm v15.13.9 PULSE',
  description:
    'Busca cualquier artista y explora su perfil personalizado con canciones populares, discografía, letras y estadísticas.',
};

export default function ArtistasIndexPage() {
  return <ArtistCatalogDirectory />;
}
