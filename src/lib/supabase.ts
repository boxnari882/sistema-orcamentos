"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cliente: SupabaseClient | null = null;

/** Cliente do Supabase usado nas telas (sessão guardada no navegador). */
export function supabase(): SupabaseClient {
  if (!cliente) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !chave) {
      throw new Error(
        "Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (veja o README).",
      );
    }
    cliente = createClient(origemSupabase(url), chave);
  }
  return cliente;
}

/** Aceita a URL com ou sem caminho (ex.: ".../rest/v1/") e usa só o endereço do projeto. */
export function origemSupabase(url: string): string {
  try {
    return new URL(url.trim()).origin;
  } catch {
    return url.trim().replace(/\/+$/, "");
  }
}
