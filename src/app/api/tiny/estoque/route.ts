import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { estoqueDoProduto, pesquisarProdutos } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/** Consulta de estoque por código ou descrição, com saldo por depósito (até 10 produtos). */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  try {
    const { empresaId, busca } = await request.json();
    const emp = Number(empresaId);
    const termo = String(busca ?? "").trim();
    if (![1, 2].includes(emp) || termo.length < 2) return Response.json({ erro: "Escolha a empresa e digite pelo menos 2 letras." }, { status: 400 });
    const produtos = (await pesquisarProdutos(emp, termo)).slice(0, 10);
    const resultado = [];
    for (const p of produtos) {
      const est = await estoqueDoProduto(emp, String(p.id)).catch(() => null);
      resultado.push({ id: String(p.id), codigo: p.codigo ?? "", nome: p.nome ?? "", estoque: est });
    }
    return Response.json({ produtos: resultado });
  } catch (e) {
    return respostaErro(e);
  }
}
