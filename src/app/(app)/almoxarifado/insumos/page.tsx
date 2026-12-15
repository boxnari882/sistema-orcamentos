"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bloqueio, Carregando } from "@/components/Carregando";
import { api } from "@/lib/api";
import { lerValor } from "@/lib/cilia";
import { supabase } from "@/lib/supabase";
import { NOME_EMPRESA, ROTULO_RETIRADA, type Insumo, type RetiradaInsumos } from "@/lib/tipos";

/** texto = o que está digitado (aceita 0,5 / 0,50 / 1,25); quantidade = o número lido. */
type ItemCarrinho = { insumo: Insumo; quantidade: number; texto: string };

const mostrarQtd = (q: number) => q.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
type Aviso = { tipo: "ok" | "erro" | "alerta"; texto: string } | null;

export default function Insumos() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState(1);
  const [catalogo, setCatalogo] = useState<Insumo[]>([]);
  const [deposito, setDeposito] = useState("Uso e Consumo");
  const [filtro, setFiltro] = useState("");
  const [verSemSaldo, setVerSemSaldo] = useState(false);
  const [leitura, setLeitura] = useState("");
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([]);
  const [responsavel, setResponsavel] = useState("");
  const [observacao, setObservacao] = useState("");
  const [aviso, setAviso] = useState<Aviso>(null);
  const [ocupado, setOcupado] = useState("");
  const [recentes, setRecentes] = useState<RetiradaInsumos[]>([]);
  const leitor = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const sb = supabase();
    const [c, r, e] = await Promise.all([
      sb.from("insumos").select("*").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
      sb.from("retiradas_insumos").select("*").eq("empresa_id", empresaId).order("criada_em", { ascending: false }).limit(20),
      sb.from("empresas").select("deposito_insumos").eq("id", empresaId).single(),
    ]);
    setCatalogo((c.data ?? []) as Insumo[]);
    setRecentes((r.data ?? []) as RetiradaInsumos[]);
    if (e.data?.deposito_insumos) setDeposito(e.data.deposito_insumos);
  }, [empresaId]);

  useEffect(() => {
    let ativo = true;
    Promise.resolve().then(() => {
      if (ativo) carregar();
    });
    return () => {
      ativo = false;
    };
  }, [carregar]);

  function adicionar(insumo: Insumo, qtd = 1) {
    setCarrinho((c) => {
      const existe = c.find((x) => x.insumo.codigo === insumo.codigo);
      if (existe) return c.map((x) => (x.insumo.codigo === insumo.codigo ? { ...x, quantidade: x.quantidade + qtd, texto: mostrarQtd(x.quantidade + qtd) } : x));
      return [...c, { insumo, quantidade: qtd, texto: mostrarQtd(qtd) }];
    });
    const saldo = insumo.saldo;
    const noCarrinho = (carrinho.find((x) => x.insumo.codigo === insumo.codigo)?.quantidade ?? 0) + qtd;
    if (saldo === null) setAviso({ tipo: "alerta", texto: `${insumo.codigo} não tem estoque em "${deposito}" no Tiny.` });
    else if (noCarrinho > Number(saldo)) setAviso({ tipo: "alerta", texto: `${insumo.nome}: ${noCarrinho} no carrinho, mas o saldo em ${deposito} é ${saldo}.` });
    else setAviso({ tipo: "ok", texto: `${insumo.nome}: ${noCarrinho}` });
  }

  async function lerSku(e: React.FormEvent) {
    e.preventDefault();
    const sku = leitura.trim();
    setLeitura("");
    if (!sku) return;
    const local = catalogo.find((i) => i.codigo.toUpperCase() === sku.toUpperCase());
    if (local) return adicionar(local);
    setOcupado(`Buscando ${sku} no Tiny...`);
    try {
      const r = await api<{ insumo: Insumo }>("/api/tiny/insumos/buscar", { empresaId, codigo: sku });
      setCatalogo((c) => [...c.filter((x) => x.codigo !== r.insumo.codigo), r.insumo].sort((a, b) => a.nome.localeCompare(b.nome)));
      adicionar(r.insumo);
    } catch (err) {
      setAviso({ tipo: "erro", texto: (err as Error).message });
    }
    setOcupado("");
    leitor.current?.focus();
  }

  async function atualizarSaldos() {
    const desde = new Date().toISOString();
    try {
      for (let n = 0; n < 15; n++) {
        setOcupado("Atualizando saldos no Tiny...");
        const r = await api<{ restantes: number }>("/api/tiny/insumos/saldos", { empresaId, desde });
        await carregar();
        if (r.restantes <= 0) break;
      }
      setAviso({ tipo: "ok", texto: "Saldos atualizados." });
    } catch (err) {
      setAviso({ tipo: "erro", texto: (err as Error).message });
    }
    setOcupado("");
  }

  async function retirar() {
    if (!responsavel.trim()) return setAviso({ tipo: "alerta", texto: "Informe quem está retirando." });
    const itens = carrinho.filter((c) => c.quantidade > 0);
    if (!itens.length) return;
    const resumo = itens.map((c) => `${mostrarQtd(c.quantidade)} x ${c.insumo.nome}`).join("\n");
    if (!confirm(`Transferir de "${deposito}" para a Oficina no Tiny (${NOME_EMPRESA[empresaId]})?\n\n${resumo}\n\nRetirado por: ${responsavel}`)) return;

    setOcupado("Registrando a retirada...");
    const sb = supabase();
    const { data: ret, error } = await sb
      .from("retiradas_insumos")
      .insert({ empresa_id: empresaId, responsavel: responsavel.trim(), observacao: observacao.trim() })
      .select("id")
      .single();
    if (error) {
      setOcupado("");
      return setAviso({ tipo: "erro", texto: error.message });
    }
    const { error: ei } = await sb.from("itens_retirada_insumos").insert(
      itens.map((c, ordem) => ({
        retirada_id: ret.id,
        ordem,
        codigo: c.insumo.codigo,
        id_produto: c.insumo.id_produto,
        nome: c.insumo.nome,
        imagem_url: c.insumo.imagem_url,
        quantidade: c.quantidade,
      })),
    );
    if (ei) {
      await sb.from("retiradas_insumos").delete().eq("id", ret.id);
      setOcupado("");
      return setAviso({ tipo: "erro", texto: ei.message });
    }
    try {
      for (let n = 0; n < 20; n++) {
        setOcupado(`Transferindo no Tiny (${deposito} → Oficina)...`);
        const r = await api<{ pendentes: number }>("/api/tiny/insumos/finalizar", { retiradaId: ret.id, acao: "finalizar" });
        if (r.pendentes <= 0) break;
      }
    } catch (err) {
      setAviso({ tipo: "erro", texto: `${(err as Error).message} A retirada ficou registrada; abra-a para tentar de novo.` });
    }
    // A página fica guardada ao navegar: limpa o estado antes de sair, para não voltar travada.
    setOcupado("");
    setCarrinho([]);
    setObservacao("");
    setAviso(null);
    carregar();
    router.push(`/almoxarifado/insumos/${ret.id}`);
  }

  const visiveis = useMemo(() => {
    const t = filtro.trim().toUpperCase();
    return catalogo.filter((i) => (verSemSaldo || (i.saldo !== null && Number(i.saldo) > 0)) && (!t || i.codigo.toUpperCase().includes(t) || i.nome.toUpperCase().includes(t)));
  }, [catalogo, filtro, verSemSaldo]);

  const corAviso = aviso?.tipo === "ok" ? "border-green-300 bg-green-50 text-green-800" : aviso?.tipo === "alerta" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-red-300 bg-red-50 text-red-800";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/almoxarifado" className="text-sm text-slate-500 hover:underline">← Almoxarifado</Link>
        <h1 className="mr-auto text-xl font-semibold">Separação de insumos</h1>
        <div className="flex overflow-hidden rounded-md border border-slate-300">
          {[1, 2].map((id) => (
            <button
              key={id}
              className={`px-4 py-2 text-sm font-medium ${empresaId === id ? "bg-blue-600 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
              onClick={() => {
                if (carrinho.length && !confirm("Trocar de empresa esvazia o carrinho. Continuar?")) return;
                setCarrinho([]);
                setEmpresaId(id);
              }}
            >
              {NOME_EMPRESA[id]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          <form onSubmit={lerSku} className="cartao">
            <label className="rotulo">Leitor de código de barras / SKU</label>
            <input ref={leitor} autoFocus className="campo font-mono text-lg" placeholder="Bipe ou digite o SKU e tecle Enter" value={leitura} onChange={(e) => setLeitura(e.target.value)} />
            <p className="mt-1 text-xs text-slate-500">Um SKU que ainda não está no catálogo é buscado no Tiny e entra no catálogo.</p>
          </form>

          {aviso && <div className={`rounded border p-3 text-sm font-medium ${corAviso}`}>{aviso.texto}</div>}
          {ocupado && (/Transferindo|Registrando/.test(ocupado) ? <Bloqueio texto={ocupado} /> : <Carregando texto={ocupado} />)}

          <div className="cartao p-0">
            <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
              <h2 className="text-sm font-semibold">Insumos em &quot;{deposito}&quot; ({visiveis.length})</h2>
              <input className="campo ml-auto w-48 py-1" placeholder="Filtrar" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
              <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={verSemSaldo} onChange={(e) => setVerSemSaldo(e.target.checked)} /> sem saldo</label>
              <button className="botao-secundario py-1" disabled={Boolean(ocupado)} onClick={atualizarSaldos}>Atualizar saldos</button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              <table className="w-full text-sm">
                <tbody>
                  {visiveis.map((i) => (
                    <tr key={i.codigo} className="border-b last:border-0 hover:bg-slate-50">
                      <td className="w-16 px-2 py-1">
                        {i.imagem_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={i.imagem_url} alt="" className="h-12 w-12 rounded border bg-white object-contain" />
                        ) : (
                          <div className="flex h-12 w-12 items-center justify-center rounded border border-dashed text-[10px] text-slate-400">sem foto</div>
                        )}
                      </td>
                      <td className="px-2 py-1">
                        <div>{i.nome}</div>
                        <div className="font-mono text-xs text-slate-500">{i.codigo}</div>
                      </td>
                      <td className="px-2 py-1 text-right">
                        <div className={`font-semibold tabular-nums ${i.saldo === null || Number(i.saldo) <= 0 ? "text-red-600" : ""}`}>{i.saldo === null ? "-" : Number(i.saldo)} {i.unidade}</div>
                        <div className="text-[10px] text-slate-400">{i.saldo_em ? new Date(i.saldo_em).toLocaleDateString("pt-BR") : ""}</div>
                      </td>
                      <td className="w-24 px-2 py-1 text-right">
                        <button className="botao py-1" onClick={() => adicionar(i)}>+ Retirar</button>
                      </td>
                    </tr>
                  ))}
                  {visiveis.length === 0 && (
                    <tr><td className="px-3 py-6 text-center text-slate-500">Nenhum insumo no catálogo. Bipe ou digite um SKU para adicionar.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-3 lg:col-span-2">
          <div className="cartao space-y-3">
            <h2 className="font-semibold">Retirada</h2>
            {carrinho.length === 0 && <p className="text-sm text-slate-500">Nenhum insumo adicionado.</p>}
            {carrinho.map((c) => (
              <div key={c.insumo.codigo} className="flex items-center gap-2 text-sm">
                <div className="flex-1">
                  <div>{c.insumo.nome}</div>
                  <div className="font-mono text-xs text-slate-500">{c.insumo.codigo} · saldo {c.insumo.saldo ?? "-"}</div>
                </div>
                <input
                  className="campo w-20 text-right"
                  inputMode="decimal"
                  value={c.texto}
                  onChange={(e) => {
                    const texto = e.target.value.replace(/[^0-9.,]/g, "");
                    const q = lerValor(texto.replace(/[.,]$/, "")) ?? 0;
                    setCarrinho((l) => l.map((x) => (x.insumo.codigo === c.insumo.codigo ? { ...x, texto, quantidade: q } : x)));
                  }}
                  onBlur={() => setCarrinho((l) => l.map((x) => (x.insumo.codigo === c.insumo.codigo ? { ...x, texto: mostrarQtd(x.quantidade) } : x)))}
                />
                <button className="text-red-600" title="Remover" onClick={() => setCarrinho((l) => l.filter((x) => x.insumo.codigo !== c.insumo.codigo))}>×</button>
              </div>
            ))}
            <div>
              <label className="rotulo">Retirado por</label>
              <input className="campo" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
            </div>
            <div>
              <label className="rotulo">Observação (ex.: veículo, OS)</label>
              <input className="campo" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
            </div>
            <button className="botao w-full" disabled={!carrinho.some((c) => c.quantidade > 0) || Boolean(ocupado)} onClick={retirar}>
              Retirar e transferir para a Oficina
            </button>
          </div>

          <div className="cartao p-0">
            <h2 className="border-b px-3 py-2 text-sm font-semibold">Retiradas recentes</h2>
            <ul className="divide-y text-sm">
              {recentes.map((r) => (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                  <Link href={`/almoxarifado/insumos/${r.id}`} className="font-medium text-blue-700 hover:underline">Nº {r.numero}</Link>
                  <span className="flex-1 truncate text-slate-600">{r.responsavel}</span>
                  <span className="text-xs text-slate-500">{new Date(r.criada_em).toLocaleDateString("pt-BR")}</span>
                  <span className={`text-xs ${r.situacao === "finalizada" ? "text-green-700" : r.situacao === "aberta" ? "text-amber-700" : "text-slate-500"}`}>{ROTULO_RETIRADA[r.situacao]}</span>
                </li>
              ))}
              {recentes.length === 0 && <li className="px-3 py-4 text-center text-slate-500">Nenhuma retirada ainda.</li>}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
