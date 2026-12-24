"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Lock, Mail, User } from "lucide-react";
import {
  ApiError,
  loginAccount,
  registerAccount,
  setStoredToken,
} from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const response =
        mode === "register"
          ? await registerAccount({
              email,
              password,
              name: name.trim() ? name.trim() : undefined,
            })
          : await loginAccount({ email, password });

      setStoredToken(response.accessToken);
      setSuccess(
        mode === "register"
          ? "Cuenta creada e inicio de sesión exitoso."
          : "Sesión iniciada correctamente.",
      );
      router.push(response.user.role === "ADMIN" ? "/admin" : "/orders");
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.fieldErrors
          ? Object.values(err.fieldErrors).flat().join(" · ")
          : "";
        setError(details ? `${err.message}: ${details}` : err.message);
      } else {
        setError(
          "No se pudo conectar con la API. Verifica que NestJS esté corriendo en el puerto 4000.",
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl sm:p-8">
        <div className="grid grid-cols-2 rounded-lg bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-md py-2 text-sm font-medium transition ${
              mode === "login"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`rounded-md py-2 text-sm font-medium transition ${
              mode === "register"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Crear cuenta
          </button>
        </div>

        <h1 className="mt-6 text-xl font-bold text-white">
          {mode === "login"
            ? "Accede a tu panel"
            : "Registra una cuenta de cliente"}
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          {mode === "login"
            ? "Usa tus credenciales o las cuentas demo generadas por el seed."
            : "La contraseña se almacena cifrada con bcrypt y se firma una sesión JWT."}
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === "register" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Nombre (opcional)
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tu nombre"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="demo@socialpanel.local"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="password"
                required
                minLength={mode === "register" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === "register" ? "Mínimo 8 caracteres" : "••••••••"
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {loading
              ? "Procesando..."
              : mode === "login"
                ? "Entrar al panel"
                : "Registrar cuenta"}
          </button>
        </form>

        <div className="mt-6 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-[11px] text-slate-400">
          <p className="font-semibold text-slate-300">
            Credenciales demo (tras ejecutar seed):
          </p>
          <p className="mt-1">Admin: admin@socialpanel.local / Admin1234!</p>
          <p>Cliente: demo@socialpanel.local / Cliente1234!</p>
        </div>
      </div>
    </div>
  );
}
