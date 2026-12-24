import type { Metadata } from "next";
import { Instrument_Serif, Inter, JetBrains_Mono } from "next/font/google";
import { Header, Footer } from "@/components/Shell";
import "./globals.css";
import "./editorial.css";
import "./campaign.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-web-inter",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-web-serif",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-web-mono",
});

export const metadata: Metadata = {
  title: { default: "moodm. v15.13.9 — Tu música, con atmósfera y memoria", template: "%s · moodm." },
  description:
    "Moodm v15.13.9 para Windows 10/11: motor SMTC por eventos de ultra bajo consumo, base SQLite indexada, Replay Wrapped 3D y letras sincronizadas a 60 FPS (+80 ms).",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="es"
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <a className="skip-link" href="#contenido">Saltar al contenido</a>
        <Header />
        <main id="contenido">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
