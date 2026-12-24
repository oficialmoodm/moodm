import Link from "next/link";

interface StagePlaceholderProps {
  stageNumber: number;
  title: string;
  description: string;
  plannedItems: string[];
}

export function StagePlaceholder({
  stageNumber,
  title,
  description,
  plannedItems,
}: StagePlaceholderProps) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
      <span className="inline-block rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/40">
        Programado para la Etapa {stageNumber}
      </span>
      <h1 className="mt-4 text-2xl font-bold text-white">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-300">{description}</p>

      <ul className="mt-6 space-y-2 text-sm text-slate-300">
        {plannedItems.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex gap-3">
        <Link
          href="/"
          className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
        >
          Volver al inicio
        </Link>
        <Link
          href="/login"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
        >
          Probar autenticación
        </Link>
      </div>
    </div>
  );
}
