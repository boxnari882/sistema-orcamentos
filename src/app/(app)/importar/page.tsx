"use client";

import { useState } from "react";
import { abasDoArquivo } from "@/lib/excel";
import { brl } from "@/lib/formato";
import { lerAba, type AbaPlanilha } from "@/lib/planilha";
import { supabase } from "@/lib/supabase";

type Linha = AbaPlanilha & { marcada: boolean; existe: boolean; resultado?: string };

export default function Importar() {
  const [abas, setAbas] = useState<Linha[]>([]);
  const [lendo, setLendo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState("");

  async function lerArquivo(arquivo: File) {
    setErro("");
    setLendo(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await arquivo.arrayBuffer());
      const lidas = abasDoArquivo(wb)
        .map((a) => lerAba(a.nome, a.linhas))
        .filter((a) => a.itens.length > 0);
      const { data } = await supabase().from("orcamentos").select("numero").in("numero", lidas.map((a) => a.numero));
      const existentes = new Set((data ?? []).map((d) => d.numero));
      setAbas(lidas.map((a) => ({ ...a, existe: existentes.has(a.numero), marcada: !existentes.has(a.numero) })));
    } catch (e) {
      setErro(`Não consegui ler o arquivo: ${e instanceof Error ? e.message : e}`);
    }
    setLendo(false);
  }

  function alterar(i: number, m: Partial<Linha>) {
    setAbas((l) => l.map((a, n) => (n === i ? { ...a, ...m } : a)));
  }

  async function importar() {
    setImportando(true);
    const sb = supabase();
    for (let n = 0; n < abas.length; n++) {
      const a = abas[n];
      if (!a.marcada || a.existe) continue;
      try {
        let veiculoId: string | null = null;
        if (a.placa) {
          const { data: v } = await sb.from("veiculos").select("id").eq("placa", a.placa).maybeSingle();
          if (v) veiculoId = v.id;
          else {
            const { data: nv, error } = await sb.from("veiculos").insert({ placa: a.placa, modelo: a.modelo }).select("id").single();
            if (error) throw error;
            veiculoId = nv.id;
          }
        }

        const { data: o, error: eo } = await sb
          .from("orcamentos")
          .insert({ numero: a.numero, empresa_id: a.empresaId, veiculo_id: veiculoId, observacao: `Importado da aba "${a.aba}"` })
          .select("id")
          .single();
        if (eo) throw eo;

        const { data: itens, error: ei } = await sb
          .from("itens_orcamento")
          .insert(
            a.itens.map((i, ordem) => ({
              orcamento_id: o.id,
              ordem,
              qtd: i.qtd,
              codigo: i.codigo,
              titulo: i.titulo,
              fornecimento: i.fornecimento,
              preco_original: i.precoOriginal,
              preco_liquido: i.precoLiquido,
              sku: i.sku,
              pv: i.pv,
              situacao: i.situacao,
            })),
          )
          .select("id, ordem");
        if (ei) throw ei;

        const nomes = [...new Set(a.itens.flatMap((i) => i.cotacoes.map((c) => c.fornecedor)))];
        if (nomes.length) {
          const { data: forn, error: ef } = await sb
            .from("fornecedores")
            .upsert(nomes.map((nome) => ({ nome })), { onConflict: "nome", ignoreDuplicates: false })
            .select("id, nome");
          if (ef) throw ef;
          const idForn = new Map((forn ?? []).map((f) => [f.nome, f.id]));
          const idItem = new Map((itens ?? []).map((i) => [i.ordem, i.id]));
          const cot = a.itens.flatMap((i, ordem) =>
            i.cotacoes.map((c) => ({ item_id: idItem.get(ordem), fornecedor_id: idForn.get(c.fornecedor), preco: c.preco })),
          );
          if (cot.length) {
            const { error: ec } = await sb.from("cotacoes").insert(cot);
            if (ec) throw ec;
          }
        }
        alterar(n, { resultado: "Importado", existe: true, marcada: false });
      } catch (e) {
        alterar(n, { resultado: `Erro: ${(e as { message?: string }).message ?? e}` });
      }
    }
    setImportando(false);
  }

  const marcadas = abas.filter((a) => a.marcada && !a.existe).length;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Importar planilha antiga</h1>
      <div className="cartao space-y-2">
        <p className="text-sm text-slate-600">
          Escolha o arquivo CONTROLE ORÇAMENTOS (.xlsx). Cada aba vira um orçamento. A situação ENTREGUE vira SEPARADO, e os preços por fornecedor
          entram no comparativo. Abas cujo número já existe no sistema são ignoradas.
        </p>
        <input type="file" accept=".xlsx" onChange={(e) => e.target.files?.[0] && lerArquivo(e.target.files[0])} />
        {lendo && <p className="text-sm text-slate-500">Lendo arquivo...</p>}
        {erro && <p className="text-sm text-red-600">{erro}</p>}
      </div>

      {abas.length > 0 && (
        <div className="cartao overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2"></th><th className="px-2 py-2">Aba</th><th className="px-2 py-2">Número</th><th className="px-2 py-2">Modelo</th>
                <th className="px-2 py-2">Placa</th><th className="px-2 py-2">Empresa</th><th className="px-2 py-2 text-right">Itens</th>
                <th className="px-2 py-2 text-right">Total líquido</th><th className="px-2 py-2">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {abas.map((a, i) => (
                <tr key={a.aba} className="border-b last:border-0">
                  <td className="px-3 py-1"><input type="checkbox" disabled={a.existe} checked={a.marcada} onChange={(e) => alterar(i, { marcada: e.target.checked })} /></td>
                  <td className="px-2 py-1 text-xs text-slate-500">{a.aba}</td>
                  <td className="px-2 py-1"><input className="campo-tabela w-28" value={a.numero} onChange={(e) => alterar(i, { numero: e.target.value.toUpperCase() })} /></td>
                  <td className="px-2 py-1"><input className="campo-tabela" value={a.modelo} onChange={(e) => alterar(i, { modelo: e.target.value })} /></td>
                  <td className="px-2 py-1"><input className="campo-tabela w-24 font-mono" value={a.placa} onChange={(e) => alterar(i, { placa: e.target.value.toUpperCase() })} /></td>
                  <td className="px-2 py-1">
                    <select className="campo-tabela" value={a.empresaId} onChange={(e) => alterar(i, { empresaId: Number(e.target.value) })}>
                      <option value={1}>JR</option><option value={2}>B&amp;B</option>
                    </select>
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{a.itens.length}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{brl(a.itens.reduce((s, x) => s + x.qtd * x.precoLiquido, 0))}</td>
                  <td className="px-2 py-1 text-xs">{a.resultado ?? (a.existe ? "Já existe" : "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center gap-3 border-t p-3">
            <button className="botao" disabled={!marcadas || importando} onClick={importar}>
              {importando ? "Importando..." : `Importar ${marcadas} aba(s)`}
            </button>
            <span className="text-xs text-slate-500">Confira a empresa de cada aba antes de importar: ela é deduzida do nome da aba.</span>
          </div>
        </div>
      )}
    </div>
  );
}
