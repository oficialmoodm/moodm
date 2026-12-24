'use client';

import { useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { SECTION_TARGETS } from '@/lib/sections';

export { SECTION_TARGETS };

const QUICK_SECTIONS = [
  { href: '/#inicio', label: 'Inicio' },
  { href: '/experiencia', label: 'Experiencia' },
  { href: '/#letras', label: 'Letras' },
  { href: '/replay', label: 'Replay ’26' },
  { href: '/biblioteca', label: 'Biblioteca' },
  { href: '/artistas', label: 'Artistas' },
  { href: '/funciones', label: 'Funciones' },
  { href: '/descargar', label: 'Descargar' },
];

export function SectionRedirect({ section }: { section: string }) {
  const key = section.toLowerCase();
  const target = SECTION_TARGETS[key] || {
    hash: '/#inicio',
    label: 'Moodm v15.13.9 · PULSE',
    subtitle: 'Redirigiendo a la experiencia principal de Moodm.',
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      window.location.replace(target.hash);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [target.hash]);

  return (
    <div className="mm-site mm-redirect-screen">
      <div className="mm-redirect-card">
        <span className="mm-eyebrow">REDIRECCIÓN · MOODM v15.13.9 PULSE</span>
        <div className="mm-redirect-logo">moodm.</div>
        <h1>{target.label}</h1>
        <p>{target.subtitle}</p>
        <div className="mm-redirect-bar" aria-hidden="true">
          <i />
        </div>
        <div className="mm-redirect-actions">
          <a href={target.hash} className="mm-button mm-light">
            Ir a {target.label}
            <ArrowRight size={16} />
          </a>
          <a href="/descargar" className="mm-button mm-outline">
            Descargar para Windows
          </a>
        </div>
        <nav className="mm-redirect-links" aria-label="Todas las secciones">
          {QUICK_SECTIONS.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
