/**
 * Leitura da tabela de peças copiada do Cilia (ou do Excel).
 *
 * Formato principal (7 colunas, separadas por tabulação):
 *   QTD | CÓDIGO | TÍTULO | FORNECIMENTO | PREÇO | DESCONTO | PREÇO LÍQUIDO
 * Também aceita o formato antigo da planilha (6 colunas, sem DESCONTO).
 */

export type LinhaCilia = {
  linha: number;
  qtd: number;
  codigo: string;
  titulo: string;
  fornecimento: string;
  precoOriginal: number;
  desconto: number;
  precoLiquido: number;
};

export type ErroCilia = { linha: number; texto: string; motivo: string };

export type ResultadoCilia = { itens: LinhaCilia[]; erros: ErroCilia[] };

/**
 * Converte valores como "R$ 1.205,49", "R$ 580,00 ↓", o tachado "R̶$̶ ̶2̶.̶0̶5̶6̶,̶5̶8̶",
 * "-" ou 1205.49 em número. Devolve null quando não há número.
 */
export function lerValor(bruto: unknown): number | null {
  if (typeof bruto === "number") return Number.isFinite(bruto) ? bruto : null;
  if (bruto === null || bruto === undefined) return null;
  let s = String(bruto)
    .replace(/[̀-ͯ]/g, "") // marcas combinantes (tachado U+0336 etc.)
    .replace(/[↓↑]/g, "")
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (s === "" || s === "-" || s === "—") return null;
  const negativo = s.startsWith("-");
  s = s.replace(/^-/, "");
  if (s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return negativo ? -n : n;
}

function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .trim();
}

function ehCabecalho(colunas: string[]): boolean {
  const c = colunas.map(normalizar);
  return c.includes("CODIGO") || c.includes("TITULO") || c[0] === "QTD";
}

export function lerTabelaCilia(texto: string): ResultadoCilia {
  const itens: LinhaCilia[] = [];
  const erros: ErroCilia[] = [];

  const linhas = texto.replace(/\r\n?/g, "\n").split("\n");

  linhas.forEach((original, i) => {
    const numero = i + 1;
    if (original.trim() === "") return;

    const separador = original.includes("\t") ? "\t" : original.includes(";") ? ";" : null;
    if (!separador) {
      erros.push({ linha: numero, texto: original, motivo: "Linha sem colunas (use a tabela copiada, separada por tabulação)." });
      return;
    }

    const colunas = original.split(separador).map((c) => c.trim());
    if (ehCabecalho(colunas)) return;

    if (colunas.length < 6) {
      erros.push({ linha: numero, texto: original, motivo: `Esperava 7 colunas, encontrei ${colunas.length}.` });
      return;
    }

    const [qtdTxt, codigo, titulo, fornecimento, precoTxt] = colunas;
    const temDesconto = colunas.length >= 7;
    const descontoTxt = temDesconto ? colunas[5] : "";
    const liquidoTxt = temDesconto ? colunas[6] : colunas[5];

    const qtd = lerValor(qtdTxt);
    const precoOriginal = lerValor(precoTxt);
    const precoLiquido = lerValor(liquidoTxt);
    const desconto = lerValor(descontoTxt) ?? 0;

    const motivos: string[] = [];
    if (qtd === null || qtd <= 0) motivos.push("quantidade inválida");
    if (!titulo) motivos.push("título vazio");
    if (precoOriginal === null && precoLiquido === null) motivos.push("preço inválido");

    if (motivos.length) {
      erros.push({ linha: numero, texto: original, motivo: motivos.join(", ") });
      return;
    }

    itens.push({
      linha: numero,
      qtd: qtd as number,
      codigo,
      titulo,
      fornecimento,
      precoOriginal: precoOriginal ?? (precoLiquido as number),
      desconto,
      precoLiquido: precoLiquido ?? (precoOriginal as number),
    });
  });

  return { itens, erros };
}
