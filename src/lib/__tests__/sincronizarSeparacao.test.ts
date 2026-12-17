import { describe, expect, it } from "vitest";
import { planejarSincronizacao, type ItemAtual } from "../sincronizarSeparacao";

const atual = (id: string, codigo: string, quantidade: number, qtd_bipada = 0, ordem = 0): ItemAtual => ({ id, codigo, descricao: codigo, quantidade, qtd_bipada, ordem });

describe("planejarSincronizacao", () => {
  it("acrescenta itens novos do pedido", () => {
    const p = planejarSincronizacao(
      [{ codigo: "A", quantidade: 1, localizacao: "P1" }],
      [{ codigo: "A", quantidade: "1.00" }, { codigo: "B", descricao: "Filtro", quantidade: "2.00" }],
      [atual("1", "A", 1)],
    );
    expect(p.inserir).toEqual([{ codigo: "B", descricao: "Filtro", quantidade: 2, localizacao: "", idProduto: "" }]);
    expect(p.atualizar).toEqual([]);
    expect(p.remover).toEqual([]);
  });

  it("atualiza a quantidade alterada no pedido", () => {
    const p = planejarSincronizacao([{ codigo: "A", quantidade: 1 }], [{ codigo: "a", quantidade: "3" }], [atual("1", "A", 1, 1)]);
    expect(p.atualizar).toEqual([{ id: "1", quantidade: 3, antes: 1, codigo: "A" }]);
  });

  it("remove o que saiu do pedido e da separação, mas guarda para conferir o que já foi separado", () => {
    const p = planejarSincronizacao([{ codigo: "K", quantidade: 1 }], [{ codigo: "A", quantidade: 1 }], [atual("1", "A", 1), atual("2", "X", 1), atual("3", "Y", 2, 1), atual("4", "K", 1)]);
    expect(p.remover).toEqual(["2"]);
    expect(p.conferir).toEqual([{ id: "3", codigo: "Y" }]);
  });

  it("sem itens do pedido, usa só a separação e não remove nada que nela está", () => {
    const p = planejarSincronizacao([{ codigo: "A", quantidade: 2 }, { codigo: "A", quantidade: 1 }], [], [atual("1", "A", 3)]);
    expect(p).toEqual({ inserir: [], atualizar: [], remover: [], conferir: [] });
  });
});
