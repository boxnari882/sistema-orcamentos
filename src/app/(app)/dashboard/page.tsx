"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Carregando } from "@/components/Carregando";
import { BarraProgresso } from "@/components/Situacao";
import { brl, diasDesde, mostrarPlaca } from "@/lib/formato";
import { supabase } from "@/lib/supabase";
import { COR_SITUACAO, orcamentoDaEmpresa, type ResumoOrcamento, type Situacao } from "@/lib/tipos";

type ItemPendente = {
  id: string;
  orcamento_id: string;
  qtd: number;
  codigo: string;
  titulo: string;
  fornecimento: string;
  preco_liquido: number;
  situacao: Situacao;
  situacao_desde: string;
};

type Painel =
  | { tipo: "situacao"; situacao: Situacao }
  | { tipo: "parados" }
  | { tipo: "fornecimento"; chave: string; nome: string };

type Finalizacao = { empresa_id: number; finalizada_em: string };

const PENDENTES: Situacao[] = ["PEDIR", "AGUARDAR", "PEDIDO", "RESERVADO"];
const DIAS_GRAFICO = 14;
const DIAS_ALERTA = 7;

/** Busca todas as linhas, de 1000 em 1000 (limite do Supabase por consulta). */
async function buscarTudo<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error) throw new Error(error.message);
    const pagina = (data as T[]) ?? [];
    linhas.push(...pagina);
    if (pagina.length < 1000) return linhas;
  }
}

function diaLocal(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
}

export default function Dashboard() {
  const [orcamentos, setOrcamentos] = useState<ResumoOrcamento[] | null>(null);
  const [itens, setItens] = useState<ItemPendente[]>([]);
  const [separacoes, setSeparacoes] = useState<Finalizacao[]>([]);
  const [retiradas, setRetiradas] = useState<Finalizacao[]>([]);
  const [erro, setErro] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [verArquivados, setVerArquivados] = useState(false);
  const [verConcluidos, setVerConcluidos] = useState(false);
  const [todasPrioridades, setTodasPrioridades] = useState(false);
  const [painel, setPainel] = useState<Painel | null>(null);

  function rolarAte(id: string) {
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function abrirPainel(p: Painel) {
    setPainel(p);
    rolarAte("detalhe");
  }

  useEffect(() => {
    let ativo = true;
    const desde = new Date();
    desde.setHours(0, 0, 0, 0);
    desde.setDate(desde.getDate() - (DIAS_GRAFICO - 1));
    const sb = supabase();
    Promise.all([
      buscarTudo<ResumoOrcamento>((de, ate) => sb.from("resumo_orcamentos").select("*").order("criado_em").range(de, ate)),
      buscarTudo<ItemPendente>((de, ate) =>
        sb
          .from("itens_orcamento")
          .select("id, orcamento_id, qtd, codigo, titulo, fornecimento, preco_liquido, situacao, situacao_desde")
          .in("situacao", PENDENTES)
          .order("situacao_desde")
          .order("id")
          .range(de, ate),
      ),
      buscarTudo<Finalizacao>((de, ate) =>
        sb.from("separacoes").select("empresa_id, finalizada_em").in("situacao", ["finalizada", "parcial"]).gte("finalizada_em", desde.toISOString()).range(de, ate),
      ),
      buscarTudo<Finalizacao>((de, ate) =>
        sb.from("retiradas_insumos").select("empresa_id, finalizada_em").eq("situacao", "finalizada").gte("finalizada_em", desde.toISOString()).range(de, ate),
      ),
    ])
      .then(([o, i, s, r]) => {
        if (!ativo) return;
        setOrcamentos(o);
        setItens(i);
        setSeparacoes(s);
        setRetiradas(r);
      })
      .catch((e: Error) => ativo && setErro(e.message));
    return () => {
      ativo = false;
    };
  }, []);

  const dados = useMemo(() => {
    const doFiltro = (orcamentos ?? []).filter((o) => (verArquivados || !o.arquivado) && orcamentoDaEmpresa(o, empresa));
    const porId = new Map(doFiltro.map((o) => [o.id, o]));
    const pendentes = itens.filter((i) => porId.has(i.orcamento_id));

    const totalItens = doFiltro.reduce((s, o) => s + Number(o.total_itens), 0);
    const concluidos = doFiltro.reduce((s, o) => s + Number(o.itens_concluidos), 0);
    const porSituacao = Object.fromEntries(PENDENTES.map((s) => [s, 0])) as Record<Situacao, number>;
    pendentes.forEach((i) => porSituacao[i.situacao]++);

    const valor = (lista: ItemPendente[]) => lista.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_liquido), 0);
    const aPedir = pendentes.filter((i) => i.situacao === "PEDIR");

    const parados = pendentes
      .filter((i) => i.situacao === "PEDIR" || i.situacao === "AGUARDAR")
      .sort((a, b) => {
        const pa = porId.get(a.orcamento_id)!.prioritario ? 0 : 1;
        const pb = porId.get(b.orcamento_id)!.prioritario ? 0 : 1;
        return pa - pb || a.situacao_desde.localeCompare(b.situacao_desde);
      });

    const fornecimentos = new Map<string, { chave: string; nome: string; itens: number; valor: number }>();
    aPedir.forEach((i) => {
      const nome = i.fornecimento.trim() || "(sem fornecimento)";
      const chave = chaveFornecimento(i.fornecimento);
      const f = fornecimentos.get(chave) ?? { chave, nome, itens: 0, valor: 0 };
      f.itens++;
      f.valor += Number(i.qtd) * Number(i.preco_liquido);
      fornecimentos.set(chave, f);
    });

    const abertos = doFiltro
      .filter((o) => verConcluidos || Number(o.percentual) < 100)
      .sort((a, b) => Number(b.prioritario) - Number(a.prioritario) || a.criado_em.localeCompare(b.criado_em));

    const dias: { dia: string; rotulo: string; separacoes: number; retiradas: number }[] = [];
    for (let n = DIAS_GRAFICO - 1; n >= 0; n--) {
      const d = new Date();
      d.setDate(d.getDate() - n);
      dias.push({ dia: diaLocal(d), rotulo: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), separacoes: 0, retiradas: 0 });
    }
    const contar = (lista: Finalizacao[], campo: "separacoes" | "retiradas") =>
      lista
        .filter((f) => !empresa || empresa === "ambas" || String(f.empresa_id) === empresa)
        .forEach((f) => {
          const d = dias.find((x) => x.dia === diaLocal(new Date(f.finalizada_em)));
          if (d) d[campo]++;
        });
    contar(separacoes, "separacoes");
    contar(retiradas, "retiradas");

    return {
      porId,
      pendentes,
      orcamentosAbertos: doFiltro.filter((o) => Number(o.percentual) < 100).length,
      prioritarios: doFiltro.filter((o) => o.prioritario && Number(o.percentual) < 100).length,
      totalItens,
      concluidos,
      percentualGeral: totalItens ? Math.round((100 * concluidos) / totalItens) : 0,
      porSituacao,
      aPedir: { itens: aPedir.length, valor: valor(aPedir) },
      parados,
      paradosAlerta: parados.filter((i) => diasDesde(i.situacao_desde) >= DIAS_ALERTA).length,
      fornecimentos: [...fornecimentos.values()].sort((a, b) => b.itens - a.itens),
      abertos,
      dias,
    };
  }, [orcamentos, itens, separacoes, retiradas, empresa, verArquivados, verConcluidos]);

  if (erro) return <p className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">{erro}</p>;
  if (!orcamentos) return <Carregando texto="Carregando indicadores..." />;

  const maxDia = Math.max(1, ...dados.dias.map((d) => d.separacoes));
  const totalSeparacoes = dados.dias.reduce((s, d) => s + d.separacoes, 0);
  const totalRetiradas = dados.dias.reduce((s, d) => s + d.retiradas, 0);
  const hoje = dados.dias[dados.dias.length - 1];
  const prioridades = todasPrioridades ? dados.parados : dados.parados.slice(0, 15);
  const detalhe = painel && montarPainel(painel, dados.pendentes, dados.parados);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <select className="campo w-auto" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
          <option value="">Todas as empresas</option>
          <option value="1">JR</option>
          <option value="2">B&amp;B</option>
          <option value="ambas">JR e B&amp;B (ambas)</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={verArquivados} onChange={(e) => setVerArquivados(e.target.checked)} /> Incluir arquivados
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          titulo="Orçamentos em aberto"
          valor={String(dados.orcamentosAbertos)}
          detalhe={`${dados.prioritarios} prioritário(s)`}
          aoClicar={() => { setVerConcluidos(false); rolarAte("evolucao"); }}
        />
        <Indicador
          titulo="Evolução geral"
          valor={`${dados.percentualGeral}%`}
          detalhe={`${dados.concluidos} de ${dados.totalItens} itens em estoque ou separados`}
          aoClicar={() => { setVerConcluidos(true); rolarAte("evolucao"); }}
        />
        <Indicador
          titulo="Itens a pedir"
          valor={String(dados.aPedir.itens)}
          detalhe={`${brl(dados.aPedir.valor)} em preço líquido`}
          aoClicar={() => abrirPainel({ tipo: "situacao", situacao: "PEDIR" })}
          ativo={painel?.tipo === "situacao" && painel.situacao === "PEDIR"}
        />
        <Indicador
          titulo={`Parados há ${DIAS_ALERTA}+ dias`}
          valor={String(dados.paradosAlerta)}
          detalhe="itens em PEDIR ou AGUARDAR"
          alerta={dados.paradosAlerta > 0}
          aoClicar={() => abrirPainel({ tipo: "parados" })}
          ativo={painel?.tipo === "parados"}
        />
      </div>

      {detalhe && (
        <div id="detalhe" className="cartao scroll-mt-4 space-y-2 border-blue-300">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">
              {detalhe.titulo} <span className="font-normal text-slate-500">({detalhe.itens.length} itens · {brl(valorTotal(detalhe.itens))})</span>
            </h2>
            <button className="text-sm text-slate-600 hover:underline" onClick={() => setPainel(null)}>fechar ✕</button>
          </div>
          <TabelaItens itens={detalhe.itens} porId={dados.porId} vazio="Nenhum item." agruparPorFornecimento={detalhe.agrupar} />
        </div>
      )}

      <div className="cartao space-y-2">
        <h2 className="font-semibold">Itens por situação</h2>
        <DistribuicaoSituacoes
          porSituacao={dados.porSituacao}
          concluidos={dados.concluidos}
          selecionada={painel?.tipo === "situacao" ? painel.situacao : null}
          aoClicar={(situacao) => abrirPainel({ tipo: "situacao", situacao })}
          aoClicarConcluidos={() => { setVerConcluidos(true); rolarAte("evolucao"); }}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="cartao space-y-2 lg:col-span-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Prioridades: itens parados há mais tempo</h2>
            <span className="text-xs text-slate-500">PEDIR e AGUARDAR, prioritários primeiro</span>
          </div>
          <TabelaItens itens={prioridades} porId={dados.porId} vazio="Nenhum item parado." />
          {dados.parados.length > 15 && (
            <button className="text-sm text-blue-700 underline" onClick={() => setTodasPrioridades(!todasPrioridades)}>
              {todasPrioridades ? "mostrar menos" : `mostrar todos (${dados.parados.length})`}
            </button>
          )}
        </div>

        <div className="cartao space-y-2">
          <h2 className="font-semibold">A pedir por fornecimento</h2>
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="py-1 pr-2">Fornecimento</th>
                <th className="py-1 pr-2 text-right">Itens</th>
                <th className="py-1 text-right">Valor líquido</th>
              </tr>
            </thead>
            <tbody>
              {dados.fornecimentos.map((f) => (
                <tr
                  key={f.chave}
                  className={`cursor-pointer border-b last:border-0 hover:bg-blue-50 ${painel?.tipo === "fornecimento" && painel.chave === f.chave ? "bg-blue-50 font-medium" : ""}`}
                  title="Ver os itens a pedir deste fornecimento"
                  onClick={() => abrirPainel({ tipo: "fornecimento", chave: f.chave, nome: f.nome })}
                >
                  <td className="py-1 pr-2">{f.nome}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{f.itens}</td>
                  <td className="py-1 text-right tabular-nums">{brl(f.valor)}</td>
                </tr>
              ))}
              {dados.fornecimentos.length === 0 && (
                <tr><td colSpan={3} className="py-4 text-center text-slate-500">Nada a pedir.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="cartao space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Separações de P.V finalizadas por dia</h2>
          <span className="text-sm text-slate-600">
            Hoje: <b>{hoje.separacoes}</b> · Últimos {DIAS_GRAFICO} dias: <b>{totalSeparacoes}</b> separações e <b>{totalRetiradas}</b> retiradas de insumos
          </span>
        </div>
        <div className="flex h-40 items-end gap-1 border-b border-slate-200 pt-4">
          {dados.dias.map((d) => (
            <div
              key={d.dia}
              className="group relative flex h-full flex-1 flex-col justify-end"
              title={`${d.rotulo}: ${d.separacoes} separação(ões), ${d.retiradas} retirada(s) de insumos`}
            >
              {d.separacoes > 0 && (
                <span className="mb-0.5 text-center text-[10px] tabular-nums text-slate-600">{d.separacoes}</span>
              )}
              <div
                className="mx-auto w-full max-w-8 rounded-t bg-blue-500 group-hover:bg-blue-700"
                style={{ height: `${(100 * d.separacoes) / maxDia}%`, minHeight: d.separacoes ? 2 : 0 }}
              />
            </div>
          ))}
        </div>
        <div className="flex gap-1">
          {dados.dias.map((d) => (
            <span key={d.dia} className="flex-1 text-center text-[10px] text-slate-500">{d.rotulo}</span>
          ))}
        </div>
      </div>

      <div id="evolucao" className="cartao scroll-mt-4 space-y-2 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <h2 className="font-semibold">Evolução por orçamento</h2>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={verConcluidos} onChange={(e) => setVerConcluidos(e.target.checked)} /> Mostrar concluídos
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y bg-slate-50 text-center text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">Orçamento</th>
                <th className="px-2 py-2 text-left">Veículo</th>
                <th className="px-2 py-2">Empresa</th>
                <th className="px-2 py-2">Pedir</th>
                <th className="px-2 py-2">Aguardar</th>
                <th className="px-2 py-2">Pedido</th>
                <th className="px-2 py-2">Itens</th>
                <th className="px-2 py-2">Evolução</th>
                <th className="px-3 py-2">Aberto há</th>
              </tr>
            </thead>
            <tbody>
              {dados.abertos.map((o) => (
                <tr key={o.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="px-3 py-1.5">
                    <Link href={`/orcamentos/${o.id}`} className="font-medium text-blue-700 hover:underline">{o.numero}</Link>
                    {o.prioritario && <span className="ml-1 rounded bg-red-600 px-1 text-[10px] font-semibold text-white">PRIORITÁRIO</span>}
                  </td>
                  <td className="px-2 py-1.5">
                    <span className="font-mono">{mostrarPlaca(o.placa)}</span> <span className="text-slate-500">{o.modelo}</span>
                  </td>
                  <td className="px-2 py-1.5 text-center">{o.empresa}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{Number(o.itens_pedir) || "–"}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{Number(o.itens_aguardar) || "–"}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{Number(o.itens_pedido) || "–"}</td>
                  <td className="px-2 py-1.5 text-center tabular-nums">{o.itens_concluidos}/{o.total_itens}</td>
                  <td className="px-2 py-1.5"><div className="flex justify-center"><BarraProgresso percentual={Number(o.percentual)} /></div></td>
                  <td className="px-3 py-1.5 text-center tabular-nums">{diasDesde(o.criado_em)} dia(s)</td>
                </tr>
              ))}
              {dados.abertos.length === 0 && (
                <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-500">Nenhum orçamento em aberto.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Indicador({ titulo, valor, detalhe, alerta, aoClicar, ativo }: { titulo: string; valor: string; detalhe: string; alerta?: boolean; aoClicar: () => void; ativo?: boolean }) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      className={`cartao text-left transition hover:-translate-y-0.5 hover:shadow-md ${alerta ? "border-red-200 bg-red-50" : "hover:border-blue-300"} ${ativo ? "ring-2 ring-blue-500" : ""}`}
    >
      <div className="text-xs font-medium uppercase text-slate-500">{titulo}</div>
      <div className={`text-3xl font-semibold tabular-nums ${alerta ? "text-red-700" : ""}`}>{valor}</div>
      <div className="text-xs text-slate-600">{detalhe}</div>
    </button>
  );
}

function DistribuicaoSituacoes({
  porSituacao,
  concluidos,
  selecionada,
  aoClicar,
  aoClicarConcluidos,
}: {
  porSituacao: Record<Situacao, number>;
  concluidos: number;
  selecionada: Situacao | null;
  aoClicar: (s: Situacao) => void;
  aoClicarConcluidos: () => void;
}) {
  const partes = [
    ...PENDENTES.map((s) => ({ nome: s as string, qtd: porSituacao[s], cor: COR_SITUACAO[s], clicar: () => aoClicar(s), ativa: selecionada === s })),
    { nome: "ESTOQUE / SEPARADO", qtd: concluidos, cor: COR_SITUACAO.SEPARADO, clicar: aoClicarConcluidos, ativa: false },
  ];
  const total = partes.reduce((s, p) => s + p.qtd, 0);
  if (!total) return <p className="text-sm text-slate-500">Nenhum item.</p>;
  return (
    <div className="space-y-2">
      <div className="flex h-6 gap-0.5 overflow-hidden rounded">
        {partes
          .filter((p) => p.qtd > 0)
          .map((p) => (
            <button type="button" key={p.nome} onClick={p.clicar} className={`border hover:brightness-95 ${p.cor}`} style={{ width: `${(100 * p.qtd) / total}%` }} title={`${p.nome}: ${p.qtd} (${Math.round((100 * p.qtd) / total)}%)`} />
          ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {partes.map((p) => (
          <button
            type="button"
            key={p.nome}
            onClick={p.clicar}
            className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-slate-100 ${p.ativa ? "bg-blue-50 ring-1 ring-blue-400" : ""}`}
          >
            <span className={`inline-block h-3 w-3 rounded-sm border ${p.cor}`} />
            {p.nome}: <b className="tabular-nums">{p.qtd}</b>
            <span className="text-slate-500">({Math.round((100 * p.qtd) / total)}%)</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function nomeFornecimento(valor: string) {
  return valor.trim() || "(sem fornecimento)";
}

function chaveFornecimento(valor: string) {
  return nomeFornecimento(valor).toLocaleLowerCase("pt-BR");
}

function valorTotal(itens: ItemPendente[]) {
  return itens.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_liquido), 0);
}

function montarPainel(p: Painel, pendentes: ItemPendente[], parados: ItemPendente[]) {
  const r = montarPainelSemOrdem(p, pendentes, parados);
  // "Itens a pedir": agrupado por fornecimento, em ordem alfabética.
  const agrupar = p.tipo === "situacao" && p.situacao === "PEDIR";
  const itens = [...r.itens].sort(
    (a, b) =>
      (agrupar ? nomeFornecimento(a.fornecimento).localeCompare(nomeFornecimento(b.fornecimento), "pt-BR", { sensitivity: "base" }) : 0) ||
      a.situacao_desde.localeCompare(b.situacao_desde),
  );
  return { ...r, itens, agrupar };
}

function montarPainelSemOrdem(p: Painel, pendentes: ItemPendente[], parados: ItemPendente[]) {
  if (p.tipo === "parados") {
    return { titulo: `Parados há ${DIAS_ALERTA} dias ou mais`, itens: parados.filter((i) => diasDesde(i.situacao_desde) >= DIAS_ALERTA) };
  }
  if (p.tipo === "fornecimento") {
    return {
      titulo: `A pedir: ${p.nome}`,
      itens: pendentes.filter((i) => i.situacao === "PEDIR" && chaveFornecimento(i.fornecimento) === p.chave),
    };
  }
  return { titulo: `Itens em ${p.situacao}`, itens: pendentes.filter((i) => i.situacao === p.situacao) };
}

function TabelaItens({
  itens,
  porId,
  vazio,
  agruparPorFornecimento,
}: {
  itens: ItemPendente[];
  porId: Map<string, ResumoOrcamento>;
  vazio: string;
  agruparPorFornecimento?: boolean;
}) {
  const grupos = new Map<string, ItemPendente[]>();
  if (agruparPorFornecimento) itens.forEach((i) => grupos.set(chaveFornecimento(i.fornecimento), [...(grupos.get(chaveFornecimento(i.fornecimento)) ?? []), i]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b text-left text-xs uppercase text-slate-500">
          <tr>
            <th className="py-1 pr-2">Orçamento</th>
            <th className="py-1 pr-2">Peça</th>
            <th className="py-1 pr-2">Fornecimento</th>
            <th className="py-1 pr-2">Situação</th>
            <th className="py-1 pr-2 text-right">Valor</th>
            <th className="py-1 text-right">Parado há</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((i, n) => {
            const o = porId.get(i.orcamento_id)!;
            const dias = diasDesde(i.situacao_desde);
            const grupo = grupos.get(chaveFornecimento(i.fornecimento));
            const novoGrupo = agruparPorFornecimento && (n === 0 || chaveFornecimento(itens[n - 1].fornecimento) !== chaveFornecimento(i.fornecimento));
            return (
              <Fragment key={i.id}>
              {novoGrupo && grupo && (
                <tr className="border-b bg-slate-100">
                  <td colSpan={4} className="px-1 py-1.5 font-semibold">
                    {nomeFornecimento(i.fornecimento)} <span className="font-normal text-slate-500">({grupo.length} {grupo.length === 1 ? "item" : "itens"})</span>
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-2 text-right font-semibold tabular-nums">{brl(valorTotal(grupo))}</td>
                  <td />
                </tr>
              )}
              <tr className="border-b last:border-0">
                <td className="py-1 pr-2 align-top">
                  <Link href={`/orcamentos/${o.id}`} className="font-medium text-blue-700 hover:underline">{o.numero}</Link>
                  {o.prioritario && <span className="ml-1 rounded bg-red-600 px-1 text-[10px] font-semibold text-white">PRIORITÁRIO</span>}
                  <div className="font-mono text-xs text-slate-500">{mostrarPlaca(o.placa)}</div>
                </td>
                <td className="py-1 pr-2 align-top">
                  {i.titulo}
                  <div className="font-mono text-xs text-slate-500">{i.codigo}</div>
                </td>
                <td className="py-1 pr-2 align-top">{i.fornecimento}</td>
                <td className="py-1 pr-2 align-top">
                  <span className={`rounded border px-1.5 py-0.5 text-xs font-medium ${COR_SITUACAO[i.situacao]}`}>{i.situacao}</span>
                </td>
                <td className="whitespace-nowrap py-1 pr-2 text-right align-top tabular-nums">{brl(Number(i.qtd) * Number(i.preco_liquido))}</td>
                <td className={`whitespace-nowrap py-1 text-right align-top tabular-nums ${dias >= DIAS_ALERTA ? "font-semibold text-red-700" : ""}`}>
                  {dias >= DIAS_ALERTA && "⚠ "}
                  {dias} dia(s)
                </td>
              </tr>
              </Fragment>
            );
          })}
          {itens.length === 0 && (
            <tr><td colSpan={6} className="py-4 text-center text-slate-500">{vazio}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
