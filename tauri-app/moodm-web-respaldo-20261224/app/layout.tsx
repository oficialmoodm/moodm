import type { Metadata } from "next";
import { Header } from "../components/Header/Header";
import { Footer } from "../components/Footer/Footer";
import "./globals.css";

export const metadata: Metadata = {
  title: "moodm. — Más que música, una historia tuya",
  description:
    "Moodm analiza, organiza y da sentido a tu vida musical. Descubre qué escuchas, cuándo, dónde y cómo tu música refleja quién eres.",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>
        <div className="page-wrapper">
          <Header />
          <main className="main-content page-fade">{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
