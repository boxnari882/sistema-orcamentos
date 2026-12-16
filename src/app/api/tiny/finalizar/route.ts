import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { alterarSituacaoSeparacao, idDoProduto, lancarEstoque } from "@/lib/servidor/tiny";

export const maxDuration = 60;

type Item = { id: string; codigo: string; id_produto: string; quantidade: number; qtd_bipada: number };

const arredondar = (n: number) => Math.round(n * 1000) / 1000;

/**
 * acao "finalizar": transfere cada item separado do depósito de origem (almoxarifado)
 * para o de destino (Oficina) no Tiny. Se faltar quantidade em algum item, a separação
 * fica "parcial"; ao finalizar de novo, só a diferença é transferida.
 * acao "estornar": desfaz tudo o que foi transferido neste ciclo.
 * Os lançamentos ficam gravados e o que falta é calculado pela soma deles,
 * então chamar de novo nunca lança duas vezes.
 * Trabalha por até ~40 s; o navegador chama de novo enquanto houver pendentes.
 */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  const inicio = Date.now();
  try {
    const { separacaoId, acao, itemId } = await request.json();
    const estornar = acao === "estornar";

    const { data: sep } = await db.from("separacoes").select("*").eq("id", separacaoId).single();
    if (!sep) return Response.json({ erro: "Separação não encontrada." }, { status: 404 });
    if (estornar && !["finalizada", "parcial"].includes(sep.situacao)) return Response.json({ erro: "Só uma separação finalizada pode ser estornada." }, { status: 400 });
    if (!estornar && !["em_separacao", "parcial"].includes(sep.situacao)) return Response.json({ erro: "Esta separação já foi finalizada." }, { status: 400 });

    const { data: emp } = await db.from("empresas").select("*").eq("id", sep.empresa_id).single();
    const origem: string = emp.deposito_origem;
    const destino: string = emp.deposito_destino;

    const { data: itens } = await db.from("itens_separacao").select("id, codigo, id_produto, quantidade, qtd_bipada").eq("separacao_id", sep.id).order("ordem");
    const { data: feitos } = await db.from("movimentos_estoque").select("item_id, deposito, estorno, quantidade").eq("separacao_id", sep.id).eq("ciclo", sep.ciclo);
    const lancado = (itemId: string, deposito: string, estorno: boolean) =>
      arredondar((feitos ?? []).filter((m) => m.item_id === itemId && m.deposito === deposito && m.estorno === estorno).reduce((s, m) => s + Number(m.quantidade), 0));
    const separado = (i: Item) => arredondar(Math.min(Number(i.qtd_bipada), Number(i.quantidade)));
    // Saldo líquido já movido neste depósito (lançado menos estornado).
    const liquido = (i: Item, deposito: string) => arredondar(lancado(i.id, deposito, false) - lancado(i.id, deposito, true));
    // Quanto falta lançar: na finalização, o separado menos o líquido; no estorno, o líquido.
    const falta = (i: Item, deposito: string) => (estornar ? liquido(i, deposito) : arredondar(separado(i) - liquido(i, deposito)));

    // Na finalização: saída na origem e entrada no destino. No estorno: o contrário.
    const passos: { deposito: string; tipo: "E" | "S" }[] = estornar
      ? [{ deposito: destino, tipo: "S" }, { deposito: origem, tipo: "E" }]
      : [{ deposito: origem, tipo: "S" }, { deposito: destino, tipo: "E" }];

    const todos = (itens ?? []) as Item[];
    // Estorno de um item só, ou da separação inteira.
    const alvo = estornar && itemId ? todos.filter((i) => i.id === itemId) : todos;
    if (estornar && itemId && !alvo.length) return Response.json({ erro: "Item não encontrado nesta separação." }, { status: 404 });
    const aLancar = alvo.filter((i) => passos.some((p) => falta(i, p.deposito) > 0));
    let pendentes = 0;
    let parou = false;

    for (const item of aLancar) {
      for (const passo of passos) {
        const qtd = falta(item, passo.deposito);
        if (qtd <= 0) continue;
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
      // Os itens estornados ficam marcados e voltam a zero para poderem ser separados de novo.
      const estornados = alvo.filter((i) => Number(i.qtd_bipada) > 0 || aLancar.includes(i)).map((i) => i.id);
      if (estornados.length) await db.from("itens_separacao").update({ estornado: true, qtd_bipada: 0 }).in("id", estornados);
    }

    if (estornar && itemId) {
      // Estorno de um item: a separação fica parcial, ou estornada se não sobrou nada transferido.
      const restantes = todos.filter((i) => i.id !== itemId && passos.some((p) => liquido(i, p.deposito) > 0));
      if (restantes.length) {
        await db.from("separacoes").update({ situacao: "parcial" }).eq("id", sep.id);
      } else {
        await db.from("separacoes").update({ situacao: "estornada" }).eq("id", sep.id);
        await alterarSituacaoSeparacao(sep.empresa_id, sep.id_separacao, 4).catch(() => undefined);
      }
      return Response.json({ pendentes: 0, lancados: aLancar.length, item: true, situacao: restantes.length ? "parcial" : "estornada" });
    } else if (estornar) {
      await db.from("separacoes").update({ situacao: "estornada" }).eq("id", sep.id);
      await alterarSituacaoSeparacao(sep.empresa_id, sep.id_separacao, 4).catch(() => undefined);
    } else if (todos.some((i) => separado(i) < arredondar(Number(i.quantidade)))) {
      // Faltou quantidade: fica parcial até ser regularizada.
      await db.from("separacoes").update({ situacao: "parcial", finalizada_em: new Date().toISOString() }).eq("id", sep.id);
      const divergentes = todos.filter((i) => separado(i) < arredondar(Number(i.quantidade))).length;
      return Response.json({ pendentes: 0, lancados: aLancar.length, parcial: true, divergentes });
    } else {
      await db.from("separacoes").update({ situacao: "finalizada", finalizada_em: new Date().toISOString() }).eq("id", sep.id);
      await alterarSituacaoSeparacao(sep.empresa_id, sep.id_separacao, 3).catch(() => undefined);
      // Itens de orçamento com este P.V (mesma empresa) passam para SEPARADO.
      const empresa = Number(sep.empresa_id);
      const { data: daEmpresa } = await db.from("orcamentos").select("id").eq("empresa_id", empresa).eq("ambas_empresas", false);
      const ids = (daEmpresa ?? []).map((o) => o.id);
      if (ids.length) {
        await db.from("itens_orcamento").update({ situacao: "SEPARADO" }).eq("pv", sep.numero_pv).in("orcamento_id", ids).neq("situacao", "SEPARADO");
      }
      // Orçamentos das duas empresas: só os itens cujo P.V é desta empresa (ou sem empresa informada).
      const { data: deAmbas } = await db.from("orcamentos").select("id").eq("ambas_empresas", true);
      const idsAmbas = (deAmbas ?? []).map((o) => o.id);
      if (idsAmbas.length) {
        await db
          .from("itens_orcamento")
          .update({ situacao: "SEPARADO" })
          .eq("pv", sep.numero_pv)
          .in("orcamento_id", idsAmbas)
          .or(`pv_empresa_id.is.null,pv_empresa_id.eq.${empresa}`)
          .neq("situacao", "SEPARADO");
      }
    }
    return Response.json({ pendentes: 0, lancados: aLancar.length });
  } catch (e) {
    return respostaErro(e);
  }
}
