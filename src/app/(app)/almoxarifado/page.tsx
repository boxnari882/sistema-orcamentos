"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bloqueio, Carregando } from "@/components/Carregando";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { NOME_EMPRESA, ROTULO_SEPARACAO, type Separacao } from "@/lib/tipos";

type Consulta = {
  pedido: string;
  cliente: string;
  dataPedido: string;
  vendedor: string;
  observacaoInterna: string;
  idSeparacao: string | null;
  existente: { id: string; situacao: string } | null;
};

export default function Almoxarifado() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState("");
  const [numero, setNumero] = useState("");
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [recentes, setRecentes] = useState<Separacao[]>([]);

  useEffect(() => {
    supabase()
      .from("separacoes")
      .select("*")
      .order("iniciada_em", { ascending: false })
      .limit(30)
      .then(({ data }) => setRecentes((data ?? []) as Separacao[]));
  }, []);

  async function consultar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setConsulta(null);
    setOcupado("Consultando o Tiny...");
    try {
      setConsulta(await api<Consulta>("/api/tiny/pv", { empresaId: Number(empresaId), numero }));
    } catch (e) {
      setErro((e as Error).message);
    }
    setOcupado("");
  }

  async function confirmar() {
    if (consulta?.existente) {
      const destino = `/almoxarifado/${consulta.existente.id}`;
      setConsulta(null);
      setNumero("");
      return router.push(destino);
    }
    setErro("");
    setOcupado("Carregando os itens do P.V no sistema...");
    try {
      const r = await api<{ id: string }>("/api/tiny/separacao", { empresaId: Number(empresaId), numero });
      // A página fica guardada ao navegar: limpa o estado antes de sair, para não voltar travada.
      setOcupado("");
      setConsulta(null);
      setNumero("");
      router.push(`/almoxarifado/${r.id}`);
    } catch (e) {
      setErro((e as Error).message);
      setOcupado("");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Almoxarifado</h1>
        <Link href="/almoxarifado/insumos" className="botao">Separação de insumos</Link>
        <Link href="/almoxarifado/estoque" className="botao-secundario">Consultar estoque</Link>
        <Link href="/almoxarifado/relatorio" className="botao-secundario">Relatórios</Link>
      </div>

      <form onSubmit={consultar} className="cartao flex flex-wrap items-end gap-3">
        <div>
          <label className="rotulo">Empresa</label>
          <div className="flex overflow-hidden rounded-md border border-slate-300">
            {[1, 2].map((id) => (
              <button
                type="button"
                key={id}
                className={`px-4 py-2 text-sm font-medium ${empresaId === String(id) ? "bg-blue-600 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
                onClick={() => {
                  setEmpresaId(String(id));
                  setConsulta(null);
                }}
              >
                {NOME_EMPRESA[id]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="rotulo">Número do P.V</label>
          <input className="campo w-40" inputMode="numeric" value={numero} onChange={(e) => { setNumero(e.target.value); setConsulta(null); }} />
        </div>
        <button className="botao" disabled={!empresaId || !numero.trim() || Boolean(ocupado)}>Buscar P.V</button>
      </form>

      {ocupado && (ocupado.startsWith("Carregando") ? <Bloqueio texto={ocupado} /> : <Carregando texto={ocupado} />)}

      {erro && <p className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">{erro}</p>}

      {consulta && (
        <div className="cartao space-y-3 border-blue-200">
          <h2 className="font-semibold">Confira o pedido antes de carregar</h2>
          <dl className="grid gap-2 text-sm md:grid-cols-4">
            <div><dt className="rotulo">P.V</dt><dd>{consulta.pedido} ({NOME_EMPRESA[Number(empresaId)]})</dd></div>
            <div><dt className="rotulo">Cliente</dt><dd>{consulta.cliente || "-"}</dd></div>
            <div><dt className="rotulo">Data</dt><dd>{consulta.dataPedido || "-"}</dd></div>
            <div><dt className="rotulo">Vendedor</dt><dd>{consulta.vendedor || "-"}</dd></div>
            <div className="md:col-span-4"><dt className="rotulo">Observação interna</dt><dd className="whitespace-pre-wrap">{consulta.observacaoInterna || "Não informada"}</dd></div>
          </dl>
          {!consulta.idSeparacao ? (
            <p className="text-sm text-red-600">O pedido foi encontrado, mas não tem separação no Tiny.</p>
          ) : (
            <div className="flex gap-2">
              <button className="botao" onClick={confirmar} disabled={Boolean(ocupado)}>
                {consulta.existente ? "Abrir separação já iniciada" : "Confirmar e iniciar separação"}
              </button>
              <button className="botao-secundario" onClick={() => setConsulta(null)}>Cancelar</button>
            </div>
          )}
        </div>
      )}

      <div className="cartao overflow-x-auto p-0">
        <h2 className="border-b px-3 py-2 text-sm font-semibold">Separações recentes</h2>
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">P.V</th><th className="px-3 py-2">Empresa</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Responsável</th><th className="px-3 py-2">Início</th><th className="px-3 py-2">Situação</th></tr>
          </thead>
          <tbody>
            {recentes.map((s) => (
              <tr key={s.id} className="border-b last:border-0 hover:bg-slate-50">
                <td className="px-3 py-2"><Link className="font-medium text-blue-700 hover:underline" href={`/almoxarifado/${s.id}`}>{s.numero_pv}</Link></td>
                <td className="px-3 py-2">{NOME_EMPRESA[s.empresa_id]}</td>
                <td className="px-3 py-2">{s.cliente}</td>
                <td className="px-3 py-2">{s.responsavel}</td>
                <td className="px-3 py-2">{new Date(s.iniciada_em).toLocaleString("pt-BR")}</td>
                <td className="px-3 py-2">{ROTULO_SEPARACAO[s.situacao]}</td>
              </tr>
            ))}
            {recentes.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Nenhuma separação ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
