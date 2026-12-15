/**
 * Conversão das abas da planilha antiga (CONTROLE ORÇAMENTOS 2.0.xlsx)
 * para orçamentos do sistema. Cada aba = um orçamento.
 *
 * Colunas: A QTD | B CÓDIGO | C TÍTULO | D FORNECIMENTO | E PREÇO ORIGINAL |
 *          F PREÇO LÍQUIDO | G SKU | H P.V | I SITUAÇÃO | J (vazia) | K... preço por fornecedor
 */
import { lerValor } from "./cilia";
import { normalizarPlaca } from "./formato";
import { SITUACOES, type Situacao } from "./tipos";

export type ItemPlanilha = {
  qtd: number;
  codigo: string;
  titulo: string;
  fornecimento: string;
  precoOriginal: number;
  precoLiquido: number;
  sku: string;
  pv: string;
  situacao: Situacao;
  cotacoes: { fornecedor: string; preco: number }[];
};

export type AbaPlanilha = {
  aba: string;
  numero: string;
  modelo: string;
  placa: string;
  empresaId: number;
  itens: ItemPlanilha[];
};

const PLACA = /([A-Z]{3})-?(\d[A-Z0-9]\d{2})/;

/** "CIL1454 SC P360  FQQ-1G73 (B&B)" → número, modelo, placa e empresa provável. */
export function lerNomeAba(nome: string) {
  const limpo = nome.replace(/\s+/g, " ").trim();
  const numero = limpo.split(" ")[0].toUpperCase();
  const resto = limpo.slice(numero.length).trim();
  const m = resto.toUpperCase().match(PLACA);
  const placa = m ? normalizarPlaca(m[0]) : "";
  const modelo = (m ? resto.slice(0, m.index) : resto.replace(/\(.*\)/, "")).trim();
  const empresaId = /B&B/i.test(limpo) ? 2 : 1;
  return { numero, modelo, placa, empresaId };
}

export function lerSituacao(valor: unknown): Situacao {
  const s = String(valor ?? "").trim().toUpperCase();
  if (s === "ENTREGUE") return "SEPARADO";
  return (SITUACOES as readonly string[]).includes(s) ? (s as Situacao) : "PEDIR";
}

function texto(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  return String(v).trim();
}

/** linhas = valores já convertidos para texto/número, linha 0 = cabeçalho. */
export function lerAba(nome: string, linhas: unknown[][]): AbaPlanilha {
  const cab = linhas[0] ?? [];
  const fornecedores: { col: number; nome: string }[] = [];
  for (let c = 10; c < cab.length; c++) {
    const n = texto(cab[c]).toUpperCase();
    if (n) fornecedores.push({ col: c, nome: n });
  }

  const itens: ItemPlanilha[] = [];
  for (const l of linhas.slice(1)) {
    const titulo = texto(l[2]);
    if (!titulo) continue;
    const original = lerValor(l[4]);
    const liquido = lerValor(l[5]);
    const cotacoes = fornecedores
      .map((f) => ({ fornecedor: f.nome, preco: lerValor(l[f.col]) }))
      .filter((c): c is { fornecedor: string; preco: number } => c.preco !== null && c.preco > 0);
    itens.push({
      qtd: lerValor(l[0]) ?? 1,
      codigo: texto(l[1]),
      titulo,
      fornecimento: texto(l[3]),
      precoOriginal: original ?? liquido ?? 0,
      precoLiquido: liquido ?? original ?? 0,
      sku: texto(l[6]),
      pv: texto(l[7]),
      situacao: lerSituacao(l[8]),
      cotacoes,
    });
  }

  return { aba: nome, ...lerNomeAba(nome), itens };
}
