"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [entrando, setEntrando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setEntrando(true);
    let error: { message: string } | null = null;
    try {
      ({ error } = await supabase().auth.signInWithPassword({ email: email.trim(), password: senha }));
    } catch (e) {
      error = { message: e instanceof Error ? e.message : String(e) };
    }
    setEntrando(false);
    if (error) {
      const m = error.message.toLowerCase();
      if (m.includes("invalid login credentials")) setErro("E-mail ou senha incorretos.");
      else if (m.includes("email not confirmed")) setErro("Usuário não confirmado. No Supabase, confirme o usuário em Authentication → Users.");
      else if (m.includes("invalid api key") || m.includes("fetch")) setErro(`Falha ao falar com o Supabase. Confira as chaves na Vercel. (${error.message})`);
      else setErro(error.message);
      return;
    }
    router.replace("/orcamentos");
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <form onSubmit={entrar} className="cartao w-full max-w-sm space-y-4">
        <div>
          <h1 className="text-lg font-semibold">Orçamentos e Separação</h1>
          <p className="text-sm text-slate-500">Entre com o seu e-mail e senha.</p>
        </div>
        <div>
          <label className="rotulo" htmlFor="email">E-mail</label>
          <input id="email" type="email" className="campo" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </div>
        <div>
          <label className="rotulo" htmlFor="senha">Senha</label>
          <input id="senha" type="password" className="campo" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </div>
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        <button className="botao w-full" disabled={entrando}>{entrando ? "Entrando..." : "Entrar"}</button>
      </form>
    </main>
  );
}
