import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { alterarSituacaoSeparacao, idDoProduto, lancarEstoque } from "@/lib/servidor/tiny";

export const maxDuration = 60;

type Item = { id: string; codigo: string; id_produto: string; quantidade: number; qtd_bipada: number };

/**
 * acao "finalizar": transfere cada item bipado do depósito de origem (almoxarifado)
 * para o de destino (Oficina) no Tiny. acao "estornar": desfaz as transferências.
 * Cada lançamento fica gravado, então chamar de novo nunca lança duas vezes.
 * Trabalha por até ~40 s; o navegador chama de novo enquanto houver pendentes.
 */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  const inicio = Date.now();
  try {
    const { separacaoId, acao } = await request.json();
    const estornar = acao === "estornar";

    const { data: sep } = await db.from("separacoes").select("*").eq("id", separacaoId).single();
    if (!sep) return Response.json({ erro: "Separação não encontrada." }, { status: 404 });
    if (estornar && sep.situacao !== "finalizada") return Response.json({ erro: "Só uma separação finalizada pode ser estornada." }, { status: 400 });
    if (!estornar && sep.situacao !== "em_separacao") return Response.json({ erro: "Esta separação já foi finalizada." }, { status: 400 });

    const { data: emp } = await db.from("empresas").select("*").eq("id", sep.empresa_id).single();
    const origem: string = emp.deposito_origem;
    const destino: string = emp.deposito_destino;

    const { data: itens } = await db.from("itens_separacao").select("id, codigo, id_produto, quantidade, qtd_bipada").eq("separacao_id", sep.id).order("ordem");
    const { data: feitos } = await db.from("movimentos_estoque").select("item_id, deposito, estorno").eq("separacao_id", sep.id).eq("ciclo", sep.ciclo);
    const jaFeito = (itemId: string, deposito: string, estorno: boolean) =>
      (feitos ?? []).some((m) => m.item_id === itemId && m.deposito === deposito && m.estorno === estorno);

    // Na finalização: saída na origem e entrada no destino. No estorno: o contrário.
    const passos: { deposito: string; tipo: "E" | "S" }[] = estornar
      ? [{ deposito: destino, tipo: "S" }, { deposito: origem, tipo: "E" }]
      : [{ deposito: origem, tipo: "S" }, { deposito: destino, tipo: "E" }];

    const aLancar = ((itens ?? []) as Item[]).filter((i) => Math.min(Number(i.qtd_bipada), Number(i.quantidade)) > 0);
    let pendentes = 0;
    let parou = false;

    for (const item of aLancar) {
      const qtd = Math.min(Number(item.qtd_bipada), Number(item.quantidade));
      for (const passo of passos) {
        if (jaFeito(item.id, passo.deposito, estornar)) continue;
        if (parou || Date.now() - inicio > 40_000) {
          parou = true;
          pendentes++;
          continue;
        }
        let idProduto = item.id_produto;
        if (!idProduto) {
          idProduto = await idDoProduto(sep.empresa_id, item.codigo);
          await db.from("itens_separacao").update({ id_produto: idProduto }).eq("id", item.id);
          item.id_produto = idProduto;
        }
        const observacao = `${estornar ? "Estorno " : ""}P.V ${sep.numero_pv} - ${estornar ? `${destino} -> ${origem}` : `${origem} -> ${destino}`}`;
        const r = await lancarEstoque(sep.empresa_id, { idProduto, tipo: passo.tipo, quantidade: qtd, deposito: passo.deposito, observacoes: observacao });
        const { error } = await db.from("movimentos_estoque").insert({
          separacao_id: sep.id,
          item_id: item.id,
          empresa_id: sep.empresa_id,
          numero_pv: sep.numero_pv,
          codigo: item.codigo,
          id_produto: idProduto,
          ciclo: sep.ciclo,
          tipo: passo.tipo,
          deposito: passo.deposito,
          quantidade: qtd,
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

    if (estornar) {
      await db.from("separacoes").update({ situacao: "estornada" }).eq("id", sep.id);
      await alterarSituacaoSeparacao(sep.empresa_id, sep.id_separacao, 4).catch(() => undefined);
    } else {
      await db.from("separacoes").update({ situacao: "finalizada", finalizada_em: new Date().toISOString() }).eq("id", sep.id);
      await alterarSituacaoSeparacao(sep.empresa_id, sep.id_separacao, 3).catch(() => undefined);
      // Itens de orçamento com este P.V (mesma empresa) passam para SEPARADO.
      const { data: orcs } = await db.from("orcamentos").select("id").eq("empresa_id", sep.empresa_id);
      const ids = (orcs ?? []).map((o) => o.id);
      if (ids.length) {
        await db.from("itens_orcamento").update({ situacao: "SEPARADO" }).eq("pv", sep.numero_pv).in("orcamento_id", ids).neq("situacao", "SEPARADO");
      }
    }
    return Response.json({ pendentes: 0, lancados: aLancar.length });
  } catch (e) {
    return respostaErro(e);
  }
}
