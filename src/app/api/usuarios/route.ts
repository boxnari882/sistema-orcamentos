import { exigirAdmin } from "@/lib/servidor/supabaseAdmin";

/** Cria um usuário (só administradores). */
export async function POST(request: Request) {
  const r = await exigirAdmin(request);
  if (r.erro) return r.erro;
  const { email, senha, nome, admin: ehAdmin } = await request.json();
  if (!email || !senha || String(senha).length < 8) {
    return Response.json({ erro: "Informe e-mail e uma senha com pelo menos 8 caracteres." }, { status: 400 });
  }
  const { data, error } = await r.admin.auth.admin.createUser({
    email: String(email).trim(),
    password: String(senha),
    email_confirm: true,
    user_metadata: { nome: String(nome ?? "").trim() },
  });
  if (error) return Response.json({ erro: error.message }, { status: 400 });
  if (ehAdmin) await r.admin.from("perfis").update({ admin: true }).eq("id", data.user.id);
  return Response.json({ id: data.user.id });
}

/** Troca a senha de um usuário (só administradores). */
export async function PATCH(request: Request) {
  const r = await exigirAdmin(request);
  if (r.erro) return r.erro;
  const { id, senha } = await request.json();
  if (!id || !senha || String(senha).length < 8) {
    return Response.json({ erro: "A senha precisa ter pelo menos 8 caracteres." }, { status: 400 });
  }
  const { error } = await r.admin.auth.admin.updateUserById(String(id), { password: String(senha) });
  if (error) return Response.json({ erro: error.message }, { status: 400 });
  return Response.json({ ok: true });
}

/** Remove um usuário (só administradores; ninguém remove a si mesmo). */
export async function DELETE(request: Request) {
  const r = await exigirAdmin(request);
  if (r.erro) return r.erro;
  const { id } = await request.json();
  if (id === r.usuario.id) return Response.json({ erro: "Você não pode remover o seu próprio usuário." }, { status: 400 });
  const { error } = await r.admin.auth.admin.deleteUser(String(id));
  if (error) return Response.json({ erro: error.message }, { status: 400 });
  return Response.json({ ok: true });
}
