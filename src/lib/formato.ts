const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function brl(valor: number | string | null | undefined): string {
  return moeda.format(Number(valor ?? 0));
}

export function normalizarPlaca(placa: string): string {
  return placa.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Mostra a placa no formato ABC-1D23. */
export function mostrarPlaca(placa: string | null | undefined): string {
  const p = normalizarPlaca(placa ?? "");
  return p.length === 7 ? `${p.slice(0, 3)}-${p.slice(3)}` : p;
}

export function diasDesde(data: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(data).getTime()) / 86_400_000));
}
