"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  Server,
  Shield,
} from "lucide-react";
import { fetchHealth, HealthResponse } from "@/lib/api";

const STAGES = [
  {
    number: "01",
    title: "Base del proyecto",
    description:
      "Next.js, NestJS, Docker Compose, PostgreSQL/Prisma y autenticación JWT con roles.",
    done: true,
  },
  {
    number: "02",
    title: "Sistema de pedidos",
    description:
      "Catálogo administrable, cálculo de precios en servidor y creación/consulta segura de pedidos.",
    done: false,
  },
  {
    number: "03",
    title: "Proveedor de simulación",
    description:
      "Motor Mock Fulfillment sobre Redis + BullMQ con entregas simuladas por lotes e idempotencia.",
    done: false,
  },
  {
    number: "04",
    title: "Checkout de pruebas",
    description:
      "Pasarela sandbox, webhooks firmados, transacciones atómicas y control de reembolsos.",
    done: false,
  },
  {
    number: "05",
    title: "Dashboard administrativo",
    description:
      "Métricas, pausa/reanudación del simulador, gestión de clientes y registros de auditoría.",
    done: false,
  },
  {
    number: "06",
    title: "Seguridad y despliegue",
    description:
      "Matriz de pruebas contra duplicados/manipulación de precios y preparación para producción.",
    done: false,
  },
];

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((res) => {
        if (active) {
          setHealth(res);
          setApiError(null);
        }
      })
      .catch(() => {
        if (active) {
          setHealth(null);
          setApiError(
            "API sin conexión en http://localhost:4000/api/v1 (inicia Docker y ejecuta `npm run start:dev` en api/).",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-indigo-300">
          <span className="rounded-full bg-indigo-500/20 px-3 py-1 ring-1 ring-indigo-500/40">
            Etapa 1 Activa
          </span>
          <span className="rounded-full bg-slate-800 px-3 py-1 text-slate-300">
            Modo Simulación Local · Sin conexión a Instagram
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-4xl">
          Arquitectura modular para gestión de pedidos y procesamiento desacoplado
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
          Base técnica lista sobre Next.js, NestJS, PostgreSQL (Prisma) y Redis +
          BullMQ. El motor de entrega opera como un proveedor simulado desacoplado
          para validar pagos, colas y administración de forma segura.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500"
          >
            Probar registro e inicio de sesión
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/services"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
          >
            Explorar secciones
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Backend NestJS
            </span>
            <Server className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="mt-2 text-lg font-semibold text-white">
            {health ? "En línea" : "Pendiente de arranque"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {health
              ? `Servicio ${health.service} · Etapa ${health.stage}`
              : apiError ?? "Verificando conexión..."}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              PostgreSQL
            </span>
            <Database className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-lg font-semibold text-white">
            {health?.database === "connected" ? "Conectado" : "Desconectado"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Esquema Prisma con users, services, orders, payment_events y
            fulfillment_jobs.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Seguridad Base
            </span>
            <Shield className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-lg font-semibold text-white">
            JWT + bcrypt + Zod
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Hashing seguro de contraseñas, guards de sesión y control de roles
            CUSTOMER / ADMIN.
          </p>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-indigo-400" />
          <h2 className="text-lg font-semibold text-white">
            Plan de construcción en 6 etapas
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {STAGES.map((stage) => (
            <div
              key={stage.number}
              className={`rounded-xl border p-5 ${
                stage.done
                  ? "border-emerald-500/40 bg-emerald-950/20"
                  : "border-slate-800 bg-slate-900/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-400">
                  ETAPA {stage.number}
                </span>
                {stage.done ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Lista
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-400">
                    <Clock className="h-3.5 w-3.5" />
                    Siguiente
                  </span>
                )}
              </div>
              <h3 className="mt-3 text-base font-semibold text-white">
                {stage.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                {stage.description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
