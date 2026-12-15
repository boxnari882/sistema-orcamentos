import { exigirLogin, respostaErro } from "@/lib/servidor/autenticar";
import { buscarPedidoPorNumero, localizarSeparacao, nomeCliente } from "@/lib/servidor/tiny";

export const maxDuration = 60;

/** Só consulta o P.V e a separação no Tiny. Não grava nada. */
export async function POST(request: Request) {
  const auth = await exigirLogin(request);
  if (auth.erro) return auth.erro;
  try {
    const { empresaId, numero } = await request.json();
    const emp = Number(empresaId);
    const pv = String(numero ?? "").trim();
    if (![1, 2].includes(emp) || !pv) return Response.json({ erro: "Escolha a empresa e informe o P.V." }, { status: 400 });

    const pedido = await buscarPedidoPorNumero(emp, pv);
    const sep = await localizarSeparacao(emp, pedido);
    const { data: existente } = sep
      ? await auth.admin.from("separacoes").select("id, situacao").eq("empresa_id", emp).eq("id_separacao", String(sep.id)).maybeSingle()
      : { data: null };

    return Response.json({
      pedido: String(pedido.numero),
      cliente: nomeCliente(pedido),
      dataPedido: pedido.data_pedido ?? "",
      vendedor: pedido.nome_vendedor ?? "",
      observacaoInterna: pedido.obs_interna ?? "",
      idSeparacao: sep ? String(sep.id) : null,
      situacaoTiny: sep?.situacao ?? null,
      existente,
    });
  } catch (e) {
    return respostaErro(e);
  }
}
