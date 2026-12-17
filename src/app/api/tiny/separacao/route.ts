import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import type { SupabaseClient } from "@supabase/supabase-js";
import { planejarSincronizacao, type ItemAtual } from "@/lib/sincronizarSeparacao";
import { alterarSituacaoSeparacao, buscarPedidoPorNumero, itensDoPedido, localizarSeparacao, nomeCliente, obterSeparacao, type PedidoTiny } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/**
 * Carrega a separação do P.V no sistema (depois da confirmação do usuário)
 * e muda a situação no Tiny para "Em separação". Se já existir, atualiza os itens
 * com o que mudou no Tiny (itens novos, quantidades e itens retirados).
 */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  try {
    const { empresaId, numero } = await request.json();
    const emp = Number(empresaId);
    const pv = String(numero ?? "").trim();
    if (![1, 2].includes(emp) || !pv) return Response.json({ erro: "Escolha a empresa e informe o P.V." }, { status: 400 });

    const pedido = await buscarPedidoPorNumero(emp, pv);
    const resumo = await localizarSeparacao(emp, pedido);
    if (!resumo) return Response.json({ erro: "O pedido existe, mas não tem separação no Tiny." }, { status: 404 });
    const idSeparacao = String(resumo.id);

    let { data: existente } = await db.from("separacoes").select("id, situacao").eq("empresa_id", emp).eq("id_separacao", idSeparacao).maybeSingle();
    if (!existente) {
      // O Tiny pode ter gerado uma nova separação para o mesmo P.V: reaproveita a do sistema.
      const { data: doPv } = await db
        .from("separacoes")
        .select("id, situacao")
        .eq("empresa_id", emp)
        .eq("numero_pv", String(pedido.numero))
        .neq("situacao", "estornada")
        .order("iniciada_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (doPv) {
        await db.from("separacoes").update({ id_separacao: idSeparacao }).eq("id", doPv.id);
        existente = doPv;
      }
    }

    const sep = await obterSeparacao(emp, idSeparacao);
    if (existente) {
      const mudancas = await sincronizar(db, emp, existente, pedido, sep.itens);
      return Response.json({ id: existente.id, jaExistia: true, ...mudancas });
    }
    const { data: nova, error } = await db
      .from("separacoes")
      .insert({
        empresa_id: emp,
        numero_pv: String(pedido.numero),
        id_pedido: String(pedido.id),
        id_separacao: idSeparacao,
        cliente: nomeCliente(pedido) || sep.destinatario || "",
        observacao_interna: pedido.obs_interna ?? "",
        data_pedido: pedido.data_pedido ?? "",
        vendedor: pedido.nome_vendedor ?? "",
        usuario: auth.usuario.id,
      })
      .select("id")
      .single();
    if (error) throw error;

    // Produtos já conhecidos: reaproveita id e foto.
    const codigos = sep.itens.map((i) => String(i.codigo ?? "").trim()).filter(Boolean);
    const { data: cache } = await db.from("produtos_tiny").select("*").eq("empresa_id", emp).in("codigo", codigos.length ? codigos : ["-"]);
    const porCodigo = new Map((cache ?? []).map((c) => [c.codigo, c]));

    const { error: ei } = await db.from("itens_separacao").insert(
      sep.itens.map((i, ordem) => {
        const codigo = String(i.codigo ?? "").trim();
        const c = porCodigo.get(codigo);
        return {
          separacao_id: nova.id,
          ordem,
          codigo,
          descricao: String(i.descricao ?? ""),
          quantidade: Number(i.quantidade ?? 0),
          localizacao: String(i.localizacao ?? ""),
          id_produto: String(i.idProduto ?? c?.id_produto ?? ""),
          imagem_url: c?.imagem_url ?? "",
          imagem_consultada: Boolean(c),
        };
      }),
    );
    if (ei) {
      await db.from("separacoes").delete().eq("id", nova.id);
      throw ei;
    }

    await alterarSituacaoSeparacao(emp, idSeparacao, 4).catch(() => undefined);
    return Response.json({ id: nova.id, jaExistia: false });
  } catch (e) {
    return respostaErro(e);
  }
}

/** Aplica no sistema o que mudou no P.V do Tiny desde a importação. */
async function sincronizar(
  db: SupabaseClient,
  emp: number,
  sep: { id: string; situacao: string },
  pedido: PedidoTiny,
  itensSeparacao: Awaited<ReturnType<typeof obterSeparacao>>["itens"],
) {
  const vazio = { adicionados: 0, alterados: 0, removidos: 0, conferir: [] as string[] };
  if (sep.situacao === "estornada") return vazio;

  const { data: atuais, error } = await db.from("itens_separacao").select("id, codigo, descricao, quantidade, qtd_bipada, ordem").eq("separacao_id", sep.id);
  if (error) throw error;
  const plano = planejarSincronizacao(itensSeparacao, itensDoPedido(pedido), (atuais ?? []) as ItemAtual[]);

  if (plano.inserir.length) {
    const codigos = plano.inserir.map((i) => i.codigo).filter(Boolean);
    const { data: cache } = await db.from("produtos_tiny").select("*").eq("empresa_id", emp).in("codigo", codigos.length ? codigos : ["-"]);
    const porCodigo = new Map((cache ?? []).map((c) => [c.codigo, c]));
    const ultimaOrdem = Math.max(-1, ...(atuais ?? []).map((a) => Number(a.ordem)));
    const { error: ei } = await db.from("itens_separacao").insert(
      plano.inserir.map((i, n) => {
        const c = porCodigo.get(i.codigo);
        return {
          separacao_id: sep.id,
          ordem: ultimaOrdem + 1 + n,
          codigo: i.codigo,
          descricao: i.descricao,
          quantidade: i.quantidade,
          localizacao: i.localizacao,
          id_produto: i.idProduto || c?.id_produto || "",
          imagem_url: c?.imagem_url ?? "",
          imagem_consultada: Boolean(c),
        };
      }),
    );
    if (ei) throw ei;
  }
  for (const a of plano.atualizar) {
    const { error: ea } = await db.from("itens_separacao").update({ quantidade: a.quantidade }).eq("id", a.id);
    if (ea) throw ea;
  }
  if (plano.remover.length) {
    const { error: er } = await db.from("itens_separacao").delete().in("id", plano.remover);
    if (er) throw er;
  }

  // Finalizada e agora falta separar algo: volta a ficar parcial para completar.
  const aumentou = plano.inserir.length > 0 || plano.atualizar.some((a) => a.quantidade > a.antes);
  if (sep.situacao === "finalizada" && aumentou) await db.from("separacoes").update({ situacao: "parcial" }).eq("id", sep.id);

  return {
    adicionados: plano.inserir.length,
    alterados: plano.atualizar.length,
    removidos: plano.remover.length,
    conferir: plano.conferir.map((c) => c.codigo),
  };
}
