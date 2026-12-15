import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { estoqueDoProduto, idDoProduto } from "@/lib/servidor/tiny";

export const maxDuration = 60;

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Saldo atual de cada item nos depósitos de origem (almoxarifado) e destino (Oficina).
 * Consulta ao vivo no Tiny, por até ~40 s; devolve os itens que faltaram para o navegador pedir de novo.
 */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  const inicio = Date.now();
  try {
    const { separacaoId, itemIds } = await request.json();
    const { data: sep } = await db.from("separacoes").select("empresa_id").eq("id", separacaoId).single();
    if (!sep) return Response.json({ erro: "Separação não encontrada." }, { status: 404 });
    const { data: emp } = await db.from("empresas").select("deposito_origem, deposito_destino").eq("id", sep.empresa_id).single();
    const origem: string = emp?.deposito_origem ?? "almoxarifado";
    const destino: string = emp?.deposito_destino ?? "Oficina";

    let q = db.from("itens_separacao").select("id, codigo, id_produto").eq("separacao_id", separacaoId).order("ordem");
    if (Array.isArray(itemIds) && itemIds.length) q = q.in("id", itemIds);
    const { data: itens } = await q;

    const saldos: Record<string, { origem: number | null; destino: number | null; erro?: string }> = {};
    const restantes: string[] = [];
    const porProduto = new Map<string, { origem: number | null; destino: number | null }>();

    for (const item of itens ?? []) {
      if (Date.now() - inicio > 40_000) {
        restantes.push(item.id);
        continue;
      }
      try {
        let idProduto = item.id_produto;
        if (!idProduto) {
          idProduto = await idDoProduto(sep.empresa_id, item.codigo);
          await db.from("itens_separacao").update({ id_produto: idProduto }).eq("id", item.id);
        }
        let s = porProduto.get(idProduto);
        if (!s) {
          const est = await estoqueDoProduto(sep.empresa_id, idProduto);
          const dep = (nome: string) => est.depositos.find((d) => igual(d.nome, nome))?.saldo ?? null;
          s = { origem: dep(origem), destino: dep(destino) };
          porProduto.set(idProduto, s);
        }
        saldos[item.id] = s;
      } catch (e) {
        saldos[item.id] = { origem: null, destino: null, erro: (e as Error).message };
      }
    }
    return Response.json({ saldos, restantes, depositos: { origem, destino } });
  } catch (e) {
    return respostaErro(e);
  }
}
