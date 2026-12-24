"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Layers, LogOut, ShieldCheck, UserCircle2 } from "lucide-react";
import {
  AuthUser,
  clearStoredToken,
  fetchCurrentUser,
  getStoredToken,
} from "@/lib/api";

const NAV_LINKS = [
  { href: "/", label: "Inicio" },
  { href: "/services", label: "Servicios" },
  { href: "/orders", label: "Pedidos" },
  { href: "/checkout", label: "Checkout" },
  { href: "/admin", label: "Admin" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let active = true;

    async function loadSession() {
      const token = getStoredToken();
      if (!token) {
        if (active) setUser(null);
        return;
      }
      try {
        const res = await fetchCurrentUser();
        if (active) setUser(res.user);
      } catch {
        clearStoredToken();
        if (active) setUser(null);
      }
    }

    loadSession();
    window.addEventListener("social-panel-auth-change", loadSession);
    return () => {
      active = false;
      window.removeEventListener("social-panel-auth-change", loadSession);
    };
  }, []);

  function handleLogout() {
    clearStoredToken();
    setUser(null);
    router.push("/login");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <Layers className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">
              Social Panel
            </p>
            <p className="text-[11px] text-slate-400">
              Entorno Simulado · Etapa 1
            </p>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => {
            const isActive =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs sm:flex">
                {user.role === "ADMIN" ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                ) : (
                  <UserCircle2 className="h-4 w-4 text-indigo-400" />
                )}
                <span className="text-slate-200">{user.email}</span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Salir
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              Iniciar sesión
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
