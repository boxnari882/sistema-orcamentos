import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { estoqueDoProduto, idDoProduto, obterProduto, saldoNoDeposito } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/** Busca um insumo pelo SKU no Tiny (nome, foto e saldo no depósito de insumos) e guarda no catálogo. */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  try {
    const { empresaId, codigo } = await request.json();
    const emp = Number(empresaId);
    const sku = String(codigo ?? "").trim();
    if (![1, 2].includes(emp) || !sku) return Response.json({ erro: "Escolha a empresa e informe o SKU." }, { status: 400 });

    const { data: empresa } = await db.from("empresas").select("deposito_insumos").eq("id", emp).single();
    const deposito: string = empresa?.deposito_insumos ?? "Uso e Consumo";

    const { data: cache } = await db.from("insumos").select("id_produto").eq("empresa_id", emp).ilike("codigo", sku).maybeSingle();
    const idProduto = cache?.id_produto || (await idDoProduto(emp, sku));
    const produto = await obterProduto(emp, idProduto);
    const estoque = await estoqueDoProduto(emp, idProduto);
    const saldo = saldoNoDeposito(estoque, deposito);

    const insumo = {
      empresa_id: emp,
      codigo: produto.codigo || sku,
      id_produto: idProduto,
      nome: produto.nome,
      unidade: produto.unidade,
      imagem_url: produto.imagem,
      saldo,
      saldo_em: new Date().toISOString(),
      ativo: true,
    };
    const { error } = await db.from("insumos").upsert(insumo);
    if (error) throw error;
    return Response.json({ insumo, deposito, temDeposito: saldo !== null });
  } catch (e) {
    return respostaErro(e);
  }
}
