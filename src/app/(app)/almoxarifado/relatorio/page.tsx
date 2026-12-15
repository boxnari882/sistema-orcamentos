"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { NOME_EMPRESA, ROTULO_RETIRADA, ROTULO_SEPARACAO, type Movimento, type RetiradaInsumos, type Separacao } from "@/lib/tipos";

const hoje = () => new Date().toISOString().slice(0, 10);
const diasAtras = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

type RetComItens = RetiradaInsumos & { itens_retirada_insumos: { codigo: string; nome: string; quantidade: number }[] };
type SepComItens = Separacao & { itens_separacao: { quantidade: number; qtd_bipada: number }[] };

function baixarCsv(nome: string, linhas: (string | number)[][]) {
  const csv = linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Relatorio() {
  const [de, setDe] = useState(diasAtras(30));
  const [ate, setAte] = useState(hoje());
  const [empresa, setEmpresa] = useState("");
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<"separacoes" | "insumos" | "movimentos">("separacoes");
  const [rets, setRets] = useState<RetComItens[]>([]);
  const [seps, setSeps] = useState<SepComItens[]>([]);
  const [movs, setMovs] = useState<Movimento[]>([]);

  const carregar = useCallback(async () => {
    const sb = supabase();
    const fim = new Date(`${ate}T23:59:59`).toISOString();
    const ini = new Date(`${de}T00:00:00`).toISOString();
    let q1 = sb.from("separacoes").select("*, itens_separacao(quantidade, qtd_bipada)").gte("iniciada_em", ini).lte("iniciada_em", fim).order("iniciada_em", { ascending: false });
    let q2 = sb.from("movimentos_estoque").select("*").gte("em", ini).lte("em", fim).order("em", { ascending: false });
    let q3 = sb.from("retiradas_insumos").select("*, itens_retirada_insumos(codigo, nome, quantidade)").gte("criada_em", ini).lte("criada_em", fim).order("criada_em", { ascending: false });
    if (empresa) {
      q1 = q1.eq("empresa_id", Number(empresa));
      q2 = q2.eq("empresa_id", Number(empresa));
      q3 = q3.eq("empresa_id", Number(empresa));
    }
    const [a, b, c] = await Promise.all([q1, q2, q3]);
    setRets((c.data ?? []) as RetComItens[]);
    setSeps((a.data ?? []) as SepComItens[]);
    setMovs((b.data ?? []) as Movimento[]);
  }, [de, ate, empresa]);

  useEffect(() => {
    let ativo = true;
    Promise.resolve().then(() => {
      if (ativo) carregar();
    });
    return () => {
      ativo = false;
    };
  }, [carregar]);

  const t = busca.trim().toUpperCase();
  const sepsF = seps.filter((s) => !t || s.numero_pv.includes(t) || s.cliente.toUpperCase().includes(t) || s.responsavel.toUpperCase().includes(t));
  const movsF = movs.filter((m) => !t || m.numero_pv.includes(t) || m.codigo.toUpperCase().includes(t));
  const retsF = rets.filter((r) => !t || r.responsavel.toUpperCase().includes(t) || String(r.numero) === t || r.itens_retirada_insumos.some((i) => i.codigo.toUpperCase().includes(t) || i.nome.toUpperCase().includes(t)));

  function exportar() {
    if (aba === "separacoes") {
      baixarCsv(`separacoes_${de}_${ate}.csv`, [
        ["P.V", "Empresa", "Cliente", "Responsável", "Início", "Fim", "Situação", "Itens", "Peças pedidas", "Peças retiradas"],
        ...sepsF.map((s) => [
          s.numero_pv, NOME_EMPRESA[s.empresa_id], s.cliente, s.responsavel,
          new Date(s.iniciada_em).toLocaleString("pt-BR"), s.finalizada_em ? new Date(s.finalizada_em).toLocaleString("pt-BR") : "",
          ROTULO_SEPARACAO[s.situacao], s.itens_separacao.length,
          s.itens_separacao.reduce((x, i) => x + Number(i.quantidade), 0),
          s.itens_separacao.reduce((x, i) => x + Math.min(Number(i.qtd_bipada), Number(i.quantidade)), 0),
        ]),
      ]);
    } else if (aba === "insumos") {
      baixarCsv(`insumos_${de}_${ate}.csv`, [
        ["Nº", "Empresa", "Data", "Retirado por", "Observação", "Situação", "SKU", "Insumo", "Quantidade"],
        ...retsF.flatMap((r) =>
          r.itens_retirada_insumos.map((i) => [r.numero, NOME_EMPRESA[r.empresa_id], new Date(r.criada_em).toLocaleString("pt-BR"), r.responsavel, r.observacao, ROTULO_RETIRADA[r.situacao], i.codigo, i.nome, String(i.quantidade).replace(".", ",")]),
        ),
      ]);
    } else {
      baixarCsv(`movimentos_${de}_${ate}.csv`, [
        ["Data", "Empresa", "P.V", "SKU", "Tipo", "Depósito", "Quantidade", "Estorno", "Saldo depois", "Observação"],
        ...movsF.map((m) => [new Date(m.em).toLocaleString("pt-BR"), NOME_EMPRESA[m.empresa_id], m.numero_pv, m.codigo, m.tipo === "S" ? "Saída" : "Entrada", m.deposito, String(m.quantidade).replace(".", ","), m.estorno ? "Sim" : "", m.saldo ?? "", m.observacao]),
      ]);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/almoxarifado" className="text-sm text-slate-500 hover:underline print:hidden">← Almoxarifado</Link>
        <h1 className="mr-auto text-xl font-semibold">Relatórios do almoxarifado</h1>
        <button className="botao-secundario print:hidden" onClick={exportar}>Exportar Excel (CSV)</button>
        <button className="botao-secundario print:hidden" onClick={() => window.print()}>Imprimir / PDF</button>
      </div>
      <div className="cartao flex flex-wrap items-end gap-3 print:hidden">
        <div><label className="rotulo">De</label><input type="date" className="campo" value={de} onChange={(e) => setDe(e.target.value)} /></div>
        <div><label className="rotulo">Até</label><input type="date" className="campo" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
        <div>
          <label className="rotulo">Empresa</label>
          <select className="campo" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
            <option value="">Todas</option><option value="1">JR</option><option value="2">B&amp;B</option>
          </select>
        </div>
        <div className="min-w-48 flex-1"><label className="rotulo">Filtrar</label><input className="campo" placeholder="P.V, cliente, responsável ou SKU" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
      </div>
      <div className="flex gap-2 print:hidden">
        <button className={aba === "separacoes" ? "botao" : "botao-secundario"} onClick={() => setAba("separacoes")}>Separações ({sepsF.length})</button>
        <button className={aba === "insumos" ? "botao" : "botao-secundario"} onClick={() => setAba("insumos")}>Retiradas de insumos ({retsF.length})</button>
        <button className={aba === "movimentos" ? "botao" : "botao-secundario"} onClick={() => setAba("movimentos")}>Transferências de estoque ({movsF.length})</button>
      </div>

      <div className="cartao overflow-x-auto p-0">
        {aba === "separacoes" ? (
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">P.V</th><th className="px-3 py-2">Empresa</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Responsável</th><th className="px-3 py-2">Início</th><th className="px-3 py-2">Fim</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2 text-right">Peças</th></tr>
            </thead>
            <tbody>
              {sepsF.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="px-3 py-1"><Link className="text-blue-700 hover:underline" href={`/almoxarifado/${s.id}`}>{s.numero_pv}</Link></td>
                  <td className="px-3 py-1">{NOME_EMPRESA[s.empresa_id]}</td>
                  <td className="px-3 py-1">{s.cliente}</td>
                  <td className="px-3 py-1">{s.responsavel}</td>
                  <td className="px-3 py-1">{new Date(s.iniciada_em).toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-1">{s.finalizada_em ? new Date(s.finalizada_em).toLocaleString("pt-BR") : "-"}</td>
                  <td className="px-3 py-1">{ROTULO_SEPARACAO[s.situacao]}</td>
                  <td className="px-3 py-1 text-right tabular-nums">
                    {s.itens_separacao.reduce((x, i) => x + Math.min(Number(i.qtd_bipada), Number(i.quantidade)), 0)} / {s.itens_separacao.reduce((x, i) => x + Number(i.quantidade), 0)}
                  </td>
                </tr>
              ))}
              {sepsF.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-500">Nenhuma separação no período.</td></tr>}
            </tbody>
          </table>
        ) : aba === "insumos" ? (
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">Nº</th><th className="px-3 py-2">Empresa</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Retirado por</th><th className="px-3 py-2">Insumos</th><th className="px-3 py-2">Situação</th></tr>
            </thead>
            <tbody>
              {retsF.map((r) => (
                <tr key={r.id} className="border-b align-top last:border-0">
                  <td className="px-3 py-1"><Link className="text-blue-700 hover:underline" href={`/almoxarifado/insumos/${r.id}`}>{r.numero}</Link></td>
                  <td className="px-3 py-1">{NOME_EMPRESA[r.empresa_id]}</td>
                  <td className="px-3 py-1">{new Date(r.criada_em).toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-1">{r.responsavel}{r.observacao && <div className="text-xs text-slate-500">{r.observacao}</div>}</td>
                  <td className="px-3 py-1 text-xs">{r.itens_retirada_insumos.map((i) => `${Number(i.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} x ${i.nome}`).join("; ")}</td>
                  <td className="px-3 py-1">{ROTULO_RETIRADA[r.situacao]}</td>
                </tr>
              ))}
              {retsF.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Nenhuma retirada no período.</td></tr>}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">Data</th><th className="px-3 py-2">Empresa</th><th className="px-3 py-2">P.V</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2">Depósito</th><th className="px-3 py-2 text-right">Qtd</th><th className="px-3 py-2 text-right">Saldo depois</th></tr>
            </thead>
            <tbody>
              {movsF.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="px-3 py-1">{new Date(m.em).toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-1">{NOME_EMPRESA[m.empresa_id]}</td>
                  <td className="px-3 py-1">{m.numero_pv || "Insumo"}</td>
                  <td className="px-3 py-1 font-mono text-xs">{m.codigo}</td>
                  <td className="px-3 py-1">{m.tipo === "S" ? "Saída" : "Entrada"}{m.estorno && " (estorno)"}</td>
                  <td className="px-3 py-1">{m.deposito}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{Number(m.quantidade)}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{m.saldo ?? "-"}</td>
                </tr>
              ))}
              {movsF.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-500">Nenhuma transferência no período.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
