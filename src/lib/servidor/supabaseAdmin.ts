import "server-only";
import { createClient } from "@supabase/supabase-js";

function origemSupabase(url: string): string {
  try {
    return new URL(url.trim()).origin;
  } catch {
    return url.trim().replace(/\/+$/, "");
  }
}

/** Cliente com a chave secreta. Só roda no servidor (rotas /api). */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!url || !chave) throw new Error("Configure NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY na Vercel.");
  return createClient(origemSupabase(url), chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Confere o login de quem chamou e se é administrador. */
export async function exigirAdmin(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return { erro: Response.json({ erro: "Faça login." }, { status: 401 }) };
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return { erro: Response.json({ erro: "Sessão inválida." }, { status: 401 }) };
  const { data: perfil } = await admin.from("perfis").select("admin").eq("id", data.user.id).single();
  if (!perfil?.admin) return { erro: Response.json({ erro: "Só administradores podem gerenciar usuários." }, { status: 403 }) };
  return { admin, usuario: data.user };
}
