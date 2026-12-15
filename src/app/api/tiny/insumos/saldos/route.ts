import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { estoqueDoProduto, saldoNoDeposito } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/** Atualiza o saldo dos insumos do catálogo (os mais antigos primeiro), por até ~40 s. */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  const inicio = Date.now();
  try {
    const { empresaId, desde } = await request.json();
    const emp = Number(empresaId);
    const { data: empresa } = await db.from("empresas").select("deposito_insumos").eq("id", emp).single();
    const deposito: string = empresa?.deposito_insumos ?? "Uso e Consumo";

    // "desde": só os que não foram atualizados depois deste momento (o início da atualização).
    let q = db.from("insumos").select("codigo, id_produto").eq("empresa_id", emp).eq("ativo", true).order("saldo_em", { ascending: true, nullsFirst: true });
    if (desde) q = q.or(`saldo_em.is.null,saldo_em.lt.${desde}`);
    const { data: lista } = await q;

    let feitos = 0;
    for (const i of lista ?? []) {
      if (Date.now() - inicio > 40_000) break;
      try {
        const est = await estoqueDoProduto(emp, i.id_produto);
        await db.from("insumos").update({ saldo: saldoNoDeposito(est, deposito), saldo_em: new Date().toISOString() }).eq("empresa_id", emp).eq("codigo", i.codigo);
      } catch {
        await db.from("insumos").update({ saldo_em: new Date().toISOString() }).eq("empresa_id", emp).eq("codigo", i.codigo);
      }
      feitos++;
    }
    return Response.json({ feitos, restantes: (lista?.length ?? 0) - feitos, deposito });
  } catch (e) {
    return respostaErro(e);
  }
}
