"use client";

import { supabase } from "@/lib/supabase";

/**
 * Pergunta e exclui o orçamento com seus itens e cotações (em cascata no banco).
 * Devolve true se excluiu. Lança erro se o banco recusar.
 */
export async function excluirOrcamento(orcamento: { id: string; numero: string }, totalItens: number): Promise<boolean> {
  const aviso =
    `Excluir o orçamento ${orcamento.numero}?\n\n` +
    `${totalItens} item(ns) e as cotações dele também serão apagados. Isso não pode ser desfeito.\n` +
    `(Se quiser só tirar da lista, use "Arquivado".)`;
  if (!confirm(aviso)) return false;
  const { data, error } = await supabase().from("orcamentos").delete().eq("id", orcamento.id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("O orçamento não foi excluído. Verifique sua permissão ou recarregue a página.");
  return true;
}
