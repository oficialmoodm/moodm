import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { articles } from '@/lib/content';

export function generateStaticParams() {
  return articles.map((a) => ({ article: a.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ article: string }>;
}): Promise<Metadata> {
  const { article } = await params;
  const found = articles.find((a) => a.slug === article);
  if (!found) return { title: 'Soporte · Moodm v15.13.9 PULSE' };
  return {
    title: `${found.title} · Soporte Moodm`,
    description: found.summary,
  };
}

export default async function SupportArticlePage({
  params,
}: {
  params: Promise<{ article: string }>;
}) {
  const { article } = await params;
  const a = articles.find((item) => item.slug === article);
  if (!a) notFound();

  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#08090c',
        color: '#f4f0e8',
        padding: '42px 24px 72px',
        fontFamily: 'var(--font-sans, Inter, system-ui, sans-serif)',
      }}
    >
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        <nav style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 34, gap: 16 }}>
          <Link href="/soporte" style={{ color: 'rgba(244,240,232,0.75)', textDecoration: 'none', fontSize: 14 }}>
            ← Volver a Soporte
          </Link>
          <Link
            href="/descargar"
            style={{
              padding: '8px 16px',
              borderRadius: 999,
              background: '#f4f0e8',
              color: '#08090c',
              fontSize: 13,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Descargar v15.13.9
          </Link>
        </nav>

        <p style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#d6bfa2', marginBottom: 10 }}>
          {a.category} · MOODM v15.13.9 PULSE
        </p>
        <h1 style={{ fontSize: 'clamp(30px, 4.5vw, 48px)', lineHeight: 1.08, margin: '0 0 14px', fontWeight: 500 }}>
          {a.title}
        </h1>
        <p style={{ fontSize: 18, lineHeight: 1.55, color: 'rgba(244,240,232,0.78)', marginBottom: 28 }}>
          {a.summary}
        </p>

        <article style={{ display: 'flex', flexDirection: 'column', gap: 18, fontSize: 16, lineHeight: 1.72, color: 'rgba(244,240,232,0.88)' }}>
          {a.paragraphs.map((para, idx) => (
            <p key={idx} style={{ margin: 0 }}>
              {para}
            </p>
          ))}
        </article>

        <footer
          style={{
            marginTop: 52,
            paddingTop: 22,
            borderTop: '1px solid rgba(244,240,232,0.12)',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            fontSize: 13,
            color: 'rgba(244,240,232,0.58)',
          }}
        >
          <span>Tu música, con atmósfera y memoria · v15.13.9 PULSE</span>
          <Link href="/" style={{ color: '#f4f0e8', textDecoration: 'none' }}>
            moodm.
          </Link>
        </footer>
      </div>
    </main>
  );
}
