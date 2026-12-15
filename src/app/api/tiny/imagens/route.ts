import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { idDoProduto, imagemDoProduto } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/** Busca as fotos que faltam. Trabalha por até ~40 s e diz quantas ainda faltam. */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  const inicio = Date.now();
  try {
    const { separacaoId } = await request.json();
    const { data: sep } = await db.from("separacoes").select("empresa_id").eq("id", separacaoId).single();
    if (!sep) return Response.json({ erro: "Separação não encontrada." }, { status: 404 });
    const { data: itens } = await db.from("itens_separacao").select("id, codigo, id_produto, descricao").eq("separacao_id", separacaoId).eq("imagem_consultada", false);

    let feitos = 0;
    for (const item of itens ?? []) {
      if (Date.now() - inicio > 40_000) break;
      let idProduto = item.id_produto;
      let imagem = "";
      try {
        if (!idProduto && item.codigo) idProduto = await idDoProduto(sep.empresa_id, item.codigo);
        if (idProduto) imagem = await imagemDoProduto(sep.empresa_id, idProduto);
      } catch {
        // Produto sem cadastro ou sem foto: segue sem imagem.
      }
      await db.from("itens_separacao").update({ id_produto: idProduto ?? "", imagem_url: imagem, imagem_consultada: true }).eq("id", item.id);
      if (item.codigo && idProduto) {
        await db.from("produtos_tiny").upsert({
          empresa_id: sep.empresa_id,
          codigo: item.codigo,
          id_produto: idProduto,
          descricao: item.descricao,
          imagem_url: imagem,
          consultado_em: new Date().toISOString(),
        });
      }
      feitos++;
    }
    return Response.json({ feitos, pendentes: (itens?.length ?? 0) - feitos });
  } catch (e) {
    return respostaErro(e);
  }
}
