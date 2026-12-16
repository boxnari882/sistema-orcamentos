"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { NOME_EMPRESA, type ItemSeparacao, type Separacao } from "@/lib/tipos";

export default function Comprovante() {
  const { id } = useParams<{ id: string }>();
  const [sep, setSep] = useState<Separacao | null>(null);
  const [itens, setItens] = useState<ItemSeparacao[]>([]);

  useEffect(() => {
    const sb = supabase();
    Promise.all([
      sb.from("separacoes").select("*").eq("id", id).single(),
      sb.from("itens_separacao").select("*").eq("separacao_id", id).order("ordem"),
    ]).then(([s, i]) => {
      setSep(s.data as Separacao);
      setItens((i.data ?? []) as ItemSeparacao[]);
    });
  }, [id]);

  if (!sep) return <p className="text-sm text-slate-500">Carregando...</p>;

  // Só os itens que foram de fato separados.
  const separados = itens
    .map((i) => ({ ...i, retirado: Math.min(Number(i.qtd_bipada), Number(i.quantidade)) }))
    .filter((i) => i.retirado > 0);

  return (
    <div className="mx-auto max-w-3xl space-y-4 bg-white p-6 print:p-0">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-lg font-bold">Comprovante de retirada de peças</h1>
          <p className="text-sm">{NOME_EMPRESA[sep.empresa_id]} · P.V {sep.numero_pv}</p>
          {sep.situacao === "parcial" && <p className="text-sm font-semibold">Separação parcial</p>}
        </div>
        <button className="botao print:hidden" onClick={() => window.print()}>Imprimir</button>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div><dt className="font-semibold">Cliente</dt><dd>{sep.cliente || "-"}</dd></div>
        <div><dt className="font-semibold">Responsável pela retirada</dt><dd>{sep.responsavel || "-"}</dd></div>
        <div><dt className="font-semibold">Data do pedido</dt><dd>{sep.data_pedido || "-"}</dd></div>
        <div><dt className="font-semibold">Finalizada em</dt><dd>{sep.finalizada_em ? new Date(sep.finalizada_em).toLocaleString("pt-BR") : "-"}</dd></div>
        <div className="col-span-2"><dt className="font-semibold">Observação interna</dt><dd className="whitespace-pre-wrap">{sep.observacao_interna || "-"}</dd></div>
      </dl>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-black text-left">
            <th className="py-1">SKU</th><th className="py-1">Descrição</th><th className="py-1 text-right">Pedido</th><th className="py-1 text-right">Retirado</th>
          </tr>
        </thead>
        <tbody>
          {separados.map((i) => (
            <tr key={i.id} className="border-b border-slate-300">
              <td className="py-1 font-mono text-xs">{i.codigo}</td>
              <td className="py-1">{i.descricao}</td>
              <td className="py-1 text-right">{Number(i.quantidade).toLocaleString("pt-BR")}</td>
              <td className="py-1 text-right font-semibold">{i.retirado.toLocaleString("pt-BR")}</td>
            </tr>
          ))}
          {separados.length === 0 && (
            <tr><td colSpan={4} className="py-3 text-center text-slate-500">Nenhum item separado.</td></tr>
          )}
        </tbody>
      </table>
      <div className="grid grid-cols-2 gap-12 pt-16 text-center text-sm">
        <div className="border-t border-black pt-1">Almoxarifado</div>
        <div className="border-t border-black pt-1">{sep.responsavel || "Responsável pela retirada"}</div>
      </div>
    </div>
  );
}
