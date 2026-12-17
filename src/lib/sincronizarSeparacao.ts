/**
 * Compara os itens do P.V no Tiny com os itens já importados e diz o que mudar:
 * itens novos, quantidades alteradas e itens que saíram do pedido.
 * A quantidade vem do pedido de venda (que é o que a pessoa edita no Tiny);
 * a separação do Tiny completa com a localização.
 */

export type ItemTiny = { codigo?: string; descricao?: string; quantidade?: string | number; localizacao?: string; idProduto?: string };

export type ItemAtual = { id: string; codigo: string; descricao: string; quantidade: number; qtd_bipada: number; ordem: number };

export type ItemNovo = { codigo: string; descricao: string; quantidade: number; localizacao: string; idProduto: string };

export type PlanoSincronizacao = {
  inserir: ItemNovo[];
  atualizar: { id: string; quantidade: number; antes: number; codigo: string }[];
  remover: string[];
  /** Saíram do pedido, mas já tinham quantidade separada: ficam para conferir. */
  conferir: { id: string; codigo: string }[];
};

const chave = (codigo: string | undefined, descricao: string | undefined) =>
  String(codigo ?? "").trim().toUpperCase() || `#${String(descricao ?? "").trim().toUpperCase()}`;

const numero = (v: unknown) => {
  const n = Number(String(v ?? "0").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
};

export function planejarSincronizacao(itensSeparacao: ItemTiny[], itensPedido: ItemTiny[], atuais: ItemAtual[]): PlanoSincronizacao {
  // 1. O que o P.V tem hoje, somado por código.
  const alvo = new Map<string, ItemNovo>();
  const somar = (lista: ItemTiny[], origem: "sep" | "pedido") => {
    const vistos = new Map<string, number>();
    for (const i of lista) {
      const k = chave(i.codigo, i.descricao);
      vistos.set(k, (vistos.get(k) ?? 0) + numero(i.quantidade));
      const atual = alvo.get(k);
      alvo.set(k, {
        codigo: String(i.codigo ?? atual?.codigo ?? "").trim(),
        descricao: String(i.descricao || atual?.descricao || ""),
        quantidade: 0,
        localizacao: String(atual?.localizacao || i.localizacao || ""),
        idProduto: String(atual?.idProduto || i.idProduto || ""),
      });
    }
    for (const [k, q] of vistos) {
      const a = alvo.get(k)!;
      // A quantidade do pedido vale mais que a da separação.
      if (origem === "pedido" || a.quantidade === 0) a.quantidade = q;
    }
  };
  somar(itensSeparacao, "sep");
  somar(itensPedido, "pedido");
  // Um item só sai quando não está nem na separação nem no pedido
  // (assim itens de kit, que só aparecem na separação, ficam).

  // 2. Compara com o que já está no sistema.
  const plano: PlanoSincronizacao = { inserir: [], atualizar: [], remover: [], conferir: [] };
  const porChave = new Map<string, ItemAtual[]>();
  for (const a of [...atuais].sort((x, y) => x.ordem - y.ordem)) {
    const k = chave(a.codigo, a.descricao);
    porChave.set(k, [...(porChave.get(k) ?? []), a]);
  }

  for (const [k, novo] of alvo) {
    const linhas = porChave.get(k);
    if (!linhas) {
      if (novo.quantidade > 0) plano.inserir.push(novo);
      continue;
    }
    const total = linhas.reduce((s, l) => s + Number(l.quantidade), 0);
    if (Math.abs(total - novo.quantidade) < 0.0005) continue;
    // Ajusta a primeira linha do código; as outras ficam como estão.
    const [primeira, ...resto] = linhas;
    const quantidade = Math.round((novo.quantidade - resto.reduce((s, l) => s + Number(l.quantidade), 0)) * 1000) / 1000;
    if (quantidade > 0) plano.atualizar.push({ id: primeira.id, quantidade, antes: Number(primeira.quantidade), codigo: primeira.codigo });
  }

  for (const [k, linhas] of porChave) {
    if (alvo.has(k)) continue;
    for (const l of linhas) {
      if (Number(l.qtd_bipada) > 0) plano.conferir.push({ id: l.id, codigo: l.codigo });
      else plano.remover.push(l.id);
    }
  }
  return plano;
}
