import { normalizarPlaca } from "./formato";

/**
 * Encontra placas (antigas ABC-1234 e Mercosul ABC1D23) em um texto livre,
 * como o campo Observações do pedido no Tiny. Devolve as placas sem traço, sem repetir.
 */
export function placasNoTexto(texto: string | null | undefined): string[] {
  const achadas = new Set<string>();
  const re = /(?<![A-Z0-9])([A-Z]{3})[\s.-]?(\d[A-Z0-9]\d{2})(?![A-Z0-9])/g;
  for (const m of String(texto ?? "").toUpperCase().matchAll(re)) achadas.add(normalizarPlaca(m[1] + m[2]));
  return [...achadas];
}
