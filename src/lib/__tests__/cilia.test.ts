import { describe, expect, it } from "vitest";
import { lerTabelaCilia, lerValor } from "../cilia";

const EXEMPLO = [
  "QTD\tCÓDIGO\tTÍTULO\tFORNECIMENTO\tPREÇO\tDESCONTO\tPREÇO LÍQUIDO",
  "1\t1424228\tAMORTECEDOR DIANT DA SUSP DA CABINE (AMORTECEDOR PNEUMÁTICO)\tOficina\tR$ 1.205,49\t-\tR$ 580,00 ↓",
  "1\t2031868\tAMORTECEDOR DO CAPÔ (AMORTECEDOR)\tOficina\tR$ 730,64\t-\tR$ 730,64",
  "1\t2008861\tARMAÇÃO DO CAPÔ (CHASSI DO CAPÔ)\tOficina\tR$ 9.275,00\t-\tR$ 3.480,00 ↓",
  "1\t0000002\tFAROL ESQ\tOficina\tR$ 820,00\t-\tR$ 820,00",
  "2\t1326935\tLANTERNA CENTRAL DO PARASOL EXTERNO (WHITE)\tOficina\tR$ 376,17\t-\tR$ 130,00 ↓",
  "",
].join("\n");

describe("lerValor", () => {
  it("lê preços no formato brasileiro", () => {
    expect(lerValor("R$ 1.205,49")).toBe(1205.49);
    expect(lerValor("R$ 580,00 ↓")).toBe(580);
    expect(lerValor("R$ 48.000,00")).toBe(48000);
  });
  it("lê preços tachados da planilha antiga", () => {
    expect(lerValor("R̶$̶ ̶2̶.̶0̶5̶6̶,̶5̶8̶")).toBe(2056.58);
  });
  it("aceita números e traço", () => {
    expect(lerValor(960)).toBe(960);
    expect(lerValor("0,50")).toBe(0.5);
    expect(lerValor("0,5")).toBe(0.5);
    expect(lerValor("-")).toBeNull();
    expect(lerValor("")).toBeNull();
    expect(lerValor("abc")).toBeNull();
  });
});

describe("lerTabelaCilia", () => {
  it("lê o formato de 7 colunas do Cilia e ignora o cabeçalho", () => {
    const { itens, erros } = lerTabelaCilia(EXEMPLO);
    expect(erros).toEqual([]);
    expect(itens).toHaveLength(5);
    expect(itens[0]).toMatchObject({
      qtd: 1,
      codigo: "1424228",
      fornecimento: "Oficina",
      precoOriginal: 1205.49,
      desconto: 0,
      precoLiquido: 580,
    });
    expect(itens[3].codigo).toBe("0000002");
    expect(itens[4].qtd).toBe(2);
  });

  it("aceita o formato antigo de 6 colunas", () => {
    const { itens, erros } = lerTabelaCilia("1\t2008861\tARMAÇÃO DO CAPÔ\tDRUGOVICH\tR$ 9.275,88\tR$ 3.800,00 ↓");
    expect(erros).toEqual([]);
    expect(itens[0]).toMatchObject({ precoOriginal: 9275.88, precoLiquido: 3800, desconto: 0 });
  });

  it("aponta linhas com erro sem descartar as boas", () => {
    const { itens, erros } = lerTabelaCilia("x\t1\tPEÇA\tOficina\tR$ 10,00\t-\tR$ 10,00\n1\t2\tOUTRA\tOficina\tR$ 5,00\t-\tR$ 5,00\nlinha solta");
    expect(itens).toHaveLength(1);
    expect(erros.map((e) => e.linha)).toEqual([1, 3]);
  });
});
