"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Bloqueio, Carregando } from "@/components/Carregando";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { NOME_EMPRESA, ROTULO_RETIRADA, type ItemRetirada, type Movimento, type RetiradaInsumos } from "@/lib/tipos";

export default function DetalheRetirada() {
  const { id } = useParams<{ id: string }>();
  const [ret, setRet] = useState<RetiradaInsumos | null>(null);
  const [itens, setItens] = useState<ItemRetirada[]>([]);
  const [movs, setMovs] = useState<Movimento[]>([]);
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const sb = supabase();
    const [r, i, m] = await Promise.all([
      sb.from("retiradas_insumos").select("*").eq("id", id).single(),
      sb.from("itens_retirada_insumos").select("*").eq("retirada_id", id).order("ordem"),
      sb.from("movimentos_estoque").select("*").eq("retirada_id", id).order("em"),
    ]);
    if (r.error) setErro(r.error.message);
    setRet(r.data as RetiradaInsumos);
    setItens((i.data ?? []) as ItemRetirada[]);
    setMovs((m.data ?? []) as Movimento[]);
  }, [id]);

  useEffect(() => {
    let ativo = true;
    Promise.resolve().then(() => {
      if (ativo) carregar();
    });
    return () => {
      ativo = false;
    };
  }, [carregar]);

  async function executar(acao: "finalizar" | "estornar") {
    setErro("");
    try {
      for (let n = 0; n < 20; n++) {
        setOcupado(acao === "finalizar" ? "Transferindo no Tiny..." : "Estornando no Tiny...");
        const r = await api<{ pendentes: number }>("/api/tiny/insumos/finalizar", { retiradaId: id, acao });
        if (r.pendentes <= 0) break;
      }
    } catch (e) {
      setErro(`${(e as Error).message} O que já foi lançado está registrado; tente de novo para continuar.`);
    }
    await carregar();
    setOcupado("");
  }

  async function reabrir() {
    if (!ret || !confirm("Reabrir a retirada para transferir de novo?")) return;
    await supabase().from("retiradas_insumos").update({ situacao: "aberta", ciclo: ret.ciclo + 1, finalizada_em: null }).eq("id", ret.id);
    await carregar();
  }

  if (!ret) return erro ? <p className="text-sm text-red-600">{erro}</p> : <Carregando texto="Carregando a retirada..." />;

  return (
    <div className="mx-auto max-w-4xl space-y-4 print:max-w-none">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/almoxarifado/insumos" className="text-sm text-slate-500 hover:underline">← Insumos</Link>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${ret.situacao === "finalizada" ? "bg-green-100 text-green-800" : ret.situacao === "aberta" ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-700"}`}>
          {ROTULO_RETIRADA[ret.situacao]}
        </span>
        <div className="ml-auto flex gap-2">
          {ret.situacao === "aberta" && <button className="botao" disabled={Boolean(ocupado)} onClick={() => executar("finalizar")}>Transferir para a Oficina</button>}
          {ret.situacao === "finalizada" && (
            <>
              <button className="botao" onClick={() => window.print()}>Imprimir comprovante</button>
              <button className="botao-perigo" disabled={Boolean(ocupado)} onClick={() => confirm("Estornar esta retirada no Tiny?") && executar("estornar")}>Estornar</button>
            </>
          )}
          {ret.situacao === "estornada" && <button className="botao-secundario" onClick={reabrir}>Reabrir</button>}
        </div>
      </div>

      {erro && <p className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700 print:hidden">{erro}</p>}
      {ocupado && <Bloqueio texto={ocupado} />}

      <div className="cartao space-y-4 print:border-0 print:shadow-none">
        <div>
          <h1 className="text-lg font-bold">Comprovante de retirada de insumos Nº {ret.numero}</h1>
          <p className="text-sm text-slate-600">{NOME_EMPRESA[ret.empresa_id]} · Uso e Consumo → Oficina</p>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
          <div><dt className="font-semibold">Retirado por</dt><dd>{ret.responsavel}</dd></div>
          <div><dt className="font-semibold">Data</dt><dd>{new Date(ret.finalizada_em ?? ret.criada_em).toLocaleString("pt-BR")}</dd></div>
          <div><dt className="font-semibold">Observação</dt><dd>{ret.observacao || "-"}</dd></div>
        </dl>
        <table className="w-full text-sm">
          <thead className="border-y text-left text-xs uppercase text-slate-500">
            <tr><th className="py-1 print:hidden">Foto</th><th className="py-1">SKU</th><th className="py-1">Insumo</th><th className="py-1 text-right">Quantidade</th></tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.id} className="border-b last:border-0">
                <td className="py-1 print:hidden">
                  {i.imagem_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.imagem_url} alt="" className="h-10 w-10 rounded border bg-white object-contain" />
                  ) : null}
                </td>
                <td className="py-1 font-mono text-xs">{i.codigo}</td>
                <td className="py-1">{i.nome}</td>
                <td className="py-1 text-right tabular-nums">{Number(i.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="hidden grid-cols-2 gap-12 pt-16 text-center text-sm print:grid">
          <div className="border-t border-black pt-1">Almoxarifado</div>
          <div className="border-t border-black pt-1">{ret.responsavel}</div>
        </div>
      </div>

      {movs.length > 0 && (
        <div className="cartao overflow-x-auto p-0 print:hidden">
          <h2 className="border-b px-3 py-2 text-sm font-semibold">Lançamentos no Tiny</h2>
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">Data</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2">Depósito</th><th className="px-3 py-2 text-right">Qtd</th><th className="px-3 py-2 text-right">Saldo depois</th></tr>
            </thead>
            <tbody>
              {movs.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="px-3 py-1">{new Date(m.em).toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-1 font-mono text-xs">{m.codigo}</td>
                  <td className="px-3 py-1">{m.tipo === "S" ? "Saída" : "Entrada"}{m.estorno && " (estorno)"}</td>
                  <td className="px-3 py-1">{m.deposito}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{Number(m.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{m.saldo ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
