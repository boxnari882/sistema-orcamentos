"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bloqueio, Carregando } from "@/components/Carregando";
import { api } from "@/lib/api";
import { mostrarPlaca, normalizarPlaca } from "@/lib/formato";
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

type PvDaPlaca = {
  pv: string;
  empresaId: number;
  orcamento: string;
  modelo: string;
  itens: number;
  semEmpresa?: boolean;
  /** Achado nas observações do pedido no Tiny. */
  noTiny?: boolean;
  cliente?: string;
  data?: string | null;
};

type RespostaPlaca = {
  pedidos: { empresa_id: number; numero: string; data_pedido: string | null; cliente: string; situacao: string }[];
  pendentes: number;
  total: number;
  avisos: string[];
  dias: number;
};

export default function Almoxarifado() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState("");
  const [numero, setNumero] = useState("");
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [recentes, setRecentes] = useState<Separacao[]>([]);
  const [placa, setPlaca] = useState("");
  const [pvsDaPlaca, setPvsDaPlaca] = useState<PvDaPlaca[] | null>(null);
  const buscaAtual = useRef(0);
  const [buscaTiny, setBuscaTiny] = useState<{ placa: string; texto: string; fim: boolean; aviso: string } | null>(null);

  /**
   * Procura os P.Vs da placa (com ou sem "-"): nos orçamentos do veículo e
   * no campo Observações dos pedidos de venda do Tiny das duas empresas.
   */
  async function buscarPorPlaca(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const p = normalizarPlaca(placa);
    if (p.length < 7) return setErro("Digite a placa completa (ex.: ABC-1D23 ou ABC1D23).");
    const sb = supabase();
    const minhaBusca = ++buscaAtual.current;
    const mapa = new Map<string, PvDaPlaca>();
    const mostrar = () => minhaBusca === buscaAtual.current && setPvsDaPlaca([...mapa.values()].sort((a, b) => b.pv.localeCompare(a.pv, "pt-BR", { numeric: true }) || a.empresaId - b.empresaId));

    // 1. Orçamentos do veículo.
    const { data: v } = await sb.from("veiculos").select("id, modelo").eq("placa", p).maybeSingle();
    if (v) {
      const { data: orcs } = await sb.from("orcamentos").select("id, numero, empresa_id, ambas_empresas").eq("veiculo_id", v.id);
      const ids = (orcs ?? []).map((o) => o.id);
      const { data: itens } = ids.length
        ? await sb.from("itens_orcamento").select("orcamento_id, pv, pv_empresa_id").in("orcamento_id", ids).neq("pv", "")
        : { data: [] as { orcamento_id: string; pv: string; pv_empresa_id: number | null }[] };
      for (const i of itens ?? []) {
        const o = (orcs ?? []).find((x) => x.id === i.orcamento_id)!;
        // Orçamento das duas empresas: usa a empresa informada no item; sem ela, mostra o P.V nas duas.
        const empresas: number[] = o.ambas_empresas ? (i.pv_empresa_id ? [i.pv_empresa_id] : [1, 2]) : [o.empresa_id];
        for (const pv of String(i.pv).split(/[\s,;/]+/).filter(Boolean)) {
          for (const empresaId of empresas) {
            const chave = `${empresaId}-${pv}`;
            const atual = mapa.get(chave) ?? { pv, empresaId, orcamento: o.numero, modelo: v.modelo, itens: 0, semEmpresa: empresas.length > 1 };
            if (!atual.orcamento.split(", ").includes(o.numero)) atual.orcamento += `, ${o.numero}`;
            atual.itens++;
            mapa.set(chave, atual);
          }
        }
      }
    }
    mostrar();

    // 2. Observações dos pedidos no Tiny (a primeira busca lê todos os pedidos do período; as próximas são rápidas).
    setBuscaTiny({ placa: p, texto: "Procurando a placa nas observações dos pedidos do Tiny...", fim: false, aviso: "" });
    try {
      for (let n = 0; n < 40; n++) {
        const r = await api<RespostaPlaca>("/api/tiny/placa", { placa: p, listar: n === 0 });
        if (minhaBusca !== buscaAtual.current) return; // outra busca começou
        for (const x of r.pedidos) {
          const chave = `${x.empresa_id}-${x.numero}`;
          const atual = mapa.get(chave) ?? { pv: x.numero, empresaId: x.empresa_id, orcamento: "", modelo: v?.modelo ?? "", itens: 0 };
          mapa.set(chave, { ...atual, noTiny: true, semEmpresa: false, cliente: x.cliente, data: x.data_pedido });
        }
        // Um P.V achado no Tiny confirma a empresa: tira a duplicata "(confirmar)" da outra.
        for (const [chave, item] of mapa) {
          if (item.semEmpresa && [...mapa.values()].some((o) => o.pv === item.pv && o.noTiny && o.empresaId !== item.empresaId)) mapa.delete(chave);
        }
        mostrar();
        const lidos = Math.max(0, r.total - r.pendentes);
        const aviso = r.avisos.join(" ");
        if (r.pendentes <= 0) {
          setBuscaTiny({ placa: p, texto: `Pedidos do Tiny dos últimos ${r.dias} dias verificados (${r.total}).`, fim: true, aviso });
          break;
        }
        setBuscaTiny({ placa: p, texto: `Procurando a placa nas observações dos pedidos do Tiny... ${lidos} de ${r.total} lidos (só na primeira vez demora).`, fim: false, aviso });
      }
    } catch (err) {
      setBuscaTiny({ placa: p, texto: "", fim: true, aviso: `Busca no Tiny: ${(err as Error).message}` });
    }
  }

  async function escolherPv(item: PvDaPlaca) {
    setEmpresaId(String(item.empresaId));
    setNumero(item.pv);
    setConsulta(null);
    setErro("");
    setOcupado("Consultando o Tiny...");
    try {
      setConsulta(await api<Consulta>("/api/tiny/pv", { empresaId: item.empresaId, numero: item.pv }));
    } catch (e) {
      setErro((e as Error).message);
    }
    setOcupado("");
  }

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
    setErro("");
    // Já importado: atualiza com o que mudou no Tiny (itens novos, quantidades).
    setOcupado(consulta?.existente ? "Carregando as alterações do P.V no Tiny..." : "Carregando os itens do P.V no sistema...");
    try {
      const r = await api<{ id: string; jaExistia?: boolean; adicionados?: number; alterados?: number; removidos?: number; conferir?: string[] }>("/api/tiny/separacao", { empresaId: Number(empresaId), numero });
      if (r.jaExistia) sessionStorage.setItem(`sincronizacao-${r.id}`, JSON.stringify(r));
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

      <form onSubmit={buscarPorPlaca} className="cartao space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="rotulo">Buscar P.V pela placa</label>
            <input className="campo w-40 font-mono uppercase" placeholder="ABC-1D23" value={placa} onChange={(e) => { setPlaca(e.target.value); setPvsDaPlaca(null); }} />
          </div>
          <button className="botao-secundario" disabled={normalizarPlaca(placa).length < 7}>Buscar pela placa</button>
        </div>
        {buscaTiny && buscaTiny.placa === normalizarPlaca(placa) && (
          <>
            {!buscaTiny.fim && <Carregando texto={buscaTiny.texto} />}
            {buscaTiny.fim && buscaTiny.texto && <p className="text-xs text-slate-500">{buscaTiny.texto}</p>}
            {buscaTiny.aviso && <p className="text-xs text-amber-700">{buscaTiny.aviso}</p>}
          </>
        )}
        {pvsDaPlaca && pvsDaPlaca.length === 0 && buscaTiny?.fim && (
          <p className="text-sm text-slate-500">Nenhum P.V encontrado para a placa {mostrarPlaca(placa)}, nem nos orçamentos nem nas observações dos pedidos do Tiny.</p>
        )}
        {pvsDaPlaca && pvsDaPlaca.length > 0 && (
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs uppercase text-slate-500">
              <tr><th className="py-1">P.V</th><th className="py-1">Empresa</th><th className="py-1">Onde foi achado</th><th className="py-1">Cliente / veículo</th><th className="py-1 text-right">Itens no orçamento</th><th></th></tr>
            </thead>
            <tbody>
              {pvsDaPlaca.map((p) => (
                <tr key={`${p.empresaId}-${p.pv}`} className="border-b last:border-0">
                  <td className="py-1 font-medium">{p.pv}</td>
                  <td className="py-1">
                    {NOME_EMPRESA[p.empresaId]}
                    {p.semEmpresa && <span className="ml-1 text-xs text-amber-700" title="O orçamento é das duas empresas e o item não diz de qual é este P.V">(confirmar)</span>}
                  </td>
                  <td className="py-1">
                    {p.orcamento && <span>Orçamento {p.orcamento}</span>}
                    {p.orcamento && p.noTiny && " · "}
                    {p.noTiny && <span className="rounded bg-blue-50 px-1 text-xs text-blue-700">Tiny{p.data ? ` ${new Date(p.data + "T12:00").toLocaleDateString("pt-BR")}` : ""}</span>}
                  </td>
                  <td className="py-1">{p.cliente || `${mostrarPlaca(placa)} ${p.modelo}`}</td>
                  <td className="py-1 text-right tabular-nums">{p.itens || "-"}</td>
                  <td className="py-1 text-right"><button type="button" className="botao py-1" disabled={Boolean(ocupado)} onClick={() => escolherPv(p)}>Buscar P.V</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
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
                {consulta.existente ? "Abrir e atualizar com o Tiny" : "Confirmar e iniciar separação"}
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
