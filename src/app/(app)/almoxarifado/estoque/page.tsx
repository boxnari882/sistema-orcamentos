"use client";

import Link from "next/link";
import { useState } from "react";
import { Carregando } from "@/components/Carregando";
import { api } from "@/lib/api";
import { NOME_EMPRESA } from "@/lib/tipos";

type Produto = { id: string; codigo: string; nome: string; estoque: { saldo: number; reservado: number; depositos: { nome: string; saldo: number }[] } | null };

export default function ConsultaEstoque() {
  const [empresaId, setEmpresaId] = useState(1);
  const [busca, setBusca] = useState("");
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setOcupado(true);
    try {
      const r = await api<{ produtos: Produto[] }>("/api/tiny/estoque", { empresaId, busca });
      setProdutos(r.produtos);
    } catch (e) {
      setErro((e as Error).message);
    }
    setOcupado(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/almoxarifado" className="text-sm text-slate-500 hover:underline">← Almoxarifado</Link>
        <h1 className="text-xl font-semibold">Consultar estoque no Tiny</h1>
      </div>
      <form onSubmit={buscar} className="cartao flex flex-wrap items-end gap-3">
        <div>
          <label className="rotulo">Empresa</label>
          <select className="campo" value={empresaId} onChange={(e) => setEmpresaId(Number(e.target.value))}>
            <option value={1}>JR</option><option value={2}>B&amp;B</option>
          </select>
        </div>
        <div className="min-w-60 flex-1">
          <label className="rotulo">SKU ou descrição</label>
          <input className="campo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <button className="botao" disabled={ocupado || busca.trim().length < 2}>{ocupado ? "Consultando..." : "Consultar"}</button>
      </form>
      {ocupado && <Carregando texto="Consultando o estoque no Tiny..." />}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {produtos && (
        <div className="cartao overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Produto</th><th className="px-3 py-2">Saldo por depósito ({NOME_EMPRESA[empresaId]})</th><th className="px-3 py-2 text-right">Total</th></tr>
            </thead>
            <tbody>
              {produtos.map((p) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-mono text-xs">{p.codigo}</td>
                  <td className="px-3 py-2">{p.nome}</td>
                  <td className="px-3 py-2">
                    {p.estoque ? p.estoque.depositos.map((d) => <span key={d.nome} className="mr-3 inline-block">{d.nome}: <b className="tabular-nums">{d.saldo}</b></span>) : <span className="text-slate-400">sem informação</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.estoque?.saldo ?? "-"}</td>
                </tr>
              ))}
              {produtos.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">Nenhum produto encontrado.</td></tr>}
            </tbody>
          </table>
          {produtos.length === 10 && <p className="border-t px-3 py-2 text-xs text-slate-500">Mostrando os 10 primeiros. Refine a busca para ver outros.</p>}
        </div>
      )}
    </div>
  );
}
