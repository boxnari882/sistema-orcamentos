import { describe, expect, it } from "vitest";
import { lerAba, lerNomeAba, lerSituacao } from "../planilha";

describe("lerNomeAba", () => {
  it("separa número, modelo, placa e empresa", () => {
    expect(lerNomeAba("CIL1454 SC P360  FQQ-1G73 (B&B)")).toEqual({ numero: "CIL1454", modelo: "SC P360", placa: "FQQ1G73", empresaId: 2 });
    expect(lerNomeAba("OS56 VOLVO FH420 MBI2D08N (B&B)")).toMatchObject({ numero: "OS56", modelo: "VOLVO FH420", placa: "MBI2D08" });
    expect(lerNomeAba("CIL1444 MB ATEGO 2430  MLS-2E30")).toEqual({ numero: "CIL1444", modelo: "MB ATEGO 2430", placa: "MLS2E30", empresaId: 1 });
  });
});

describe("lerSituacao", () => {
  it("converte ENTREGUE em SEPARADO e vazio em PEDIR", () => {
    expect(lerSituacao("ENTREGUE")).toBe("SEPARADO");
    expect(lerSituacao(" separado ")).toBe("SEPARADO");
    expect(lerSituacao(null)).toBe("PEDIR");
  });
});

describe("lerAba", () => {
  it("lê itens, P.V e cotações por fornecedor", () => {
    const aba = lerAba("CIL1 X ABC1D23", [
      ["QTD", "CÓDIGO", "TÍTULO", "FORNECIMENTO", "PREÇO ORIGINAL", "PREÇO LÍQUIDO", "SKU", "P.V", "SITUAÇÃO", "FORNECEDORES", "FIBRACEL", "BL"],
      [1, "5801549064 / 5801650917", "CAPÔ", "FIBRACEL", "R$ 12.192,80", "R$ 3.100,00", "", 3534, "ENTREGUE", "", 1672, 2674.6],
      [null, null, null],
    ]);
    expect(aba.itens).toHaveLength(1);
    expect(aba.itens[0]).toMatchObject({ precoOriginal: 12192.8, precoLiquido: 3100, pv: "3534", situacao: "SEPARADO" });
    expect(aba.itens[0].cotacoes).toEqual([{ fornecedor: "FIBRACEL", preco: 1672 }, { fornecedor: "BL", preco: 2674.6 }]);
  });
});
