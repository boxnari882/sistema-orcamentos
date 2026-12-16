"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { lerTabelaCilia } from "@/lib/cilia";
import { brl, normalizarPlaca } from "@/lib/formato";
import { supabase } from "@/lib/supabase";
import { camposEmpresa, type Veiculo } from "@/lib/tipos";

const VEICULO_VAZIO = { modelo: "", ano: "", chassi: "", cor: "", cliente: "" };

export default function NovoOrcamento() {
  const router = useRouter();
  const [numero, setNumero] = useState("");
  const [empresaId, setEmpresaId] = useState("");
  const [seguradora, setSeguradora] = useState("");
  const [placa, setPlaca] = useState("");
  const [consultaPlaca, setConsultaPlaca] = useState<{ placa: string; veiculo: Veiculo | null } | null>(null);
  const [veiculo, setVeiculo] = useState(VEICULO_VAZIO);
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const leitura = useMemo(() => lerTabelaCilia(texto), [texto]);
  const placaNormal = normalizarPlaca(placa);

  // Procura a placa no cadastro de veículos.
  useEffect(() => {
    if (placaNormal.length < 7) return;
    supabase()
      .from("veiculos")
      .select("*")
      .eq("placa", placaNormal)
      .maybeSingle()
      .then(({ data }) => {
        setConsultaPlaca({ placa: placaNormal, veiculo: data as Veiculo | null });
        if (data) setVeiculo({ modelo: data.modelo, ano: data.ano, chassi: data.chassi, cor: data.cor, cliente: data.cliente });
      });
  }, [placaNormal]);

  const veiculoExistente = consultaPlaca?.placa === placaNormal ? consultaPlaca.veiculo : null;
  const total = leitura.itens.reduce((s, i) => s + i.qtd * i.precoLiquido, 0);
  const podeSalvar = numero.trim() && empresaId && placaNormal.length >= 7 && leitura.itens.length > 0 && !salvando;

  async function salvar() {
    setErro("");
    setSalvando(true);
    const sb = supabase();
    try {
      // 1. Veículo: cria ou atualiza pela placa.
      const { data: v, error: ev } = await sb
        .from("veiculos")
        .upsert({ placa: placaNormal, ...veiculo }, { onConflict: "placa" })
        .select("id")
        .single();
      if (ev) throw ev;

      // 2. Orçamento.
      const { data: o, error: eo } = await sb
        .from("orcamentos")
        .insert({ numero: numero.trim().toUpperCase(), ...camposEmpresa(empresaId), veiculo_id: v.id, seguradora: seguradora.trim() })
        .select("id")
        .single();
      if (eo) {
        if (eo.code === "23505") throw new Error(`Já existe um orçamento com o número ${numero.trim().toUpperCase()}.`);
        throw eo;
      }

      // 3. Itens.
      const { error: ei } = await sb.from("itens_orcamento").insert(
        leitura.itens.map((i, ordem) => ({
          orcamento_id: o.id,
          ordem,
          qtd: i.qtd,
          codigo: i.codigo,
          titulo: i.titulo,
          fornecimento: i.fornecimento,
          preco_original: i.precoOriginal,
          desconto: i.desconto,
          preco_liquido: i.precoLiquido,
        })),
      );
      if (ei) {
        await sb.from("orcamentos").delete().eq("id", o.id);
        throw ei;
      }

      // A página fica guardada ao navegar: limpa o formulário antes de sair.
      setSalvando(false);
      setTexto("");
      setNumero("");
      setPlaca("");
      setSeguradora("");
      setVeiculo(VEICULO_VAZIO);
      router.push(`/orcamentos/${o.id}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String((e as { message?: string }).message ?? e));
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Novo orçamento</h1>

      <div className="cartao grid gap-4 md:grid-cols-4">
        <div>
          <label className="rotulo">Número (CIL / OS)</label>
          <input className="campo" placeholder="CIL1454" value={numero} onChange={(e) => setNumero(e.target.value)} />
        </div>
        <div>
          <label className="rotulo">Empresa</label>
          <select className="campo" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)}>
            <option value="">Selecione</option>
            <option value="1">JR</option>
            <option value="2">B&amp;B</option>
            <option value="ambas">JR e B&amp;B (ambas)</option>
          </select>
        </div>
        <div>
          <label className="rotulo">Placa</label>
          <input className="campo font-mono uppercase" placeholder="FQQ1G73" value={placa} onChange={(e) => setPlaca(e.target.value)} />
          {placaNormal.length >= 7 && (
            <p className="mt-1 text-xs text-slate-500">{veiculoExistente ? "Veículo já cadastrado: dados preenchidos." : "Placa nova: preencha os dados abaixo."}</p>
          )}
        </div>
        <div>
          <label className="rotulo">Seguradora</label>
          <input className="campo" value={seguradora} onChange={(e) => setSeguradora(e.target.value)} />
        </div>
        {(["modelo", "ano", "chassi", "cor", "cliente"] as const).map((campo) => (
          <div key={campo} className={campo === "modelo" || campo === "cliente" ? "md:col-span-2" : ""}>
            <label className="rotulo">{campo === "chassi" ? "Chassi / VIN" : campo}</label>
            <input className="campo" value={veiculo[campo]} onChange={(e) => setVeiculo({ ...veiculo, [campo]: e.target.value })} />
          </div>
        ))}
      </div>

      <div className="cartao space-y-2">
        <label className="rotulo">Tabela de peças copiada do Cilia</label>
        <textarea
          className="campo h-48 font-mono text-xs"
          placeholder={"QTD\tCÓDIGO\tTÍTULO\tFORNECIMENTO\tPREÇO\tDESCONTO\tPREÇO LÍQUIDO\n1\t1424228\tAMORTECEDOR ...\tOficina\tR$ 1.205,49\t-\tR$ 580,00"}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <p className="text-xs text-slate-500">Cole as linhas com as colunas separadas por tabulação. A linha de cabeçalho é ignorada.</p>
      </div>

      {texto.trim() && (
        <div className="cartao space-y-3">
          <div className="flex flex-wrap gap-4 text-sm">
            <span><b>{leitura.itens.length}</b> itens lidos</span>
            {leitura.erros.length > 0 && <span className="text-red-600"><b>{leitura.erros.length}</b> linhas com erro (não serão gravadas)</span>}
            <span className="ml-auto">Total líquido: <b>{brl(total)}</b></span>
          </div>
          {leitura.erros.length > 0 && (
            <ul className="space-y-1 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800">
              {leitura.erros.map((e) => (
                <li key={e.linha}>Linha {e.linha}: {e.motivo} <span className="font-mono text-red-600">{e.texto.slice(0, 80)}</span></li>
              ))}
            </ul>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-1 pr-2">Qtd</th><th className="py-1 pr-2">Código</th><th className="py-1 pr-2">Título</th>
                  <th className="py-1 pr-2">Fornecimento</th><th className="py-1 pr-2 text-right">Preço</th>
                  <th className="py-1 pr-2 text-right">Desconto</th><th className="py-1 text-right">Preço líquido</th>
                </tr>
              </thead>
              <tbody>
                {leitura.itens.map((i) => (
                  <tr key={i.linha} className="border-b last:border-0">
                    <td className="py-1 pr-2 tabular-nums">{i.qtd}</td>
                    <td className="py-1 pr-2 font-mono text-xs">{i.codigo}</td>
                    <td className="py-1 pr-2">{i.titulo}</td>
                    <td className="py-1 pr-2">{i.fornecimento}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{brl(i.precoOriginal)}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{i.desconto ? brl(i.desconto) : "-"}</td>
                    <td className="py-1 text-right tabular-nums">{brl(i.precoLiquido)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {erro && <p className="text-sm text-red-600">{erro}</p>}

      <div className="flex gap-2">
        <button className="botao" disabled={!podeSalvar} onClick={salvar}>{salvando ? "Salvando..." : "Salvar orçamento"}</button>
        <button className="botao-secundario" onClick={() => router.back()}>Cancelar</button>
      </div>
    </div>
  );
}
