"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type Ordem = "asc" | "desc";

export type ValorColuna = { chave: string; rotulo: string };

type Props = {
  titulo: string;
  /** Valores distintos disponíveis, já na ordem em que devem aparecer. */
  valores: ValorColuna[];
  /** Chaves ocultas pelo filtro (como na planilha: o que não está marcado). */
  ocultos: Set<string>;
  ordem: Ordem | null;
  aplicar: (ocultos: Set<string>) => void;
  ordenar: (ordem: Ordem) => void;
  alinharDireita?: boolean;
};

/** Filtro de coluna no estilo do Google Planilhas: ordenar, buscar e marcar valores. */
export function FiltroColuna({ titulo, valores, ocultos, ordem, aplicar, ordenar, alinharDireita }: Props) {
  const [aberto, setAberto] = useState(false);
  const [posicao, setPosicao] = useState({ top: 0, left: 0 });
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const ativo = ocultos.size > 0;

  function abrir() {
    const r = botao.current!.getBoundingClientRect();
    const largura = 256;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - largura - 8));
    setPosicao({ top: r.bottom + 4, left });
    setMarcados(new Set(valores.filter((v) => !ocultos.has(v.chave)).map((v) => v.chave)));
    setBusca("");
    setAberto(true);
  }

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: Event) => {
      const alvo = e.target as Node;
      if (painel.current?.contains(alvo) || botao.current?.contains(alvo)) return;
      setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fechar);
    document.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return termo ? valores.filter((v) => v.rotulo.toLocaleLowerCase("pt-BR").includes(termo)) : valores;
  }, [busca, valores]);

  function confirmar() {
    // Com busca ativa, como na planilha, ficam só os valores encontrados que estão marcados.
    const visiveis = busca.trim() ? new Set(filtrados.filter((v) => marcados.has(v.chave)).map((v) => v.chave)) : marcados;
    aplicar(new Set(valores.filter((v) => !visiveis.has(v.chave)).map((v) => v.chave)));
    setAberto(false);
  }

  return (
    <span className={`inline-flex items-center gap-1 ${alinharDireita ? "flex-row-reverse" : ""}`}>
      <span>{titulo}</span>
      <button
        ref={botao}
        type="button"
        title={`Filtrar ${titulo.toLowerCase()}`}
        onClick={() => (aberto ? setAberto(false) : abrir())}
        className={`rounded p-0.5 normal-case ${ativo || ordem ? "bg-green-600 text-white" : "text-slate-400 hover:bg-slate-200 hover:text-slate-700"}`}
      >
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
          <path d="M3 4h14l-5.5 6.5V16l-3 1.5v-7z" />
        </svg>
      </button>
      {aberto && (
        <div
          ref={painel}
          style={{ top: posicao.top, left: posicao.left }}
          className="fixed z-50 w-64 rounded-md border bg-white p-2 text-left text-sm font-normal normal-case text-slate-700 shadow-lg"
        >
          <button type="button" className={`block w-full rounded px-2 py-1 text-left hover:bg-slate-100 ${ordem === "asc" ? "font-semibold" : ""}`} onClick={() => { ordenar("asc"); setAberto(false); }}>
            Classificar A → Z
          </button>
          <button type="button" className={`block w-full rounded px-2 py-1 text-left hover:bg-slate-100 ${ordem === "desc" ? "font-semibold" : ""}`} onClick={() => { ordenar("desc"); setAberto(false); }}>
            Classificar Z → A
          </button>
          <hr className="my-2" />
          <div className="mb-1 font-medium">Filtrar por valores</div>
          <div className="mb-1 flex gap-3 text-xs">
            <button type="button" className="text-blue-700 hover:underline" onClick={() => setMarcados(new Set([...marcados, ...filtrados.map((v) => v.chave)]))}>
              Selecionar tudo
            </button>
            <button type="button" className="text-blue-700 hover:underline" onClick={() => { const s = new Set(marcados); filtrados.forEach((v) => s.delete(v.chave)); setMarcados(s); }}>
              Limpar
            </button>
          </div>
          <input autoFocus className="campo mb-1 py-1 text-sm" placeholder="Pesquisar" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.key === "Enter" && confirmar()} />
          <div className="max-h-60 overflow-y-auto">
            {filtrados.map((v) => (
              <label key={v.chave} className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 hover:bg-slate-100">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={marcados.has(v.chave)}
                  onChange={(e) => {
                    const s = new Set(marcados);
                    if (e.target.checked) s.add(v.chave);
                    else s.delete(v.chave);
                    setMarcados(s);
                  }}
                />
                <span className="break-words">{v.rotulo}</span>
              </label>
            ))}
            {filtrados.length === 0 && <p className="px-1 py-2 text-xs text-slate-500">Nenhum valor.</p>}
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className="botao-secundario py-1 text-xs" onClick={() => setAberto(false)}>Cancelar</button>
            <button type="button" className="botao py-1 text-xs" onClick={confirmar}>OK</button>
          </div>
        </div>
      )}
    </span>
  );
}
