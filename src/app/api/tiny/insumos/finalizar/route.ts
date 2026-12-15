import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { estoqueDoProduto, lancarEstoque, saldoNoDeposito } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/**
 * acao "finalizar": transfere cada insumo da retirada do depósito de insumos (Uso e Consumo)
 * para o destino (Oficina). acao "estornar": desfaz. Nunca lança duas vezes o mesmo item.
 */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  const inicio = Date.now();
  try {
    const { retiradaId, acao } = await request.json();
    const estornar = acao === "estornar";

    const { data: ret } = await db.from("retiradas_insumos").select("*").eq("id", retiradaId).single();
    if (!ret) return Response.json({ erro: "Retirada não encontrada." }, { status: 404 });
    if (estornar && ret.situacao !== "finalizada") return Response.json({ erro: "Só uma retirada finalizada pode ser estornada." }, { status: 400 });
    if (!estornar && ret.situacao !== "aberta") return Response.json({ erro: "Esta retirada já foi finalizada." }, { status: 400 });

    const { data: emp } = await db.from("empresas").select("deposito_insumos, deposito_destino").eq("id", ret.empresa_id).single();
    const origem: string = emp?.deposito_insumos ?? "Uso e Consumo";
    const destino: string = emp?.deposito_destino ?? "Oficina";

    const { data: itens } = await db.from("itens_retirada_insumos").select("*").eq("retirada_id", ret.id).order("ordem");
    const { data: feitos } = await db.from("movimentos_estoque").select("item_retirada_id, deposito, estorno").eq("retirada_id", ret.id).eq("ciclo", ret.ciclo);
    const jaFeito = (itemId: string, deposito: string) => (feitos ?? []).some((m) => m.item_retirada_id === itemId && m.deposito === deposito && m.estorno === estornar);

    const passos: { deposito: string; tipo: "E" | "S" }[] = estornar
      ? [{ deposito: destino, tipo: "S" }, { deposito: origem, tipo: "E" }]
      : [{ deposito: origem, tipo: "S" }, { deposito: destino, tipo: "E" }];

    let pendentes = 0;
    for (const item of itens ?? []) {
      for (const passo of passos) {
        if (jaFeito(item.id, passo.deposito)) continue;
        if (pendentes > 0 || Date.now() - inicio > 40_000) {
          pendentes++;
          continue;
        }
        const observacao = `${estornar ? "Estorno " : ""}Insumo ret. ${ret.numero} - ${ret.responsavel}`.slice(0, 100);
        const r = await lancarEstoque(ret.empresa_id, { idProduto: item.id_produto, tipo: passo.tipo, quantidade: Number(item.quantidade), deposito: passo.deposito, observacoes: observacao });
        const { error } = await db.from("movimentos_estoque").insert({
          retirada_id: ret.id,
          item_retirada_id: item.id,
          empresa_id: ret.empresa_id,
          numero_pv: "",
          codigo: item.codigo,
          id_produto: item.id_produto,
          ciclo: ret.ciclo,
          tipo: passo.tipo,
          deposito: passo.deposito,
          quantidade: Number(item.quantidade),
          estorno: estornar,
          tiny_id: r.tinyId,
          saldo: r.saldo,
          observacao,
          usuario: auth.usuario.id,
        });
        if (error) throw error;
      }
    }
    if (pendentes > 0) return Response.json({ pendentes });

    await db
      .from("retiradas_insumos")
      .update(estornar ? { situacao: "estornada" } : { situacao: "finalizada", finalizada_em: new Date().toISOString() })
      .eq("id", ret.id);

    // Atualiza o saldo de insumos dos produtos movimentados no catálogo.
    for (const item of itens ?? []) {
      if (Date.now() - inicio > 50_000) break;
      const est = await estoqueDoProduto(ret.empresa_id, item.id_produto).catch(() => null);
      if (est) await db.from("insumos").update({ saldo: saldoNoDeposito(est, origem), saldo_em: new Date().toISOString() }).eq("empresa_id", ret.empresa_id).eq("codigo", item.codigo);
    }
    return Response.json({ pendentes: 0 });
  } catch (e) {
    return respostaErro(e);
  }
}
