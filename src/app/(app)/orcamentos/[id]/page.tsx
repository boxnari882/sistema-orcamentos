"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FiltroColuna, type Ordem, type ValorColuna } from "@/components/FiltroColuna";
import { BarraProgresso, EtiquetaSituacao } from "@/components/Situacao";
import { lerTabelaCilia, lerValor } from "@/lib/cilia";
import { excluirOrcamento } from "@/lib/excluirOrcamento";
import { brl, diasDesde, mostrarPlaca } from "@/lib/formato";
import { supabase } from "@/lib/supabase";
import {
  COR_SITUACAO,
  SITUACOES,
  SITUACOES_CONCLUIDAS,
  type Cotacao,
  type Fornecedor,
  type Item,
  type Orcamento,
  type Situacao,
  type Veiculo,
  camposEmpresa,
  valorEmpresa,
} from "@/lib/tipos";

type CampoTexto = "codigo" | "titulo" | "fornecimento" | "sku" | "pv";
type CampoNumero = "qtd" | "preco_original" | "preco_liquido";
type Coluna = CampoTexto | CampoNumero | "situacao";

/** Larguras em px; o Título (sem largura) fica com o espaço que sobrar. */
const COLUNAS: { coluna: Coluna; titulo: string; largura?: number; filtro?: boolean }[] = [
  { coluna: "qtd", titulo: "Qtd", largura: 52 },
  { coluna: "codigo", titulo: "Código", largura: 150 },
  { coluna: "titulo", titulo: "Título" },
  { coluna: "fornecimento", titulo: "Fornecimento", largura: 160, filtro: true },
  { coluna: "preco_original", titulo: "Preço original", largura: 110 },
  { coluna: "preco_liquido", titulo: "Preço líquido", largura: 110 },
  { coluna: "sku", titulo: "SKU", largura: 100 },
  { coluna: "pv", titulo: "P.V", largura: 80 },
  { coluna: "situacao", titulo: "Situação", largura: 120 },
];
const LARGURA_SELECAO = 36;
const LARGURA_COTACAO = 100;
const LARGURA_MINIMA_TITULO = 240;

/** Valor de uma célula para filtrar (chave), mostrar na lista (rótulo) e ordenar. */
function valorDaColuna(i: Item, c: Coluna): ValorColuna & { ordem: string | number } {
  if (c === "situacao") return { chave: i.situacao, rotulo: i.situacao, ordem: SITUACOES.indexOf(i.situacao) };
  if (c === "qtd" || c === "preco_original" || c === "preco_liquido") {
    const n = Number(i[c] ?? 0);
    const rotulo = c === "qtd" ? n.toLocaleString("pt-BR") : n.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
    return { chave: String(n), rotulo, ordem: n };
  }
  const texto = String(i[c] ?? "").trim();
  return { chave: texto.toLocaleLowerCase("pt-BR"), rotulo: texto || "(vazio)", ordem: texto.toLocaleLowerCase("pt-BR") };
}

function comparar(a: string | number, b: string | number) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const x = String(a), y = String(b);
  if (!x !== !y) return x ? -1 : 1; // vazios no fim
  return x.localeCompare(y, "pt-BR", { numeric: true });
}

export default function DetalheOrcamento() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [orc, setOrc] = useState<Orcamento | null>(null);
  const [veiculo, setVeiculo] = useState<Veiculo | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [cotacoes, setCotacoes] = useState<Cotacao[]>([]);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState<Situacao | "">("");
  const [ocultos, setOcultos] = useState<Partial<Record<Coluna, Set<string>>>>({});
  const [ordenacao, setOrdenacao] = useState<{ coluna: Coluna; ordem: Ordem } | null>(null);
  const [erro, setErro] = useState("");
  const [mostrarCotacoes, setMostrarCotacoes] = useState(true);
  const [textoNovos, setTextoNovos] = useState("");
  const [novoFornecedor, setNovoFornecedor] = useState("");

  const carregar = useCallback(async () => {
    const sb = supabase();
    const { data: o, error } = await sb.from("orcamentos").select("*").eq("id", id).single();
    if (error) {
      setErro(error.message);
      return;
    }
    setOrc(o as Orcamento);
    const [v, i, f] = await Promise.all([
      o.veiculo_id ? sb.from("veiculos").select("*").eq("id", o.veiculo_id).single() : Promise.resolve({ data: null }),
      sb.from("itens_orcamento").select("*").eq("orcamento_id", id).order("ordem"),
      sb.from("fornecedores").select("*").eq("ativo", true).order("nome"),
    ]);
    setVeiculo(v.data as Veiculo | null);
    const lista = (i.data ?? []) as Item[];
    setItens(lista);
    setFornecedores((f.data ?? []) as Fornecedor[]);
    if (lista.length) {
      const { data: c } = await sb.from("cotacoes").select("item_id, fornecedor_id, preco").in("item_id", lista.map((x) => x.id));
      setCotacoes((c ?? []) as Cotacao[]);
    }
  }, [id]);

  useEffect(() => {
    let ativo = true;
    Promise.resolve().then(() => {
      if (ativo) carregar();
    });
    return () => {
      ativo = false;
    };
  }, [carregar]);

  async function alterarOrcamento(mudanca: Partial<Orcamento>) {
    if (!orc) return;
    setOrc({ ...orc, ...mudanca });
    const { error } = await supabase().from("orcamentos").update(mudanca).eq("id", orc.id);
    if (error) setErro(error.message);
  }

  async function alterarItens(ids: string[], mudanca: Partial<Item>) {
    setItens((atual) => atual.map((i) => (ids.includes(i.id) ? { ...i, ...mudanca, ...(mudanca.situacao ? { situacao_desde: new Date().toISOString() } : {}) } : i)));
    const { error } = await supabase().from("itens_orcamento").update(mudanca).in("id", ids);
    if (error) setErro(error.message);
  }

  async function excluirItens(ids: string[]) {
    if (!confirm(`Excluir ${ids.length} item(ns)?`)) return;
    const { error } = await supabase().from("itens_orcamento").delete().in("id", ids);
    if (error) return setErro(error.message);
    setItens((atual) => atual.filter((i) => !ids.includes(i.id)));
    setSelecionados(new Set());
  }

  async function salvarCotacao(itemId: string, fornecedorId: string, texto: string) {
    const preco = lerValor(texto);
    const sb = supabase();
    if (preco === null) {
      setCotacoes((c) => c.filter((x) => !(x.item_id === itemId && x.fornecedor_id === fornecedorId)));
      await sb.from("cotacoes").delete().eq("item_id", itemId).eq("fornecedor_id", fornecedorId);
      return;
    }
    setCotacoes((c) => [...c.filter((x) => !(x.item_id === itemId && x.fornecedor_id === fornecedorId)), { item_id: itemId, fornecedor_id: fornecedorId, preco }]);
    const { error } = await sb.from("cotacoes").upsert({ item_id: itemId, fornecedor_id: fornecedorId, preco, atualizado_em: new Date().toISOString() });
    if (error) setErro(error.message);
  }

  async function adicionarFornecedor() {
    const nome = novoFornecedor.trim().toUpperCase();
    if (!nome) return;
    const { data, error } = await supabase().from("fornecedores").upsert({ nome, ativo: true }, { onConflict: "nome" }).select("*").single();
    if (error) return setErro(error.message);
    setFornecedores((f) => [...f.filter((x) => x.id !== data.id), data as Fornecedor].sort((a, b) => a.nome.localeCompare(b.nome)));
    setNovoFornecedor("");
  }

  const novos = useMemo(() => lerTabelaCilia(textoNovos), [textoNovos]);

  async function adicionarItens() {
    if (!novos.itens.length) return;
    const base = itens.reduce((m, i) => Math.max(m, i.ordem), -1) + 1;
    const { data, error } = await supabase()
      .from("itens_orcamento")
      .insert(
        novos.itens.map((i, n) => ({
          orcamento_id: id,
          ordem: base + n,
          qtd: i.qtd,
          codigo: i.codigo,
          titulo: i.titulo,
          fornecimento: i.fornecimento,
          preco_original: i.precoOriginal,
          desconto: i.desconto,
          preco_liquido: i.precoLiquido,
        })),
      )
      .select("*");
    if (error) return setErro(error.message);
    setItens((atual) => [...atual, ...((data ?? []) as Item[])]);
    setTextoNovos("");
  }

  const passaFiltros = useCallback(
    (i: Item, exceto?: Coluna) =>
      COLUNAS.every(({ coluna }) => coluna === exceto || !ocultos[coluna]?.has(valorDaColuna(i, coluna).chave)),
    [ocultos],
  );
  const itensFiltrados = useMemo(() => itens.filter((i) => passaFiltros(i)), [itens, passaFiltros]);
  const filtrosAtivos = COLUNAS.some(({ coluna }) => (ocultos[coluna]?.size ?? 0) > 0) || ordenacao !== null;

  /** Valores da lista de cada coluna: os das linhas que passam nos outros filtros, mais os já ocultos. */
  function valoresDaColuna(c: Coluna): ValorColuna[] {
    const mapa = new Map<string, ValorColuna & { ordem: string | number }>();
    itens.forEach((i) => {
      const v = valorDaColuna(i, c);
      if (!mapa.has(v.chave) && (passaFiltros(i, c) || ocultos[c]?.has(v.chave))) mapa.set(v.chave, v);
    });
    return [...mapa.values()].sort((a, b) => comparar(a.ordem, b.ordem));
  }

  const contagem = useMemo(() => {
    const c = Object.fromEntries(SITUACOES.map((s) => [s, 0])) as Record<Situacao, number>;
    itensFiltrados.forEach((i) => c[i.situacao]++);
    return c;
  }, [itensFiltrados]);

  const totais = useMemo(() => {
    const original = itens.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_original), 0);
    const liquido = itens.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_liquido), 0);
    const concluidos = itens.filter((i) => SITUACOES_CONCLUIDAS.includes(i.situacao)).length;
    return { original, liquido, percentual: itens.length ? Math.round((100 * concluidos) / itens.length) : 0 };
  }, [itens]);

  const filtrados = filtro ? itensFiltrados.filter((i) => i.situacao === filtro) : itensFiltrados;
  const visiveis = ordenacao
    ? [...filtrados].sort((a, b) => {
        const r = comparar(valorDaColuna(a, ordenacao.coluna).ordem, valorDaColuna(b, ordenacao.coluna).ordem);
        return ordenacao.ordem === "asc" ? r : -r;
      })
    : filtrados;
  const todosMarcados = visiveis.length > 0 && visiveis.every((i) => selecionados.has(i.id));

  function precoCotacao(itemId: string, fornecedorId: string) {
    return cotacoes.find((c) => c.item_id === itemId && c.fornecedor_id === fornecedorId)?.preco;
  }
  function menorCotacao(itemId: string) {
    const precos = cotacoes.filter((c) => c.item_id === itemId).map((c) => Number(c.preco));
    return precos.length ? Math.min(...precos) : undefined;
  }

  if (erro && !orc) return <p className="text-red-600">{erro}</p>;
  if (!orc) return <p className="text-sm text-slate-500">Carregando...</p>;

  const ids = [...selecionados];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/orcamentos" className="text-sm text-slate-500 hover:underline">← Orçamentos</Link>
        <h1 className="text-xl font-semibold">{orc.numero}</h1>
        {veiculo && (
          <span className="text-sm text-slate-600">
            <span className="font-mono">{mostrarPlaca(veiculo.placa)}</span> · {veiculo.modelo} {veiculo.ano && `· ${veiculo.ano}`} {veiculo.cor && `· ${veiculo.cor}`}
          </span>
        )}
        <div className="ml-auto"><BarraProgresso percentual={totais.percentual} /></div>
        <button
          className="botao-perigo"
          onClick={async () => {
            try {
              if (await excluirOrcamento(orc, itens.length)) router.push("/orcamentos");
            } catch (e) {
              setErro((e as Error).message);
            }
          }}
        >
          Excluir orçamento
        </button>
      </div>

      {erro && <p className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">{erro} <button className="ml-2 underline" onClick={() => setErro("")}>fechar</button></p>}

      <div className="cartao grid gap-4 md:grid-cols-6">
        <div>
          <label className="rotulo">Empresa</label>
          <select className="campo" value={valorEmpresa(orc)} onChange={(e) => alterarOrcamento(camposEmpresa(e.target.value))}>
            <option value="1">JR</option>
            <option value="2">B&amp;B</option>
            <option value="ambas">JR e B&amp;B (ambas)</option>
          </select>
        </div>
        <div>
          <label className="rotulo">Seguradora</label>
          <input className="campo" defaultValue={orc.seguradora} onBlur={(e) => e.target.value !== orc.seguradora && alterarOrcamento({ seguradora: e.target.value })} />
        </div>
        <div className="md:col-span-2">
          <label className="rotulo">Observação</label>
          <input className="campo" defaultValue={orc.observacao} onBlur={(e) => e.target.value !== orc.observacao && alterarOrcamento({ observacao: e.target.value })} />
        </div>
        <div className="flex flex-col justify-end gap-1 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={orc.prioritario} onChange={(e) => alterarOrcamento({ prioritario: e.target.checked })} /> Prioritário</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={orc.arquivado} onChange={(e) => alterarOrcamento({ arquivado: e.target.checked })} /> Arquivado</label>
        </div>
        <div className="text-right text-sm">
          <div className="text-slate-500">Original: <span className="tabular-nums">{brl(totais.original)}</span></div>
          <div className="font-semibold">Líquido: <span className="tabular-nums">{brl(totais.liquido)}</span></div>
          <div className="text-green-700">Economia: <span className="tabular-nums">{brl(totais.original - totais.liquido)}</span></div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className={`rounded border px-2 py-1 text-xs ${filtro === "" ? "border-slate-800 bg-slate-800 text-white" : "bg-white"}`} onClick={() => setFiltro("")}>
          Todos ({itensFiltrados.length})
        </button>
        {SITUACOES.map((s) => (
          <button key={s} className={`rounded border px-2 py-1 text-xs font-medium ${COR_SITUACAO[s]} ${filtro === s ? "ring-2 ring-slate-800" : ""}`} onClick={() => setFiltro(filtro === s ? "" : s)}>
            {s} ({contagem[s]})
          </button>
        ))}
        {filtrosAtivos && (
          <button className="text-xs text-blue-700 underline" onClick={() => { setOcultos({}); setOrdenacao(null); }}>
            limpar filtros das colunas
          </button>
        )}
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={mostrarCotacoes} onChange={(e) => setMostrarCotacoes(e.target.checked)} /> Comparativo de fornecedores
        </label>
      </div>

      {ids.length > 0 && (
        <div className="cartao flex flex-wrap items-center gap-2 border-blue-200 bg-blue-50">
          <span className="text-sm font-medium">{ids.length} selecionado(s):</span>
          <select className="campo w-auto" value="" onChange={(e) => e.target.value && alterarItens(ids, { situacao: e.target.value as Situacao })}>
            <option value="">Mudar situação para...</option>
            {SITUACOES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button
            className="botao-secundario"
            onClick={() => {
              const pv = prompt("Número do P.V para os itens selecionados:");
              if (pv !== null) alterarItens(ids, { pv: pv.trim() });
            }}
          >
            Informar P.V
          </button>
          {orc.ambas_empresas && (
            <select className="campo w-auto" value="" onChange={(e) => e.target.value && alterarItens(ids, { pv_empresa_id: Number(e.target.value) })}>
              <option value="">Empresa do P.V...</option>
              <option value="1">JR</option>
              <option value="2">B&amp;B</option>
            </select>
          )}
          <button className="botao-perigo" onClick={() => excluirItens(ids)}>Excluir</button>
          <button className="text-sm text-slate-600 underline" onClick={() => setSelecionados(new Set())}>limpar seleção</button>
        </div>
      )}

      <div className="cartao overflow-x-auto p-0">
        <table
          className="w-full table-fixed text-sm"
          style={{
            minWidth:
              LARGURA_SELECAO +
              LARGURA_MINIMA_TITULO +
              COLUNAS.reduce((s, c) => s + (c.largura ?? 0), 0) +
              (mostrarCotacoes ? fornecedores.length * LARGURA_COTACAO : 0),
          }}
        >
          <colgroup>
            <col style={{ width: LARGURA_SELECAO }} />
            {COLUNAS.map((c) => <col key={c.coluna} style={c.largura ? { width: c.largura } : undefined} />)}
            {mostrarCotacoes && fornecedores.map((f) => <col key={f.id} style={{ width: LARGURA_COTACAO }} />)}
          </colgroup>
          <thead className="border-b bg-slate-50 text-center text-xs uppercase text-slate-500">
            <tr>
              <th className="px-2 py-2">
                <input
                  type="checkbox"
                  checked={todosMarcados}
                  onChange={(e) => setSelecionados(e.target.checked ? new Set(visiveis.map((i) => i.id)) : new Set())}
                />
              </th>
              {COLUNAS.map(({ coluna, titulo, filtro: temFiltro }) => (
                <th key={coluna} className="px-1 py-2 text-center">
                  {!temFiltro ? titulo : <FiltroColuna
                    titulo={titulo}
                    valores={valoresDaColuna(coluna)}
                    ocultos={ocultos[coluna] ?? new Set()}
                    ordem={ordenacao?.coluna === coluna ? ordenacao.ordem : null}
                    aplicar={(novos) => setOcultos((o) => ({ ...o, [coluna]: novos }))}
                    ordenar={(ordem) => setOrdenacao({ coluna, ordem })}
                  />}
                </th>
              ))}
              {mostrarCotacoes && fornecedores.map((f) => <th key={f.id} className="truncate px-1 py-2 text-center" title={f.nome}>{f.nome}</th>)}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((i) => {
              const menor = menorCotacao(i.id);
              return (
                <tr key={i.id} className={`border-b last:border-0 ${selecionados.has(i.id) ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                  <td className="px-2 py-1">
                    <input
                      type="checkbox"
                      checked={selecionados.has(i.id)}
                      onChange={(e) => {
                        const s = new Set(selecionados);
                        if (e.target.checked) s.add(i.id);
                        else s.delete(i.id);
                        setSelecionados(s);
                      }}
                    />
                  </td>
                  <td className="px-1"><CampoNumerico item={i} campo="qtd" salvar={alterarItens} /></td>
                  <td className="px-1">
                    <div className="flex items-center gap-1">
                      <CampoLivre item={i} campo="codigo" salvar={alterarItens} mono />
                      {i.codigo?.trim() && (
                        <a
                          href={`https://www.google.com/search?q=${encodeURIComponent(i.codigo.trim())}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Pesquisar código no Google"
                          className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        >
                          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                            <circle cx="8.5" cy="8.5" r="5.5" />
                            <path d="M13 13l4.5 4.5" strokeLinecap="round" />
                          </svg>
                        </a>
                      )}
                      {i.codigo?.trim() && (
                        <a
                          href={`https://lista.mercadolivre.com.br/${encodeURIComponent(i.codigo.trim().replace(/\s+/g, "-"))}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Pesquisar código no Mercado Livre"
                          className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-yellow-100 hover:text-yellow-700"
                        >
                          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M2 3h2.2l2 9.5h9.3L17.5 6H5.2" />
                            <circle cx="7.5" cy="16" r="1.3" />
                            <circle cx="14.5" cy="16" r="1.3" />
                          </svg>
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-1"><CampoLivre item={i} campo="titulo" salvar={alterarItens} multilinha /></td>
                  <td className="px-1"><CampoLivre item={i} campo="fornecimento" salvar={alterarItens} multilinha /></td>
                  <td className="px-1"><CampoNumerico item={i} campo="preco_original" salvar={alterarItens} moeda /></td>
                  <td className="px-1"><CampoNumerico item={i} campo="preco_liquido" salvar={alterarItens} moeda /></td>
                  <td className="px-1"><CampoLivre item={i} campo="sku" salvar={alterarItens} mono /></td>
                  <td className="px-1">
                    <CampoLivre item={i} campo="pv" salvar={alterarItens} mono />
                    {orc.ambas_empresas && (
                      <select
                        className={`mt-0.5 w-full rounded border px-0.5 text-[10px] ${i.pv && !i.pv_empresa_id ? "border-amber-400 bg-amber-50" : "border-slate-200"}`}
                        title="Empresa do P.V"
                        value={i.pv_empresa_id ?? ""}
                        onChange={(e) => alterarItens([i.id], { pv_empresa_id: e.target.value ? Number(e.target.value) : null })}
                      >
                        <option value="">empresa?</option>
                        <option value="1">JR</option>
                        <option value="2">B&amp;B</option>
                      </select>
                    )}
                  </td>
                  <td className="px-1 py-1">
                    <select
                      className={`w-full rounded border px-1 py-0.5 text-xs font-medium ${COR_SITUACAO[i.situacao]}`}
                      value={i.situacao}
                      onChange={(e) => alterarItens([i.id], { situacao: e.target.value as Situacao })}
                      title={`Nesta situação há ${diasDesde(i.situacao_desde)} dia(s)`}
                    >
                      {SITUACOES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    {!SITUACOES_CONCLUIDAS.includes(i.situacao) && diasDesde(i.situacao_desde) > 0 && (
                      <div className="text-[10px] text-slate-400">há {diasDesde(i.situacao_desde)} dia(s)</div>
                    )}
                  </td>
                  {mostrarCotacoes &&
                    fornecedores.map((f) => {
                      const p = precoCotacao(i.id, f.id);
                      const ehMenor = p !== undefined && Number(p) === menor;
                      return (
                        <td key={f.id} className="px-1">
                          <input
                            key={`${i.id}-${f.id}-${p ?? ""}`}
                            className={`campo-tabela text-right tabular-nums ${ehMenor ? "bg-green-100 font-semibold text-green-800" : ""}`}
                            defaultValue={p !== undefined ? Number(p).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : ""}
                            onBlur={(e) => {
                              const antes = p !== undefined ? Number(p) : null;
                              if (lerValor(e.target.value) !== antes) salvarCotacao(i.id, f.id, e.target.value);
                            }}
                          />
                        </td>
                      );
                    })}
                </tr>
              );
            })}
            {visiveis.length === 0 && (
              <tr><td colSpan={10 + fornecedores.length} className="px-3 py-6 text-center text-slate-500">Nenhum item.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="cartao space-y-2">
          <label className="rotulo">Adicionar itens (cole linhas no formato do Cilia)</label>
          <textarea className="campo h-24 font-mono text-xs" value={textoNovos} onChange={(e) => setTextoNovos(e.target.value)} />
          {textoNovos.trim() && (
            <p className="text-xs text-slate-600">
              {novos.itens.length} item(ns) lido(s){novos.erros.length > 0 && <span className="text-red-600">, {novos.erros.length} linha(s) com erro</span>}
            </p>
          )}
          <button className="botao" disabled={!novos.itens.length} onClick={adicionarItens}>Adicionar</button>
        </div>
        <div className="cartao space-y-2">
          <label className="rotulo">Fornecedores do comparativo</label>
          <div className="flex flex-wrap gap-1">
            {fornecedores.map((f) => (
              <span key={f.id} className="inline-flex items-center gap-1 rounded border bg-slate-50 px-2 py-0.5 text-xs">
                {f.nome}
                <button
                  title="Ocultar este fornecedor do comparativo"
                  className="text-slate-400 hover:text-red-600"
                  onClick={async () => {
                    await supabase().from("fornecedores").update({ ativo: false }).eq("id", f.id);
                    setFornecedores((l) => l.filter((x) => x.id !== f.id));
                  }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input className="campo" placeholder="Nome do fornecedor" value={novoFornecedor} onChange={(e) => setNovoFornecedor(e.target.value)} onKeyDown={(e) => e.key === "Enter" && adicionarFornecedor()} />
            <button className="botao-secundario" onClick={adicionarFornecedor}>Adicionar</button>
          </div>
          <p className="text-xs text-slate-500">O menor preço de cada peça fica em verde. A lista vai ser preenchida pelo Tiny na próxima etapa.</p>
        </div>
      </div>

      <div className="flex justify-between text-sm">
        <span className="text-slate-400">Situações: {SITUACOES.map((s) => <EtiquetaSituacao key={s} situacao={s} />)}</span>
      </div>
    </div>
  );
}

function CampoLivre({ item, campo, salvar, mono, multilinha }: { item: Item; campo: CampoTexto; salvar: (ids: string[], m: Partial<Item>) => void; mono?: boolean; multilinha?: boolean }) {
  const aoSair = (valor: string) => {
    const v = valor.trim();
    if (v !== item[campo]) salvar([item.id], { [campo]: v });
  };
  if (multilinha) {
    // Quebra a linha em vez de cortar o texto; Enter salva.
    return (
      <textarea
        key={`${item.id}-${campo}-${item[campo]}`}
        rows={1}
        className="campo-tabela block resize-none [field-sizing:content]"
        defaultValue={item[campo]}
        onBlur={(e) => aoSair(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
      />
    );
  }
  return (
    <input
      key={`${item.id}-${campo}-${item[campo]}`}
      className={`campo-tabela min-w-0 ${mono ? "font-mono text-xs" : ""}`}
      defaultValue={item[campo]}
      onBlur={(e) => aoSair(e.target.value)}
    />
  );
}

function CampoNumerico({ item, campo, salvar, moeda }: { item: Item; campo: CampoNumero; salvar: (ids: string[], m: Partial<Item>) => void; moeda?: boolean }) {
  const valor = Number(item[campo]);
  return (
    <input
      key={`${item.id}-${campo}-${valor}`}
      className="campo-tabela text-right tabular-nums"
      defaultValue={moeda ? valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : String(valor)}
      onBlur={(e) => {
        const v = lerValor(e.target.value);
        if (v === null) {
          e.target.value = moeda ? valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : String(valor);
          return;
        }
        if (v !== valor) salvar([item.id], { [campo]: v });
      }}
    />
  );
}
