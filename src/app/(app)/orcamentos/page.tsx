"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BarraProgresso } from "@/components/Situacao";
import { excluirOrcamento } from "@/lib/excluirOrcamento";
import { brl, mostrarPlaca, normalizarPlaca } from "@/lib/formato";
import { supabase } from "@/lib/supabase";
import { orcamentoDaEmpresa, type ResumoOrcamento } from "@/lib/tipos";

export default function ListaOrcamentos() {
  const [lista, setLista] = useState<ResumoOrcamento[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [verArquivados, setVerArquivados] = useState(false);
  const [buscaItens, setBuscaItens] = useState<{ termo: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    supabase()
      .from("resumo_orcamentos")
      .select("*")
      .order("prioritario", { ascending: false })
      .order("criado_em", { ascending: false })
      .then(({ data, error }) => {
        if (error) setErro(error.message);
        setLista((data as ResumoOrcamento[]) ?? []);
      });
  }, []);

  // Busca também por código ou nome de peça (consulta os itens).
  useEffect(() => {
    const termo = busca.trim();
    if (termo.length < 3) return;
    const t = setTimeout(async () => {
      const { data } = await supabase()
        .from("itens_orcamento")
        .select("orcamento_id")
        .or(`codigo.ilike.%${termo.replace(/[,()]/g, " ")}%,titulo.ilike.%${termo.replace(/[,()]/g, " ")}%`)
        .limit(500);
      setBuscaItens({ termo, ids: new Set((data ?? []).map((d) => d.orcamento_id as string)) });
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  const codigosPorOrcamento = buscaItens && buscaItens.termo === busca.trim() ? buscaItens.ids : null;

  const filtrada = useMemo(() => {
    if (!lista) return [];
    const termo = busca.trim().toUpperCase();
    const termoPlaca = normalizarPlaca(busca);
    return lista.filter((o) => {
      if (!verArquivados && o.arquivado) return false;
      if (!orcamentoDaEmpresa(o, empresa)) return false;
      if (!termo) return true;
      return (
        o.numero.toUpperCase().includes(termo) ||
        (termoPlaca && normalizarPlaca(o.placa ?? "").includes(termoPlaca)) ||
        (o.modelo ?? "").toUpperCase().includes(termo) ||
        o.seguradora.toUpperCase().includes(termo) ||
        codigosPorOrcamento?.has(o.id)
      );
    });
  }, [lista, busca, empresa, verArquivados, codigosPorOrcamento]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-xl font-semibold">Orçamentos</h1>
        <Link href="/orcamentos/novo" className="botao">Novo orçamento</Link>
      </div>

      <div className="cartao flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1">
          <label className="rotulo">Buscar</label>
          <input className="campo" placeholder="Número, placa, modelo, código ou nome da peça" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div>
          <label className="rotulo">Empresa</label>
          <select className="campo" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
            <option value="">Todas</option>
            <option value="1">JR</option>
            <option value="2">B&amp;B</option>
            <option value="ambas">JR e B&amp;B (ambas)</option>
          </select>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-600">
          <input type="checkbox" checked={verArquivados} onChange={(e) => setVerArquivados(e.target.checked)} />
          Mostrar arquivados
        </label>
      </div>

      {erro && <p className="text-sm text-red-600">{erro}</p>}

      <div className="cartao overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Orçamento</th>
              <th className="px-3 py-2">Veículo</th>
              <th className="px-3 py-2">Empresa</th>
              <th className="px-3 py-2">Evolução</th>
              <th className="px-3 py-2 text-center">Pedir</th>
              <th className="px-3 py-2 text-center">Aguardar</th>
              <th className="px-3 py-2 text-center">Pedido</th>
              <th className="px-3 py-2 text-right">Total líquido</th>
              <th className="w-10 px-2 py-2"><span className="sr-only">Excluir</span></th>
            </tr>
          </thead>
          <tbody>
            {lista === null && (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-500">Carregando...</td></tr>
            )}
            {lista !== null && filtrada.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-500">Nenhum orçamento encontrado.</td></tr>
            )}
            {filtrada.map((o) => (
              <tr key={o.id} className="border-b last:border-0 hover:bg-slate-50">
                <td className="px-3 py-2">
                  <Link href={`/orcamentos/${o.id}`} className="font-medium text-blue-700 hover:underline">{o.numero}</Link>
                  {o.prioritario && <span className="ml-2 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">PRIORIDADE</span>}
                  {o.arquivado && <span className="ml-2 text-xs text-slate-400">arquivado</span>}
                </td>
                <td className="px-3 py-2">
                  <div className="font-mono text-xs">{mostrarPlaca(o.placa)}</div>
                  <div className="text-xs text-slate-500">{o.modelo}</div>
                </td>
                <td className="px-3 py-2">{o.empresa}</td>
                <td className="px-3 py-2"><BarraProgresso percentual={o.percentual} /></td>
                <td className="px-3 py-2 text-center tabular-nums">{o.itens_pedir || ""}</td>
                <td className="px-3 py-2 text-center tabular-nums">{o.itens_aguardar || ""}</td>
                <td className="px-3 py-2 text-center tabular-nums">{o.itens_pedido || ""}</td>
                <td className="px-3 py-2 text-right tabular-nums">{brl(o.total_liquido)}</td>
                <td className="px-2 py-2 text-center">
                  <button
                    type="button"
                    title={`Excluir o orçamento ${o.numero}`}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    onClick={async () => {
                      try {
                        if (await excluirOrcamento(o, Number(o.total_itens))) setLista((l) => (l ?? []).filter((x) => x.id !== o.id));
                      } catch (e) {
                        setErro((e as Error).message);
                      }
                    }}
                  >
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.5 5.5l.8 10.6a1 1 0 0 0 1 .9h5.4a1 1 0 0 0 1-.9l.8-10.6M8.5 9v5M11.5 9v5" />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
