/** Ícone girando, para indicar que algo está em andamento. */
export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Faixa azul com o ícone girando e a mensagem. */
export function Carregando({ texto }: { texto: string }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded border border-blue-300 bg-blue-50 p-3 text-sm font-medium text-blue-800 print:hidden">
      <Spinner />
      {texto}
    </div>
  );
}

/** Tela inteira bloqueada enquanto um lançamento no Tiny acontece (evita cliques duplicados). */
export function Bloqueio({ texto }: { texto: string }) {
  return (
    <div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden">
      <div className="flex max-w-sm flex-col items-center gap-4 rounded-lg bg-white p-6 text-center shadow-xl">
        <Spinner className="h-12 w-12 text-blue-600" />
        <p className="font-medium text-slate-800">{texto}</p>
        <p className="text-xs text-slate-500">Não feche esta página até terminar.</p>
      </div>
    </div>
  );
}
