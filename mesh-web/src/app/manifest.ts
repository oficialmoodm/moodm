import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'MESH by Moodm',
    short_name: 'MESH',
    description: 'Identidad y seguridad para tu cuenta Moodm.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f2efe9',
    theme_color: '#f2efe9',
    categories: ['security', 'productivity'],
    icons: [
      { src: '/mesh-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/mesh-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/mesh-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
