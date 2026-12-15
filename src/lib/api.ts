"use client";

import { supabase } from "./supabase";

/** Chama uma rota /api do próprio sistema com o login atual. */
export async function api<T = Record<string, unknown>>(rota: string, corpo: object): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const r = await fetch(rota, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({ erro: `Erro ${r.status} no servidor.` }));
  if (!r.ok) throw new Error(j.erro ?? `Erro ${r.status}`);
  return j as T;
}
