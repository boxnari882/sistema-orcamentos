import type { CellValue, Workbook } from "exceljs";

/** Converte o valor de uma célula do ExcelJS em texto ou número. */
export function valorCelula(v: CellValue): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string" || typeof v === "boolean") return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("result" in v) return valorCelula(v.result as CellValue);
    if ("text" in v) return String(v.text);
    if ("error" in v) return null;
  }
  return String(v);
}

/** Todas as abas como listas de linhas (a partir da linha 1). */
export function abasDoArquivo(wb: Workbook): { nome: string; linhas: unknown[][] }[] {
  return wb.worksheets.map((ws) => {
    const linhas: unknown[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const valores = row.values as CellValue[]; // índice 1 = coluna A
      linhas[n - 1] = valores.slice(1).map(valorCelula);
    });
    return { nome: ws.name, linhas: Array.from(linhas, (l) => l ?? []) };
  });
}
