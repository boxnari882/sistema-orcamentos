import "server-only";

/**
 * Cliente da API v2 do Tiny (Olist ERP). Um token por empresa, guardado nas
 * variáveis de ambiente da Vercel: TINY_TOKEN_JR (empresa 1) e TINY_TOKEN_BB (empresa 2).
 */

const BASE = "https://api.tiny.com.br/api2/";

export class ErroTiny extends Error {
  constructor(
    message: string,
    public codigo?: number,
  ) {
    super(message);
  }
}

function token(empresaId: number): string {
  const t = empresaId === 1 ? process.env.TINY_TOKEN_JR : empresaId === 2 ? process.env.TINY_TOKEN_BB : undefined;
  if (!t) throw new ErroTiny(`Token do Tiny da ${empresaId === 1 ? "JR (TINY_TOKEN_JR)" : "B&B (TINY_TOKEN_BB)"} não configurado na Vercel.`);
  return t;
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Retorno = { status: string; codigo_erro?: string | number; erros?: { erro: string }[] | { erro: string } } & Record<string, unknown>;

/** Chama um método da API v2 e devolve o objeto `retorno`. Tenta de novo uma vez se o Tiny pedir para esperar. */
export async function tiny(empresaId: number, metodo: string, params: Record<string, string> = {}): Promise<Retorno> {
  const corpo = new URLSearchParams({ token: token(empresaId), formato: "JSON", ...params });
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const resp = await fetch(BASE + metodo, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: corpo,
      cache: "no-store",
    });
    if (resp.status === 429 && tentativa === 0) {
      await espera(3000);
      continue;
    }
    const texto = await resp.text();
    let json: { retorno?: Retorno };
    try {
      json = JSON.parse(texto);
    } catch {
      throw new ErroTiny(`Resposta inesperada do Tiny (${resp.status}).`);
    }
    const r = json.retorno;
    if (!r) throw new ErroTiny("Resposta do Tiny sem retorno.");
    if (r.status === "OK") return r;
    const codigo = Number(r.codigo_erro);
    // 6 = muitas requisições: espera e tenta de novo uma vez.
    if (codigo === 6 && tentativa === 0) {
      await espera(5000);
      continue;
    }
    const erros = Array.isArray(r.erros) ? r.erros : r.erros ? [r.erros] : [];
    throw new ErroTiny(erros.map((e) => e.erro).join("; ") || `Erro do Tiny (código ${codigo}).`, codigo);
  }
  throw new ErroTiny("O Tiny está limitando as chamadas. Tente de novo em 1 minuto.", 6);
}

/* ------------------------------------------------------------------ */
/* Pedidos e separações                                                */
/* ------------------------------------------------------------------ */

export type PedidoTiny = {
  id: string;
  numero: string;
  data_pedido?: string;
  nome?: string;
  cliente?: { nome?: string };
  obs_interna?: string;
  nome_vendedor?: string;
  itens?: ({ item?: { codigo?: string; descricao?: string; quantidade?: string | number; id_produto?: string } } | { codigo?: string; descricao?: string; quantidade?: string | number; id_produto?: string })[];
};

/** Itens do pedido de venda, no formato dos itens da separação. */
export function itensDoPedido(p: PedidoTiny) {
  return (p.itens ?? []).map((x) => {
    const i = ("item" in x && x.item ? x.item : x) as { codigo?: string; descricao?: string; quantidade?: string | number; id_produto?: string };
    return { codigo: i.codigo, descricao: i.descricao, quantidade: i.quantidade, idProduto: i.id_produto ? String(i.id_produto) : undefined };
  });
}

export async function buscarPedidoPorNumero(empresaId: number, numero: string): Promise<PedidoTiny> {
  const r = await tiny(empresaId, "pedidos.pesquisa.php", { numero });
  const lista = ((r.pedidos as { pedido: PedidoTiny }[]) ?? []).map((p) => p.pedido ?? (p as unknown as PedidoTiny));
  const achado = lista.find((p) => String(p.numero).trim() === numero.trim());
  if (!achado) throw new ErroTiny(`P.V ${numero} não encontrado no Tiny desta empresa.`);
  const completo = await tiny(empresaId, "pedido.obter.php", { id: String(achado.id) });
  return completo.pedido as PedidoTiny;
}

export function nomeCliente(p: PedidoTiny): string {
  return p.nome || p.cliente?.nome || "";
}

type SeparacaoResumo = { id: string; numero?: string; idOrigem?: string; situacao?: string; destinatario?: string };

export function dataTiny(d: Date) {
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/** Procura a separação do pedido (mesma lógica do script do Google Sheets). */
export async function localizarSeparacao(empresaId: number, pedido: PedidoTiny): Promise<SeparacaoResumo | null> {
  const numero = String(pedido.numero).trim();
  const id = String(pedido.id).trim();
  const [d, m, a] = String(pedido.data_pedido ?? "").split("/").map(Number);
  const inicio = a ? new Date(a, m - 1, d) : new Date(Date.now() - 180 * 86_400_000);
  inicio.setDate(inicio.getDate() - 7);

  for (const comPeriodo of [true, false]) {
    let pagina = 1;
    let paginas = 1;
    while (pagina <= paginas && pagina <= 20) {
      const params: Record<string, string> = { pagina: String(pagina) };
      if (comPeriodo) {
        params.dataInicial = dataTiny(inicio);
        params.dataFinal = dataTiny(new Date());
      }
      let r: Retorno;
      try {
        r = await tiny(empresaId, "separacao.pesquisa.php", params);
      } catch (e) {
        if (e instanceof ErroTiny && e.codigo === 20) break; // nenhum registro
        throw e;
      }
      paginas = Number(r.numero_paginas) || 1;
      const seps = ((r.separacoes as SeparacaoResumo[]) ?? []).map((s) => (s as { separacao?: SeparacaoResumo }).separacao ?? s);
      const achada = seps.find((s) => String(s.numero ?? "").trim() === numero || (id && String(s.idOrigem ?? "").trim() === id));
      if (achada) return achada;
      pagina++;
    }
  }
  return null;
}

export type ItemSeparacaoTiny = { idProduto?: string; codigo?: string; descricao?: string; quantidade?: string | number; localizacao?: string };

export async function obterSeparacao(empresaId: number, idSeparacao: string) {
  const r = await tiny(empresaId, "separacao.obter.php", { idSeparacao });
  const s = r.separacao as { numero?: string; destinatario?: string; situacao?: string; itens?: (ItemSeparacaoTiny | { item: ItemSeparacaoTiny })[] };
  const itens = (s.itens ?? []).map((i) => ("item" in i ? i.item : i));
  return { ...s, itens };
}

/** 1 aguardando, 2 separada, 3 embalada, 4 em separação. */
export async function alterarSituacaoSeparacao(empresaId: number, idSeparacao: string, situacao: 1 | 2 | 3 | 4) {
  await tiny(empresaId, "separacao.alterar.situacao.php", { idSeparacao, situacao: String(situacao) });
}

/* ------------------------------------------------------------------ */
/* Produtos e estoque                                                  */
/* ------------------------------------------------------------------ */

type ProdutoTiny = {
  id: string;
  codigo?: string;
  nome?: string;
  anexos?: ({ anexo?: string } | string)[];
  imagens_externas?: ({ imagem_externa?: { url?: string } } | { url?: string })[];
};

export async function pesquisarProdutos(empresaId: number, pesquisa: string) {
  try {
    const r = await tiny(empresaId, "produtos.pesquisa.php", { pesquisa });
    return ((r.produtos as { produto: ProdutoTiny }[]) ?? []).map((p) => p.produto ?? (p as unknown as ProdutoTiny));
  } catch (e) {
    if (e instanceof ErroTiny && e.codigo === 20) return [];
    throw e;
  }
}

export async function idDoProduto(empresaId: number, codigo: string): Promise<string> {
  const lista = await pesquisarProdutos(empresaId, codigo);
  const exato = lista.find((p) => String(p.codigo ?? "").trim().toUpperCase() === codigo.trim().toUpperCase());
  if (!exato) throw new ErroTiny(`Produto com código ${codigo} não encontrado no Tiny.`);
  return String(exato.id);
}

/** Nome, unidade e primeira imagem do cadastro do produto (anexos ou imagens externas). */
export async function obterProduto(empresaId: number, idProduto: string) {
  const r = await tiny(empresaId, "produto.obter.php", { id: idProduto });
  const p = r.produto as ProdutoTiny & { unidade?: string };
  let imagem = "";
  for (const a of p.anexos ?? []) {
    const url = typeof a === "string" ? a : a.anexo;
    if (url) {
      imagem = url;
      break;
    }
  }
  if (!imagem) {
    for (const i of p.imagens_externas ?? []) {
      const url = "imagem_externa" in i ? i.imagem_externa?.url : (i as { url?: string }).url;
      if (url) {
        imagem = url;
        break;
      }
    }
  }
  return { id: String(p.id), codigo: p.codigo ?? "", nome: p.nome ?? "", unidade: p.unidade ?? "", imagem };
}

export async function imagemDoProduto(empresaId: number, idProduto: string): Promise<string> {
  return (await obterProduto(empresaId, idProduto)).imagem;
}

export type SaldoDeposito = { nome: string; saldo: number; desconsiderar: boolean };

export async function estoqueDoProduto(empresaId: number, idProduto: string) {
  const r = await tiny(empresaId, "produto.obter.estoque.php", { id: idProduto });
  const p = r.produto as { saldo?: string | number; saldoReservado?: string | number; depositos?: { deposito: { nome: string; saldo: string | number; desconsiderar?: string } }[] };
  return {
    saldo: Number(p.saldo ?? 0),
    reservado: Number(p.saldoReservado ?? 0),
    depositos: (p.depositos ?? []).map(({ deposito: d }) => ({ nome: d.nome, saldo: Number(d.saldo ?? 0), desconsiderar: d.desconsiderar === "S" })),
  };
}

/** Lança entrada (E) ou saída (S) de estoque em um depósito. */
export async function lancarEstoque(
  empresaId: number,
  mov: { idProduto: string; tipo: "E" | "S"; quantidade: number; deposito: string; observacoes: string },
) {
  const estoque = {
    estoque: {
      idProduto: Number(mov.idProduto),
      tipo: mov.tipo,
      quantidade: mov.quantidade.toFixed(3),
      deposito: mov.deposito,
      observacoes: mov.observacoes.slice(0, 100),
    },
  };
  const r = await tiny(empresaId, "produto.atualizar.estoque.php", { estoque: JSON.stringify(estoque) });
  const registros = (r.registros as { registro: { id?: string | number; saldoEstoque?: string | number } }[] | { registro: { id?: string | number; saldoEstoque?: string | number } }) ?? [];
  const reg = Array.isArray(registros) ? registros[0]?.registro : registros.registro;
  return { tinyId: String(reg?.id ?? ""), saldo: reg?.saldoEstoque !== undefined ? Number(reg.saldoEstoque) : null };
}

/** Saldo de um depósito pelo nome (sem diferenciar maiúsculas). null se o produto não tem esse depósito. */
export function saldoNoDeposito(est: { depositos: SaldoDeposito[] }, deposito: string): number | null {
  const d = est.depositos.find((x) => x.nome.trim().toLowerCase() === deposito.trim().toLowerCase());
  return d ? d.saldo : null;
}

/* ------------------------------------------------------------------ */
/* Pedidos por período (busca pela placa)                              */
/* ------------------------------------------------------------------ */

export type PedidoResumo = { id: string; numero: string; data_pedido?: string; nome?: string; situacao?: string };

/** Lista os pedidos de venda criados no período (dd/mm/aaaa), 100 por página. */
export async function listarPedidos(empresaId: number, dataInicial: string, dataFinal: string, maxPaginas = 10): Promise<PedidoResumo[]> {
  const todos: PedidoResumo[] = [];
  let paginas = 1;
  for (let pagina = 1; pagina <= paginas && pagina <= maxPaginas; pagina++) {
    let r: Retorno;
    try {
      r = await tiny(empresaId, "pedidos.pesquisa.php", { dataInicial, dataFinal, pagina: String(pagina) });
    } catch (e) {
      if (e instanceof ErroTiny && e.codigo === 20) break; // nenhum pedido
      throw e;
    }
    paginas = Number(r.numero_paginas) || 1;
    todos.push(...((r.pedidos as { pedido: PedidoResumo }[]) ?? []).map((p) => p.pedido ?? (p as unknown as PedidoResumo)));
  }
  return todos;
}

/** Observações do pedido (campo "Observações"; inclui as internas). */
export async function observacoesDoPedido(empresaId: number, idPedido: string): Promise<string> {
  const r = await tiny(empresaId, "pedido.obter.php", { id: idPedido });
  const p = r.pedido as { obs?: string; obs_interna?: string };
  return [p?.obs, p?.obs_interna].filter(Boolean).join("\n");
}

export function dataTinyParaIso(d: string | undefined): string | null {
  const [dia, mes, ano] = String(d ?? "").split("/").map(Number);
  return ano ? `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}` : null;
}
