"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bloqueio, Carregando, Spinner } from "@/components/Carregando";
import { api } from "@/lib/api";
import { lerValor } from "@/lib/cilia";
import { supabase } from "@/lib/supabase";
import { NOME_EMPRESA, ROTULO_SEPARACAO, type ItemSeparacao, type Movimento, type Separacao } from "@/lib/tipos";

type Aviso = { tipo: "ok" | "erro" | "alerta"; texto: string } | null;
type Saldo = { origem: number | null; destino: number | null; erro?: string };

export default function TelaSeparacao() {
  const { id } = useParams<{ id: string }>();
  const [sep, setSep] = useState<Separacao | null>(null);
  const [itens, setItens] = useState<ItemSeparacao[]>([]);
  const [movimentos, setMovimentos] = useState<Movimento[]>([]);
  const [leitura, setLeitura] = useState("");
  const [aviso, setAviso] = useState<Aviso>(null);
  const [ocupado, setOcupado] = useState("");
  const [fotoGrande, setFotoGrande] = useState("");
  const leitor = useRef<HTMLInputElement>(null);
  const buscandoFotos = useRef(false);
  const [saldos, setSaldos] = useState<Record<string, Saldo>>({});
  const [depositos, setDepositos] = useState({ origem: "almoxarifado", destino: "Oficina" });
  const [buscandoSaldos, setBuscandoSaldos] = useState(false);
  const saldosIniciados = useRef(false);

  const atualizarSaldos = useCallback(async () => {
    setBuscandoSaldos(true);
    try {
      let restantes: string[] | undefined;
      for (let n = 0; n < 10; n++) {
        const r = await api<{ saldos: Record<string, Saldo>; restantes: string[]; depositos: { origem: string; destino: string } }>("/api/tiny/saldos", { separacaoId: id, itemIds: restantes });
        setSaldos((atual) => ({ ...atual, ...r.saldos }));
        setDepositos(r.depositos);
        if (!r.restantes.length) break;
        restantes = r.restantes;
      }
    } catch (e) {
      setAviso({ tipo: "erro", texto: `Saldos: ${(e as Error).message}` });
    }
    setBuscandoSaldos(false);
  }, [id]);

  // Busca os saldos uma vez, depois que as fotos terminarem (para não disputar o limite do Tiny).
  useEffect(() => {
    if (saldosIniciados.current || !itens.length || itens.some((i) => !i.imagem_consultada)) return;
    saldosIniciados.current = true;
    Promise.resolve().then(atualizarSaldos);
  }, [itens, atualizarSaldos]);

  const carregar = useCallback(async () => {
    const sb = supabase();
    const [s, i, m] = await Promise.all([
      sb.from("separacoes").select("*").eq("id", id).single(),
      sb.from("itens_separacao").select("*").eq("separacao_id", id).order("ordem"),
      sb.from("movimentos_estoque").select("*").eq("separacao_id", id).order("em"),
    ]);
    if (s.error) {
      setAviso({ tipo: "erro", texto: s.error.message });
      return;
    }
    setSep(s.data as Separacao);
    setItens((i.data ?? []) as ItemSeparacao[]);
    setMovimentos((m.data ?? []) as Movimento[]);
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

  // Busca as fotos que faltam em segundo plano.
  useEffect(() => {
    if (buscandoFotos.current || !itens.some((i) => !i.imagem_consultada)) return;
    buscandoFotos.current = true;
    (async () => {
      try {
        for (let n = 0; n < 10; n++) {
          const r = await api<{ pendentes: number }>("/api/tiny/imagens", { separacaoId: id });
          const { data } = await supabase().from("itens_separacao").select("id, imagem_url, imagem_consultada").eq("separacao_id", id);
          const fotos = new Map((data ?? []).map((d) => [d.id, d]));
          setItens((atual) => atual.map((i) => ({ ...i, ...(fotos.get(i.id) ?? {}) })));
          if (r.pendentes <= 0) break;
        }
      } catch {
        // Sem fotos: a separação continua normalmente.
      }
    })();
  }, [itens, id]);

  // Pode separar enquanto está em separação ou parcial (para regularizar).
  const emSeparacao = sep?.situacao === "em_separacao" || sep?.situacao === "parcial";
  const parcial = sep?.situacao === "parcial";
  const estornada = sep?.situacao === "estornada";
  const completos = itens.filter((i) => Number(i.qtd_bipada) >= Number(i.quantidade)).length;
  const tudoCompleto = itens.length > 0 && completos === itens.length;
  const algoSeparado = itens.some((i) => Number(i.qtd_bipada) > 0);
  const divergentes = itens.filter((i) => Number(i.qtd_bipada) < Number(i.quantidade));

  /** Quantidade já transferida no Tiny neste ciclo (não pode diminuir abaixo dela). */
  function transferido(itemId: string) {
    if (!sep) return 0;
    const soma = (estorno: boolean) =>
      movimentos
        .filter((m) => m.item_id === itemId && m.ciclo === sep.ciclo && m.tipo === (estorno ? "E" : "S") && m.estorno === estorno && m.deposito === depositos.origem)
        .reduce((t, m) => t + Number(m.quantidade), 0);
    return Math.round((soma(false) - soma(true)) * 1000) / 1000;
  }

  async function definirQuantidade(item: ItemSeparacao, valor: number) {
    if (!emSeparacao || !sep) return;
    if (!sep.responsavel) {
      setAviso({ tipo: "alerta", texto: "Informe o responsável pela retirada antes de separar." });
      return;
    }
    const minimo = transferido(item.id);
    const nova = Math.round(Math.min(Number(item.quantidade), Math.max(minimo, valor)) * 1000) / 1000;
    if (valor < minimo) setAviso({ tipo: "alerta", texto: `${item.descricao}: ${minimo} já foram transferidos no Tiny. Para diminuir, estorne a separação.` });
    if (nova === Number(item.qtd_bipada)) return;
    await registrar(item, nova, item.codigo, Math.round((nova - Number(item.qtd_bipada)) * 1000) / 1000);
    if (nova >= Number(item.quantidade)) setAviso({ tipo: "ok", texto: `${item.descricao}: separação confirmada (${nova} de ${Number(item.quantidade)}).` });
  }

  async function registrar(item: ItemSeparacao, novaQtd: number, codigo: string, qtdLeitura: number) {
    const responsavel = sep?.responsavel ?? "";
    // Separar de novo tira a marca de estornado.
    const estornado = novaQtd > 0 ? false : item.estornado;
    setItens((atual) => atual.map((i) => (i.id === item.id ? { ...i, qtd_bipada: novaQtd, responsavel, estornado } : i)));
    const sb = supabase();
    const [{ error }] = await Promise.all([
      sb.from("itens_separacao").update({ qtd_bipada: novaQtd, responsavel, estornado: Boolean(estornado) }).eq("id", item.id),
      sb.from("leituras_separacao").insert({ separacao_id: id, item_id: item.id, codigo, quantidade: qtdLeitura, responsavel }),
    ]);
    if (error) setAviso({ tipo: "erro", texto: error.message });
  }

  async function lerCodigo(e: React.FormEvent) {
    e.preventDefault();
    const codigo = leitura.trim().toUpperCase();
    setLeitura("");
    if (!codigo || !emSeparacao) return;
    if (!sep?.responsavel) {
      setAviso({ tipo: "alerta", texto: "Informe o responsável pela retirada antes de bipar." });
      return;
    }
    const doCodigo = itens.filter((i) => i.codigo.trim().toUpperCase() === codigo);
    if (!doCodigo.length) {
      setAviso({ tipo: "erro", texto: `O código ${codigo} não pertence a este P.V.` });
      return;
    }
    const item = doCodigo.find((i) => Number(i.qtd_bipada) < Number(i.quantidade));
    if (!item) {
      setAviso({ tipo: "alerta", texto: `${codigo}: a quantidade já está completa.` });
      return;
    }
    const nova = Math.min(Number(item.quantidade), Number(item.qtd_bipada) + 1);
    await registrar(item, nova, codigo, Math.round((nova - Number(item.qtd_bipada)) * 1000) / 1000);
    setAviso({ tipo: "ok", texto: `${item.descricao}: ${nova} de ${Number(item.quantidade)}` });
  }

  type Sincronizacao = { adicionados?: number; alterados?: number; removidos?: number; conferir?: string[] };
  function avisoSincronizacao(r: Sincronizacao) {
    const partes = [
      r.adicionados ? `${r.adicionados} item(ns) novo(s)` : "",
      r.alterados ? `${r.alterados} quantidade(s) alterada(s)` : "",
      r.removidos ? `${r.removidos} item(ns) retirado(s) do pedido` : "",
    ].filter(Boolean);
    const conferir = r.conferir?.length ? ` Conferir: ${r.conferir.join(", ")} saíram do pedido no Tiny, mas já tinham quantidade separada.` : "";
    setAviso(
      partes.length || conferir
        ? { tipo: "alerta", texto: `P.V atualizado com o Tiny: ${partes.join(", ") || "sem itens novos"}.${conferir}` }
        : { tipo: "ok", texto: "O P.V já está igual ao Tiny." },
    );
  }

  // Volta da tela inicial depois de buscar de novo um P.V já importado.
  useEffect(() => {
    const chave = `sincronizacao-${id}`;
    const salvo = sessionStorage.getItem(chave);
    if (!salvo) return;
    sessionStorage.removeItem(chave);
    Promise.resolve().then(() => avisoSincronizacao(JSON.parse(salvo)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function atualizarDoTiny() {
    if (!sep) return;
    setAviso(null);
    setOcupado("Buscando as alterações do P.V no Tiny...");
    try {
      const r = await api<Sincronizacao>("/api/tiny/separacao", { empresaId: sep.empresa_id, numero: sep.numero_pv });
      await carregar();
      avisoSincronizacao(r);
      // Itens novos: busca fotos e saldos de novo.
      buscandoFotos.current = false;
      saldosIniciados.current = false;
    } catch (e) {
      setAviso({ tipo: "erro", texto: (e as Error).message });
    }
    setOcupado("");
  }

  async function salvarResponsavel(valor: string) {
    if (!sep || valor === sep.responsavel) return;
    setSep({ ...sep, responsavel: valor });
    await supabase().from("separacoes").update({ responsavel: valor }).eq("id", sep.id);
  }

  async function executar(acao: "finalizar" | "estornar", item?: ItemSeparacao) {
    setAviso(null);
    try {
      for (let n = 0; n < 20; n++) {
        setOcupado(acao === "finalizar" ? "Transferindo no Tiny (almoxarifado → Oficina)..." : item ? `Estornando ${item.codigo} no Tiny...` : "Lançando o estorno no Tiny...");
        const r = await api<{ pendentes: number; parcial?: boolean; divergentes?: number; situacao?: string }>("/api/tiny/finalizar", { separacaoId: id, acao, itemId: item?.id });
        await carregar();
        if (r.pendentes <= 0) {
          atualizarSaldos();
          if (item) {
            setAviso({
              tipo: "alerta",
              texto:
                r.situacao === "estornada"
                  ? `${item.descricao}: estornado. Não sobrou nenhum item transferido, então a separação ficou como estornada.`
                  : `${item.descricao}: estornado. A separação ficou como parcial; separe de novo e clique em "Regularizar" se precisar.`,
            });
          } else if (r.parcial) {
            setAviso({
              tipo: "alerta",
              texto: `Separação PARCIAL: o que foi separado já foi transferido, mas ${r.divergentes} item(ns) estão com a quantidade diferente do pedido. Verifique e, quando completar, clique em "Regularizar".`,
            });
          } else {
            setAviso({ tipo: "ok", texto: acao === "finalizar" ? "Separação finalizada e estoque transferido." : "Transferências estornadas." });
          }
          break;
        }
      }
    } catch (e) {
      setAviso({ tipo: "erro", texto: `${(e as Error).message} O que já foi lançado está registrado; tente de novo para continuar.` });
      await carregar();
    }
    setOcupado("");
  }

  async function finalizar() {
    let msg = "Finalizar a separação e transferir o estoque do almoxarifado para a Oficina no Tiny?";
    if (divergentes.length) {
      const lista = divergentes
        .slice(0, 12)
        .map((i) => `• ${i.codigo} ${i.descricao.slice(0, 40)}: separado ${Number(i.qtd_bipada)} de ${Number(i.quantidade)}`)
        .join("\n");
      msg =
        `ATENÇÃO: ${divergentes.length} item(ns) com a quantidade diferente do pedido. Verifique:\n\n${lista}` +
        (divergentes.length > 12 ? `\n... e mais ${divergentes.length - 12}` : "") +
        `\n\nSe continuar, só o que foi separado será transferido e a separação ficará como SEPARADA PARCIAL até ser regularizada. Continuar?`;
    }
    if (confirm(msg)) await executar("finalizar");
  }

  async function reabrir() {
    if (!sep || !confirm("Reabrir a separação para corrigir e finalizar de novo?")) return;
    await supabase().from("separacoes").update({ situacao: "em_separacao", ciclo: sep.ciclo + 1, finalizada_em: null }).eq("id", sep.id);
    await carregar();
  }

  if (!sep) return aviso ? <p className="text-sm text-red-600">{aviso.texto}</p> : <Carregando texto="Carregando a separação..." />;

  const corAviso = aviso?.tipo === "ok" ? "border-green-300 bg-green-50 text-green-800" : aviso?.tipo === "alerta" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-red-300 bg-red-50 text-red-800";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/almoxarifado" className="text-sm text-slate-500 hover:underline">← Almoxarifado</Link>
        <h1 className="text-xl font-semibold">P.V {sep.numero_pv} <span className="text-base font-normal text-slate-500">({NOME_EMPRESA[sep.empresa_id]})</span></h1>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${parcial ? "bg-orange-500 text-white" : estornada ? "bg-yellow-400 text-yellow-950" : emSeparacao ? "bg-amber-100 text-amber-800" : sep.situacao === "finalizada" ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}>
          {ROTULO_SEPARACAO[sep.situacao]}
        </span>
        <span className="ml-auto text-sm tabular-nums text-slate-600">{completos} de {itens.length} itens completos</span>
      </div>

      <div className="cartao grid gap-3 text-sm md:grid-cols-4">
        <div><span className="rotulo">Cliente</span>{sep.cliente || "-"}</div>
        <div><span className="rotulo">Data do pedido</span>{sep.data_pedido || "-"}</div>
        <div className="md:col-span-2"><span className="rotulo">Observação interna</span><span className="whitespace-pre-wrap">{sep.observacao_interna || "Não informada"}</span></div>
      </div>

      {parcial && (
        <div className="rounded border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900">
          <b>Separação parcial.</b> {divergentes.length} item(ns) ainda com quantidade diferente do pedido (em laranja abaixo). O que já foi separado está transferido.
          Complete as quantidades e clique em <b>Regularizar</b> para transferir a diferença.
        </div>
      )}

      {emSeparacao && (
        <div className="cartao grid gap-3 md:grid-cols-3">
          <div>
            <label className="rotulo">Responsável pela retirada</label>
            <input className="campo" defaultValue={sep.responsavel} onBlur={(e) => salvarResponsavel(e.target.value.trim())} onKeyDown={(e) => e.key === "Enter" && leitor.current?.focus()} />
          </div>
          <form onSubmit={lerCodigo} className="md:col-span-2">
            <label className="rotulo">Leitor de código de barras / SKU</label>
            <input ref={leitor} className="campo font-mono text-lg" autoFocus placeholder="Bipe ou digite o SKU e tecle Enter" value={leitura} onChange={(e) => setLeitura(e.target.value)} />
          </form>
        </div>
      )}

      {aviso && <div className={`rounded border p-3 text-sm font-medium ${corAviso}`}>{aviso.texto}</div>}
      {ocupado && <Bloqueio texto={ocupado} />}
      {!ocupado && itens.some((i) => !i.imagem_consultada) && <Carregando texto="Buscando as fotos dos produtos no Tiny..." />}
      {!ocupado && buscandoSaldos && <Carregando texto="Buscando os saldos de estoque no Tiny..." />}

      <div className="cartao overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="px-2 py-2">Foto</th><th className="px-2 py-2">Descrição</th><th className="px-2 py-2">SKU</th><th className="px-2 py-2">Localização</th><th className="px-2 py-2 text-right" title="Saldo atual no Tiny">{depositos.origem}</th><th className="px-2 py-2 text-right" title="Saldo atual no Tiny">{depositos.destino}</th><th className="px-2 py-2 text-right">Qtd</th><th className="px-2 py-2 text-center">Separado</th><th className="px-2 py-2">Responsável</th></tr>
          </thead>
          <tbody>
            {itens.map((i) => {
              const completo = Number(i.qtd_bipada) >= Number(i.quantidade);
              const minimo = transferido(i.id);
              // Estornado: volta para amarelo, marcado como estornado (até ser separado de novo).
              const estornado = Boolean(i.estornado) && Number(i.qtd_bipada) === 0;
              const podeEstornar = (parcial || sep.situacao === "finalizada") && minimo > 0;
              return (
                <tr key={i.id} className={`border-b last:border-0 ${estornado ? "bg-yellow-200 text-yellow-950" : completo ? "bg-green-700 text-white" : parcial ? "bg-orange-100" : Number(i.qtd_bipada) > 0 ? "bg-amber-50" : ""}`}>
                  <td className="px-2 py-1">
                    {i.imagem_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={i.imagem_url} alt={i.descricao} className="h-14 w-14 cursor-zoom-in rounded border bg-white object-contain" onClick={() => setFotoGrande(i.imagem_url)} />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded border border-dashed text-[10px] text-slate-400">{i.imagem_consultada ? "sem foto" : "..."}</div>
                    )}
                  </td>
                  <td className="px-2 py-1">{i.descricao}</td>
                  <td className="px-2 py-1 font-mono text-xs">{i.codigo}</td>
                  <td className="px-2 py-1">{i.localizacao}</td>
                  <td className="px-2 py-1 text-right tabular-nums" title={saldos[i.id]?.erro}>{mostrarSaldo(saldos[i.id]?.origem, saldos[i.id], buscandoSaldos, !completo && emSeparacao && (saldos[i.id]?.origem ?? 0) < Number(i.quantidade) - Number(i.qtd_bipada))}</td>
                  <td className="px-2 py-1 text-right tabular-nums" title={saldos[i.id]?.erro}>{mostrarSaldo(saldos[i.id]?.destino, saldos[i.id], buscandoSaldos, false)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{Number(i.quantidade).toLocaleString("pt-BR")}</td>
                  <td className="px-2 py-1">
                    <div className="flex items-center justify-center gap-1">
                      {emSeparacao && (
                        <button
                          type="button"
                          title="Menos 1"
                          className="flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-lg font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          disabled={Number(i.qtd_bipada) <= minimo}
                          onClick={() => definirQuantidade(i, Number(i.qtd_bipada) - 1)}
                        >
                          −
                        </button>
                      )}
                      <input
                        key={`${i.id}-${i.qtd_bipada}`}
                        className="w-14 rounded border border-slate-300 bg-white px-1 py-1 text-center font-semibold tabular-nums text-slate-900 disabled:border-transparent disabled:bg-transparent disabled:text-inherit"
                        inputMode="decimal"
                        disabled={!emSeparacao}
                        defaultValue={Number(i.qtd_bipada).toLocaleString("pt-BR")}
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                        onBlur={(e) => {
                          const v = lerValor(e.target.value);
                          if (v === null || v === Number(i.qtd_bipada)) {
                            e.target.value = Number(i.qtd_bipada).toLocaleString("pt-BR");
                            return;
                          }
                          definirQuantidade(i, v);
                        }}
                      />
                      {emSeparacao && (
                        <button
                          type="button"
                          title="Mais 1"
                          className="flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-lg font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          disabled={completo}
                          onClick={() => definirQuantidade(i, Number(i.qtd_bipada) + 1)}
                        >
                          +
                        </button>
                      )}
                      {estornado ? (
                        <span className="rounded bg-yellow-600 px-1.5 py-0.5 text-[10px] font-bold text-white">ESTORNADO</span>
                      ) : (
                        <span className="w-5 text-center text-lg" title={completo ? "Separação confirmada" : "Quantidade incompleta"}>{completo ? "✓" : ""}</span>
                      )}
                      {podeEstornar && (
                        <button
                          type="button"
                          title={`Estornar ${minimo} transferido(s) deste item no Tiny`}
                          className="ml-1 rounded border border-red-300 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
                          disabled={Boolean(ocupado)}
                          onClick={() =>
                            confirm(`Estornar o item ${i.codigo} (${i.descricao})?\n\n${minimo.toLocaleString("pt-BR")} unidade(s) voltam da ${depositos.destino} para o ${depositos.origem} no Tiny.`) &&
                            executar("estornar", i)
                          }
                        >
                          Estornar
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-1 text-xs">{i.responsavel}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        {sep.situacao !== "estornada" && (
          <button className="botao-secundario" disabled={Boolean(ocupado)} onClick={atualizarDoTiny} title="Traz itens novos e quantidades alteradas no P.V do Tiny">
            Atualizar do Tiny
          </button>
        )}
        <button className="botao-secundario" disabled={buscandoSaldos} onClick={atualizarSaldos}>{buscandoSaldos ? <><Spinner className="h-4 w-4" /> Atualizando saldos...</> : "Atualizar saldos"}</button>
        {emSeparacao && (
          <button className="botao" disabled={Boolean(ocupado) || !algoSeparado} onClick={finalizar}>
            {parcial ? (tudoCompleto ? "Regularizar e concluir" : "Regularizar") : tudoCompleto ? "Finalizar e transferir estoque" : "Finalizar (parcial)"}
          </button>
        )}
        {(sep.situacao === "finalizada" || parcial) && (
          <>
            <Link href={`/almoxarifado/${sep.id}/comprovante`} className="botao">Comprovante de retirada</Link>
            <button className="botao-perigo" disabled={Boolean(ocupado)} onClick={() => confirm("Estornar TODOS os itens transferidos desta separação no Tiny?") && executar("estornar")}>Estornar tudo</button>
          </>
        )}
        {sep.situacao === "estornada" && <button className="botao-secundario" onClick={reabrir}>Reabrir separação</button>}
      </div>

      {movimentos.length > 0 && (
        <div className="cartao overflow-x-auto p-0">
          <h2 className="border-b px-3 py-2 text-sm font-semibold">Lançamentos no Tiny</h2>
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">Data</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2">Depósito</th><th className="px-3 py-2 text-right">Qtd</th><th className="px-3 py-2 text-right">Saldo depois</th><th className="px-3 py-2">Obs.</th></tr>
            </thead>
            <tbody>
              {movimentos.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="px-3 py-1">{new Date(m.em).toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-1 font-mono text-xs">{m.codigo}</td>
                  <td className="px-3 py-1">{m.tipo === "S" ? "Saída" : "Entrada"}{m.estorno && " (estorno)"}</td>
                  <td className="px-3 py-1">{m.deposito}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{Number(m.quantidade)}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{m.saldo ?? "-"}</td>
                  <td className="px-3 py-1 text-xs text-slate-500">{m.observacao}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {fotoGrande && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setFotoGrande("")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fotoGrande} alt="" className="max-h-full max-w-full rounded bg-white" />
        </div>
      )}
    </div>
  );
}

function mostrarSaldo(valor: number | null | undefined, saldo: Saldo | undefined, carregando: boolean, falta: boolean) {
  if (!saldo) return <span className="text-slate-400">{carregando ? "..." : "-"}</span>;
  if (saldo.erro) return <span className="text-red-500">erro</span>;
  if (valor === null || valor === undefined) return <span className="text-slate-400">-</span>;
  return <span className={falta ? "rounded bg-red-600 px-1 font-semibold text-white" : ""}>{valor}</span>;
}
