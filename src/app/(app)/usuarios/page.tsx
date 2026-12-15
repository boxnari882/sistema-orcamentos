"use client";

import { useCallback, useEffect, useState } from "react";
import { useSessao } from "@/components/Sessao";
import { supabase } from "@/lib/supabase";

type Perfil = { id: string; nome: string; email: string; admin: boolean; criado_em: string };

export default function Usuarios() {
  const { sessao, perfil } = useSessao();
  const [lista, setLista] = useState<Perfil[]>([]);
  const [novo, setNovo] = useState({ nome: "", email: "", senha: "", admin: false });
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  const carregar = useCallback(() => {
    supabase().from("perfis").select("*").order("criado_em").then(({ data }) => setLista((data ?? []) as Perfil[]));
  }, []);
  useEffect(carregar, [carregar]);

  async function chamar(metodo: string, corpo: object) {
    setErro("");
    setMsg("");
    const r = await fetch("/api/usuarios", {
      method: metodo,
      headers: { "content-type": "application/json", authorization: `Bearer ${sessao.access_token}` },
      body: JSON.stringify(corpo),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setErro(j.erro ?? "Não foi possível concluir.");
      return false;
    }
    return true;
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (await chamar("POST", novo)) {
      setMsg(`Usuário ${novo.email} criado.`);
      setNovo({ nome: "", email: "", senha: "", admin: false });
      carregar();
    }
  }

  async function alternarAdmin(p: Perfil) {
    const { error } = await supabase().from("perfis").update({ admin: !p.admin }).eq("id", p.id);
    if (error) setErro(error.message);
    carregar();
  }

  if (perfil && !perfil.admin) {
    return <p className="cartao text-sm text-slate-600">Só administradores gerenciam usuários.</p>;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Usuários</h1>
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {msg && <p className="text-sm text-green-700">{msg}</p>}

      <div className="cartao overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Nome</th><th className="px-3 py-2">E-mail</th><th className="px-3 py-2">Administrador</th><th className="px-3 py-2"></th></tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="px-3 py-2">{p.nome}</td>
                <td className="px-3 py-2">{p.email}</td>
                <td className="px-3 py-2">
                  <input type="checkbox" checked={p.admin} disabled={p.id === sessao.user.id} onChange={() => alternarAdmin(p)} />
                </td>
                <td className="space-x-3 px-3 py-2 text-right">
                  <button
                    className="text-blue-700 hover:underline"
                    onClick={async () => {
                      const senha = prompt(`Nova senha para ${p.email} (mínimo 8 caracteres):`);
                      if (senha && (await chamar("PATCH", { id: p.id, senha }))) setMsg("Senha alterada.");
                    }}
                  >
                    Trocar senha
                  </button>
                  {p.id !== sessao.user.id && (
                    <button
                      className="text-red-600 hover:underline"
                      onClick={async () => {
                        if (confirm(`Remover ${p.email}?`) && (await chamar("DELETE", { id: p.id }))) {
                          setMsg("Usuário removido.");
                          carregar();
                        }
                      }}
                    >
                      Remover
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={criar} className="cartao grid gap-3 md:grid-cols-5">
        <h2 className="font-medium md:col-span-5">Novo usuário</h2>
        <input className="campo" placeholder="Nome" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
        <input className="campo" type="email" placeholder="E-mail" required value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} />
        <input className="campo" type="password" placeholder="Senha (mín. 8)" required minLength={8} value={novo.senha} onChange={(e) => setNovo({ ...novo, senha: e.target.value })} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={novo.admin} onChange={(e) => setNovo({ ...novo, admin: e.target.checked })} /> Administrador</label>
        <button className="botao">Criar usuário</button>
      </form>
    </div>
  );
}
