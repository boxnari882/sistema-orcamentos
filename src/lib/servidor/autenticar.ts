import "server-only";
import { supabaseAdmin } from "./supabaseAdmin";

/** Confere o login de quem chamou a rota (qualquer usuário cadastrado). */
export async function exigirLogin(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return { erro: Response.json({ erro: "Faça login." }, { status: 401 }) };
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return { erro: Response.json({ erro: "Sessão inválida. Entre de novo." }, { status: 401 }) };
  return { admin, usuario: data.user };
}

export function respostaErro(e: unknown, status = 400) {
  const msg = e instanceof Error ? e.message : (e as { message?: string })?.message ?? String(e);
  return Response.json({ erro: msg }, { status });
}
