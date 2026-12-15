import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { alterarSituacaoSeparacao, buscarPedidoPorNumero, localizarSeparacao, nomeCliente, obterSeparacao } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/**
 * Carrega a separação do P.V no sistema (depois da confirmação do usuário)
 * e muda a situação no Tiny para "Em separação". Se já existir, devolve a existente.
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

    const { data: existente } = await db.from("separacoes").select("id").eq("empresa_id", emp).eq("id_separacao", idSeparacao).maybeSingle();
    if (existente) return Response.json({ id: existente.id, jaExistia: true });

    const sep = await obterSeparacao(emp, idSeparacao);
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
