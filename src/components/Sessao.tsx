"use client";

import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Perfil = { id: string; nome: string; email: string; admin: boolean };

const ContextoSessao = createContext<{ sessao: Session; perfil: Perfil | null } | null>(null);

export function useSessao() {
  const c = useContext(ContextoSessao);
  if (!c) throw new Error("useSessao fora da área logada");
  return c;
}

const MENU = [
  { href: "/orcamentos", rotulo: "Orçamentos" },
  { href: "/almoxarifado", rotulo: "Almoxarifado" },
  { href: "/dashboard", rotulo: "Dashboard" },
  { href: "/veiculos", rotulo: "Veículos" },
  { href: "/importar", rotulo: "Importar planilha" },
  { href: "/usuarios", rotulo: "Usuários" },
];

/** Protege as telas: sem login, manda para /login. */
export function AreaLogada({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const caminho = usePathname();
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (sessao === null) router.replace("/login");
    if (!sessao) return;
    supabase()
      .from("perfis")
      .select("id, nome, email, admin")
      .eq("id", sessao.user.id)
      .single()
      .then(({ data }) => setPerfil(data));
  }, [sessao, router]);

  if (!sessao) {
    return <div className="flex flex-1 items-center justify-center text-sm text-slate-500">Carregando...</div>;
  }

  return (
    <ContextoSessao.Provider value={{ sessao, perfil }}>
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <Link href="/orcamentos" className="font-semibold text-slate-900">Orçamentos e Separação</Link>
          <button className="ml-auto text-sm md:hidden" onClick={() => setMenuAberto((v) => !v)}>Menu</button>
          <nav className={`${menuAberto ? "flex" : "hidden"} absolute left-0 right-0 top-12 z-20 flex-col border-b bg-white p-2 md:static md:flex md:flex-row md:border-0 md:p-0`}>
            {MENU.map((m) => (
              <Link
                key={m.href}
                href={m.href}
                onClick={() => setMenuAberto(false)}
                className={`rounded-md px-3 py-2 text-sm ${caminho.startsWith(m.href) ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {m.rotulo}
              </Link>
            ))}
          </nav>
          <div className="hidden items-center gap-3 text-sm md:ml-auto md:flex">
            <span className="text-slate-500">{perfil?.nome ?? sessao.user.email}</span>
            <button className="text-slate-600 hover:text-slate-900" onClick={() => supabase().auth.signOut()}>Sair</button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 p-4">{children}</main>
    </ContextoSessao.Provider>
  );
}
