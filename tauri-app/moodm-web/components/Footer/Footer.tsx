import Link from "next/link";
import "./Footer.css";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-container">
        {/* Top Grid */}
        <div className="footer-top-grid">
          <div className="footer-brand-col">
            <Link href="/" className="footer-brand">
              moodm<span className="logo-dot">.</span>
            </Link>
            <p className="footer-tagline">
              La música no solo se escucha, también cuenta tu historia.
            </p>
          </div>

          <div className="footer-nav-col">
            <span className="footer-col-title">Producto</span>
            <Link href="/funciones" className="footer-link">Funciones</Link>
            <Link href="/como-funciona" className="footer-link">Cómo funciona</Link>
            <Link href="/estadisticas" className="footer-link">Estadísticas</Link>
            <Link href="/biblioteca" className="footer-link">Biblioteca</Link>
            <Link href="/historias" className="footer-link">Historias</Link>
          </div>

          <div className="footer-nav-col">
            <span className="footer-col-title">Aplicación</span>
            <Link href="/descargar" className="footer-link">Descargar</Link>
            <Link href="/requisitos" className="footer-link">Requisitos</Link>
            <Link href="/novedades" className="footer-link">Novedades</Link>
          </div>

          <div className="footer-nav-col">
            <span className="footer-col-title">Ayuda & Soporte</span>
            <Link href="/soporte" className="footer-link">Centro de ayuda</Link>
            <Link href="/soporte#deteccion" className="footer-link">Detección GSMTC</Link>
            <Link href="/soporte#privacidad" className="footer-link">Eliminar mis datos</Link>
          </div>

          <div className="footer-nav-col">
            <span className="footer-col-title">Legal</span>
            <Link href="/privacidad" className="footer-link">Privacidad</Link>
            <Link href="/terminos" className="footer-link">Términos de uso</Link>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="footer-bottom-bar">
          <div className="footer-copy">
            © 2026 moodm. Diseñado para Windows.
          </div>

          <div className="footer-links-inline">
            <Link href="/privacidad" className="footer-inline-link">Privacidad</Link>
            <Link href="/terminos" className="footer-inline-link">Términos</Link>
            <Link href="/soporte" className="footer-inline-link">Soporte</Link>
          </div>

          <div className="footer-social-icons">
            <a href="https://x.com" target="_blank" rel="noreferrer" className="social-icon-btn" aria-label="X (Twitter)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
              </svg>
            </a>
            <a href="https://instagram.com" target="_blank" rel="noreferrer" className="social-icon-btn" aria-label="Instagram">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect width="20" height="20" x="2" y="2" rx="5" ry="5"/>
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
                <line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>
              </svg>
            </a>
            <a href="https://youtube.com" target="_blank" rel="noreferrer" className="social-icon-btn" aria-label="YouTube">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
              </svg>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
