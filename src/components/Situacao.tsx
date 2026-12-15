import { COR_SITUACAO, type Situacao } from "@/lib/tipos";

export function EtiquetaSituacao({ situacao }: { situacao: Situacao }) {
  return (
    <span className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${COR_SITUACAO[situacao]}`}>{situacao}</span>
  );
}

export function BarraProgresso({ percentual }: { percentual: number }) {
  const p = Math.max(0, Math.min(100, Number(percentual)));
  const cor = p >= 100 ? "bg-green-500" : p >= 50 ? "bg-blue-500" : "bg-amber-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded bg-slate-200">
        <div className={`h-full ${cor}`} style={{ width: `${p}%` }} />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-slate-600">{p}%</span>
    </div>
  );
}
