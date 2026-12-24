"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Monitor, ShieldCheck, ShieldAlert, HardDrive, Cpu, Sliders, Download, Copy, Terminal } from "lucide-react";
import "./cinematic-download.css";

const VERSION = "15.13.9";
const INSTALLER_FILE = `Moodm-v${VERSION}-Windows.exe`;
const INSTALLER_URL = `/downloads/${INSTALLER_FILE}`;
const INSTALLER_SHA256 = "04EE9302FC595C0EC30D4DF6AD49BB678B25C0E585BEFF714B0087D12998B1A9";

const LINUX_DEB_FILE = `moodm_${VERSION}_amd64.deb`;
const LINUX_DEB_URL = `/downloads/${LINUX_DEB_FILE}`;
const LINUX_DEB_SHA256 = "FD2A012C90F6959F307D9422EEB4E802BBCDE3774C7331CD91F4D7B1A49B2068";

const LINUX_TAR_FILE = `Moodm-v${VERSION}-Linux-x64.tar.gz`;
const LINUX_TAR_URL = `/downloads/${LINUX_TAR_FILE}`;
const LINUX_TAR_SHA256 = "DE30A55A311C6D335755D727795ACDC127E32512A56A3AD4B8166D863849A516";

export function CinematicDownload() {
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  async function downloadInstaller() {
    try {
      setDownloadProgress(35);
      const link = document.createElement("a");
      link.href = INSTALLER_URL;
      link.download = INSTALLER_FILE;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => setDownloadProgress(100), 350);
    } catch {
      setDownloadProgress(null);
      window.alert("No se pudo iniciar la descarga. Comprueba tu conexión e inténtalo de nuevo.");
    }
  }

  async function copySha256() {
    try {
      await navigator.clipboard.writeText(INSTALLER_SHA256);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 2600);
    } catch {
      setCopiedHash(false);
    }
  }

  return (
    <section className="cinematic-download" aria-label="Descarga Moodm">
      <header className="cinematic-heading">
        <div>
          <span className="eyebrow" style={{ color: "#a8acb5", letterSpacing: "0.14em" }}>
            PAQUETE OFICIAL · WINDOWS 10/11 &amp; LINUX · 64 BITS
          </span>
          <h2 style={{ color: "#ffffff", fontWeight: 700 }}>Todo empieza con tu música.</h2>
        </div>
        <span className="cinematic-version" style={{ color: "#d0d4dc" }}>v{VERSION} · PULSE</span>
      </header>

      <div className="cinematic-layout">
        <div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "18px",
            }}
          >
            <div
              style={{
                padding: "26px",
                borderRadius: "20px",
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <div style={{ color: "#ffffff", marginBottom: "12px" }}>
                <Sliders size={22} strokeWidth={1.5} />
              </div>
              <strong style={{ color: "#ffffff", fontSize: "16px", display: "block", marginBottom: "6px" }}>
                Actualizaciones Firmadas Ed25519
              </strong>
              <p style={{ margin: 0, fontSize: "13px", color: "#a8acb5", lineHeight: 1.6 }}>
                Descarga por bloques verificados criptográficamente con Ed25519 y SHA-256 antes de aplicar cada versión.
              </p>
            </div>

            <div
              style={{
                padding: "26px",
                borderRadius: "20px",
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <div style={{ color: "#ffffff", marginBottom: "12px" }}>
                <ShieldCheck size={22} strokeWidth={1.5} />
              </div>
              <strong style={{ color: "#ffffff", fontSize: "16px", display: "block", marginBottom: "6px" }}>
                Bóveda SQLite Local
              </strong>
              <p style={{ margin: 0, fontSize: "13px", color: "#a8acb5", lineHeight: 1.6 }}>
                Cada reproducción observada, favorito y nota del diario Pulse se guarda localmente en tu equipo bajo tu control.
              </p>
            </div>

            <div
              style={{
                padding: "26px",
                borderRadius: "20px",
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <div style={{ color: "#ffffff", marginBottom: "12px" }}>
                <Cpu size={22} strokeWidth={1.5} />
              </div>
              <strong style={{ color: "#ffffff", fontSize: "16px", display: "block", marginBottom: "6px" }}>
                Moodm Pulse & Intelligence
              </strong>
              <p style={{ margin: 0, fontSize: "13px", color: "#a8acb5", lineHeight: 1.6 }}>
                Paisaje emocional interactivo, mezclas Mood Shift, Moodm DJ y letras a 60 FPS (+80 ms) con soporte opcional para Ollama.
              </p>
            </div>

            <div
              style={{
                padding: "26px",
                borderRadius: "20px",
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <div style={{ color: "#ffffff", marginBottom: "12px" }}>
                <HardDrive size={22} strokeWidth={1.5} />
              </div>
              <strong style={{ color: "#ffffff", fontSize: "16px", display: "block", marginBottom: "6px" }}>
                Preservación de Datos
              </strong>
              <p style={{ margin: 0, fontSize: "13px", color: "#a8acb5", lineHeight: 1.6 }}>
                Tus listas, estadísticas, sesiones históricas y base de datos local nunca se sobrescriben al actualizar la aplicación.
              </p>
            </div>
          </div>
        </div>

        <aside className="cinematic-copy">
          <span className="eyebrow" style={{ color: "#a8acb5", letterSpacing: "0.14em" }}>
            INSTALADOR VERIFICADO · WINDOWS x64
          </span>
          <h2 style={{ color: "#ffffff" }}>
            La música pone
            <br />
            el ambiente.
          </h2>
          <p style={{ color: "#b2b6bf" }}>
            Luz suave, paleta reactiva a la portada, letras sincronizadas y memoria musical privada.
          </p>

          <ul style={{ color: "#d0d4dc" }}>
            <li>
              <Check size={16} /> Integridad verificable por SHA-256 y firma Ed25519
            </li>
            <li>
              <Check size={16} /> Widget flotante compacto, cola en vivo y control 0.75×–1.5×
            </li>
            <li>
              <Check size={16} /> Privacidad primero: almacenamiento local SQLite y exportación CSV
            </li>
          </ul>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
            <a
              href={INSTALLER_URL}
              download={INSTALLER_FILE}
              className="installer-primary"
              onClick={(e) => {
                e.preventDefault();
                void downloadInstaller();
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                textDecoration: "none",
                background: "#ffffff",
                color: "#0a0b0d",
                fontWeight: 700,
                borderRadius: "14px",
                padding: "16px 26px",
                boxShadow: "0 14px 40px rgba(255, 255, 255, 0.12)",
              }}
            >
              <Download size={18} />{" "}
              {downloadProgress === null
                ? "Descargar instalador (.exe)"
                : downloadProgress < 100
                ? `Iniciando descarga (${downloadProgress}%)…`
                : "Descarga iniciada · Volver a descargar"}{" "}
              <ArrowRight size={18} />
            </a>

            <button
              type="button"
              onClick={copySha256}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "14px 18px",
                borderRadius: "14px",
                border: "1px solid rgba(255, 255, 255, 0.2)",
                background: "rgba(255, 255, 255, 0.05)",
                color: "#f3f2ef",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              <Copy size={15} />
              {copiedHash ? "SHA-256 copiado" : "Copiar SHA-256"}
            </button>
          </div>

          {downloadProgress === 100 && (
            <p
              role="status"
              style={{
                marginTop: "12px",
                padding: "10px 14px",
                borderRadius: "10px",
                background: "rgba(74, 222, 128, 0.1)",
                border: "1px solid rgba(74, 222, 128, 0.3)",
                color: "#bbf7d0",
                fontSize: "12.5px",
              }}
            >
              ✓ Descargando <strong>{INSTALLER_FILE}</strong> (1.77 MB instalador ligero · ~224 MB paquete completo v{VERSION}). Revisa tu carpeta de Descargas.
            </p>
          )}

          <p style={{ marginTop: "14px", fontSize: "13px", color: "#a8acb5" }}>
            Paquete oficial para Windows 10 (2004+) y Windows 11 (x64) · {INSTALLER_FILE} ·{" "}
            <Link href="/requisitos" style={{ textDecoration: "underline", color: "#f3f2ef" }}>
              Ver requisitos
            </Link>
          </p>

          <div
            className="download-availability"
            style={{
              marginTop: "24px",
              background: "rgba(255, 255, 255, 0.03)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              borderRadius: "16px",
            }}
          >
            <Monitor size={20} style={{ color: "#ffffff" }} />
            <div>
              <strong style={{ color: "#ffffff" }}>Moodm v{VERSION} · PULSE (Windows x64)</strong>
              <p style={{ color: "#b2b6bf" }}>
                <strong>{INSTALLER_FILE}</strong> (1.77 MB) es un instalador ligero (<em>bootstrapper</em>) que descarga dinámicamente el manifiesto firmado con Ed25519 de la última versión (<strong>v{VERSION}</strong>) y verifica su integridad SHA-256 antes de instalar. Si ya tienes Moodm instalado, puedes actualizar desde Ajustes → Acerca de → Buscar actualización.
              </p>
              <p
                style={{
                  color: "#d0d4dc",
                  fontSize: "12px",
                  fontFamily: "monospace",
                  wordBreak: "break-all",
                  marginTop: "8px",
                }}
              >
                SHA-256 (.exe): {INSTALLER_SHA256}
              </p>
              <p style={{ color: "#a8acb5", fontSize: "12px", marginTop: "6px" }}>
                Verifica en PowerShell con: <code>Get-FileHash .\{INSTALLER_FILE} -Algorithm SHA256</code>.
              </p>
            </div>
          </div>

          <div
            role="note"
            aria-label="Aviso de Windows SmartScreen"
            style={{
              marginTop: "14px",
              padding: "16px 18px",
              background: "rgba(250, 204, 21, 0.06)",
              border: "1px solid rgba(250, 204, 21, 0.24)",
              borderRadius: "16px",
              display: "flex",
              alignItems: "flex-start",
              gap: "12px",
            }}
          >
            <ShieldAlert size={20} style={{ color: "#fde047", flexShrink: 0, marginTop: "2px" }} />
            <div>
              <strong style={{ color: "#fef9c3", fontSize: "13.5px", display: "block", marginBottom: "4px" }}>
                Aviso de Windows SmartScreen (Beta pública)
              </strong>
              <p style={{ margin: 0, fontSize: "12.5px", color: "#e5e7eb", lineHeight: 1.55 }}>
                Al ser una beta abierta sin certificado comercial Authenticode todavía, Windows puede mostrar el aviso{" "}
                <em>«Windows protegió su PC»</em>. Comprueba primero el hash SHA-256 de arriba, pulsa{" "}
                <strong>Más información</strong> y luego <strong>Ejecutar de todas formas</strong> para completar la instalación.
              </p>
            </div>
          </div>

          <div
            style={{
              marginTop: "22px",
              padding: "20px",
              borderRadius: "18px",
              background: "rgba(255, 255, 255, 0.035)",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Terminal size={20} style={{ color: "#ffffff" }} />
              <div>
                <strong style={{ color: "#ffffff", fontSize: "15px", display: "block" }}>
                  Moodm v{VERSION} para Linux (x64 · MPRIS2 nativo)
                </strong>
                <span style={{ color: "#a8acb5", fontSize: "12.5px" }}>
                  Compatible con Ubuntu, Debian, Mint, Pop!_OS, Fedora, Arch y SteamOS. Detección automática de Spotify, YouTube y reproductores vía D-Bus/MPRIS2.
                </span>
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              <a
                href={LINUX_DEB_URL}
                download={LINUX_DEB_FILE}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  textDecoration: "none",
                  background: "#ffffff",
                  color: "#0a0b0d",
                  fontWeight: 700,
                  fontSize: "13px",
                  borderRadius: "12px",
                  padding: "12px 18px",
                }}
              >
                <Download size={15} /> Descargar .deb (Ubuntu / Debian · 151.8 MB)
              </a>

              <a
                href={LINUX_TAR_URL}
                download={LINUX_TAR_FILE}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  textDecoration: "none",
                  background: "rgba(255, 255, 255, 0.08)",
                  border: "1px solid rgba(255, 255, 255, 0.18)",
                  color: "#f3f2ef",
                  fontWeight: 600,
                  fontSize: "13px",
                  borderRadius: "12px",
                  padding: "12px 18px",
                }}
              >
                <Download size={15} /> Descargar .tar.gz (Universal · 151.8 MB)
              </a>
            </div>

            <div style={{ fontSize: "11.5px", color: "#b2b6bf", fontFamily: "monospace", wordBreak: "break-all", lineHeight: 1.6 }}>
              <div>Ubuntu/Debian: <code>sudo apt install ./{LINUX_DEB_FILE}</code></div>
              <div>SHA-256 (.deb): {LINUX_DEB_SHA256}</div>
              <div style={{ marginTop: "4px" }}>Universal: <code>tar -xzf {LINUX_TAR_FILE} &amp;&amp; cd Moodm-v{VERSION}-Linux-x64 &amp;&amp; ./install.sh</code></div>
              <div>SHA-256 (.tar.gz): {LINUX_TAR_SHA256}</div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
