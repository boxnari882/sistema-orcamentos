import { normalizarPlaca } from "@/lib/formato";
import { placasNoTexto } from "@/lib/placa";
import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { ErroTiny, dataTiny, dataTinyParaIso, listarPedidos, observacoesDoPedido } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/** Período em que a placa é procurada nos pedidos do Tiny. */
const DIAS = 120;

/**
 * Procura a placa no campo Observações dos pedidos de venda do Tiny (JR e B&B).
 * Os pedidos lidos ficam guardados em pedidos_tiny; só os novos são consultados.
 * Trabalha por até ~40 s; o navegador chama de novo (listar: false) enquanto houver pendentes.
 */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  const db = auth.admin;
  const inicio = Date.now();
  try {
    const { placa, listar } = await request.json();
    const p = normalizarPlaca(String(placa ?? ""));
    if (p.length !== 7) return Response.json({ erro: "Placa inválida." }, { status: 400 });

    const desde = new Date();
    desde.setDate(desde.getDate() - DIAS);
    const desdeIso = desde.toISOString().slice(0, 10);
    const avisos: string[] = [];

    // 1. Lista os pedidos do período e guarda os novos (sem apagar as observações já lidas).
    if (listar) {
      for (const empresaId of [1, 2]) {
        try {
          const pedidos = await listarPedidos(empresaId, dataTiny(desde), dataTiny(new Date()));
          for (let i = 0; i < pedidos.length; i += 500) {
            const { error } = await db.from("pedidos_tiny").upsert(
              pedidos.slice(i, i + 500).map((x) => ({
                empresa_id: empresaId,
                id_pedido: String(x.id),
                numero: String(x.numero),
                data_pedido: dataTinyParaIso(x.data_pedido),
                cliente: x.nome ?? "",
                situacao: x.situacao ?? "",
              })),
              { onConflict: "empresa_id,id_pedido" },
            );
            if (error) throw error;
          }
        } catch (e) {
          if (e instanceof ErroTiny) avisos.push(`${empresaId === 1 ? "JR" : "B&B"}: ${e.message}`);
          else throw e;
        }
      }
    }

    // 2. Lê as observações dos pedidos ainda não lidos (e relê os recentes sem placa, que podem ter sido editados).
    const umaHora = new Date(Date.now() - 3_600_000).toISOString();
    const semana = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    const { data: aLer, error: el } = await db
      .from("pedidos_tiny")
      .select("empresa_id, id_pedido")
      .gte("data_pedido", desdeIso)
      .or(`obs_lida.eq.false,and(placas.eq.{},data_pedido.gte.${semana},consultado_em.lt."${umaHora}")`)
      .order("data_pedido", { ascending: false })
      .limit(1000);
    if (el) throw el;

    let lidos = 0;
    for (const x of aLer ?? []) {
      if (Date.now() - inicio > 40_000) break;
      try {
        const obs = await observacoesDoPedido(x.empresa_id, x.id_pedido);
        await db
          .from("pedidos_tiny")
          .update({ observacoes: obs.slice(0, 2000), placas: placasNoTexto(obs), obs_lida: true, consultado_em: new Date().toISOString() })
          .eq("empresa_id", x.empresa_id)
          .eq("id_pedido", x.id_pedido);
        lidos++;
      } catch (e) {
        if (e instanceof ErroTiny && e.codigo === 6) break; // limite do Tiny: continua na próxima chamada
        if (e instanceof ErroTiny) {
          // Pedido que não abre: marca como lido para não travar a busca.
          await db.from("pedidos_tiny").update({ obs_lida: true, consultado_em: new Date().toISOString() }).eq("empresa_id", x.empresa_id).eq("id_pedido", x.id_pedido);
          lidos++;
          continue;
        }
        throw e;
      }
    }
    const pendentes = Math.max(0, (aLer?.length ?? 0) - lidos);

    // 3. Pedidos com a placa.
    const { data: achados, error: ea } = await db
      .from("pedidos_tiny")
      .select("empresa_id, numero, data_pedido, cliente, situacao")
      .contains("placas", [p])
      .gte("data_pedido", desdeIso)
      .order("data_pedido", { ascending: false });
    if (ea) throw ea;

    const { count: total } = await db.from("pedidos_tiny").select("id_pedido", { count: "exact", head: true }).gte("data_pedido", desdeIso);

    return Response.json({ pedidos: achados ?? [], pendentes, total: total ?? 0, avisos, dias: DIAS });
  } catch (e) {
    return respostaErro(e);
  }
}
