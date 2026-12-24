"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Menu, X, Disc, BarChart2, Library, BookOpen } from "lucide-react";
import "./Header.css";

export function Header() {
  const pathname = usePathname();
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isProductActive =
    pathname === "/funciones" ||
    pathname === "/estadisticas" ||
    pathname === "/biblioteca" ||
    pathname === "/historias";

  return (
    <header className="site-header">
      <div className="header-container">
        {/* Brand */}
        <Link href="/" className="header-logo">
          moodm<span className="logo-dot">.</span>
        </Link>

        {/* Desktop Navigation */}
        <nav className="header-nav">
          <Link
            href="/"
            className={`nav-link ${pathname === "/" ? "active" : ""}`}
          >
            Inicio
          </Link>

          {/* Producto Dropdown */}
          <div
            className="nav-dropdown-trigger"
            onMouseEnter={() => setProductMenuOpen(true)}
            onMouseLeave={() => setProductMenuOpen(false)}
          >
            <button
              type="button"
              className={`nav-link dropdown-btn ${isProductActive ? "active" : ""}`}
            >
              <span>Producto</span>
              <ChevronDown size={13} className={`chevron-icon ${productMenuOpen ? "open" : ""}`} />
            </button>

            {productMenuOpen && (
              <div className="nav-dropdown-menu">
                <div className="dropdown-grid">
                  <Link
                    href="/funciones"
                    className="dropdown-item"
                    onClick={() => setProductMenuOpen(false)}
                  >
                    <div className="dropdown-item-icon">
                      <Disc size={15} />
                    </div>
                    <div className="dropdown-item-text">
                      <span className="dropdown-item-title">Funciones</span>
                      <span className="dropdown-item-desc">Todo lo que puede hacer Moodm</span>
                    </div>
                  </Link>

                  <Link
                    href="/estadisticas"
                    className="dropdown-item"
                    onClick={() => setProductMenuOpen(false)}
                  >
                    <div className="dropdown-item-icon">
                      <BarChart2 size={15} />
                    </div>
                    <div className="dropdown-item-text">
                      <span className="dropdown-item-title">Estadísticas</span>
                      <span className="dropdown-item-desc">Comprende tus hábitos sin cifras vacías</span>
                    </div>
                  </Link>

                  <Link
                    href="/biblioteca"
                    className="dropdown-item"
                    onClick={() => setProductMenuOpen(false)}
                  >
                    <div className="dropdown-item-icon">
                      <Library size={15} />
                    </div>
                    <div className="dropdown-item-text">
                      <span className="dropdown-item-title">Biblioteca</span>
                      <span className="dropdown-item-desc">Tu música organizada con contexto</span>
                    </div>
                  </Link>

                  <Link
                    href="/historias"
                    className="dropdown-item"
                    onClick={() => setProductMenuOpen(false)}
                  >
                    <div className="dropdown-item-icon">
                      <BookOpen size={15} />
                    </div>
                    <div className="dropdown-item-text">
                      <span className="dropdown-item-title">Historias</span>
                      <span className="dropdown-item-desc">Lo que existe detrás de cada canción</span>
                    </div>
                  </Link>
                </div>
              </div>
            )}
          </div>

          <Link
            href="/como-funciona"
            className={`nav-link ${pathname === "/como-funciona" ? "active" : ""}`}
          >
            Cómo funciona
          </Link>

          <Link
            href="/privacidad"
            className={`nav-link ${pathname === "/privacidad" ? "active" : ""}`}
          >
            Privacidad
          </Link>

          <Link
            href="/descargar"
            className={`nav-link ${pathname === "/descargar" ? "active" : ""}`}
          >
            Descargar
          </Link>

          <Link
            href="/soporte"
            className={`nav-link ${pathname.startsWith("/soporte") ? "active" : ""}`}
          >
            Soporte
          </Link>
        </nav>

        {/* CTA Right Button */}
        <div className="header-actions">
          <Link href="/descargar" className="header-cta-btn">
            Descargar para Windows
          </Link>

          <button
            type="button"
            className="mobile-toggle-btn"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Abrir menú"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="mobile-menu-drawer">
          <Link href="/" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Inicio
          </Link>
          <Link href="/funciones" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Funciones
          </Link>
          <Link href="/estadisticas" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Estadísticas
          </Link>
          <Link href="/biblioteca" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Biblioteca
          </Link>
          <Link href="/historias" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Historias
          </Link>
          <Link href="/como-funciona" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Cómo funciona
          </Link>
          <Link href="/privacidad" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Privacidad
          </Link>
          <Link href="/descargar" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Descargar
          </Link>
          <Link href="/soporte" className="mobile-nav-link" onClick={() => setMobileMenuOpen(false)}>
            Soporte
          </Link>
        </div>
      )}
    </header>
  );
}
