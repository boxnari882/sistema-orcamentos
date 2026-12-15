import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { tiny, lancarEstoque, imagemDoProduto, localizarSeparacao, ErroTiny, estoqueDoProduto, saldoNoDeposito } = await import("../tiny");

type Chamada = { metodo: string; params: URLSearchParams };
let chamadas: Chamada[] = [];

function responder(fn: (c: Chamada) => unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: URLSearchParams }) => {
      const c = { metodo: url.split("/").pop()!, params: new URLSearchParams(init.body) };
      chamadas.push(c);
      return new Response(JSON.stringify({ retorno: fn(c) }), { status: 200 });
    }),
  );
}

beforeEach(() => {
  chamadas = [];
  process.env.TINY_TOKEN_JR = "token-jr";
  process.env.TINY_TOKEN_BB = "token-bb";
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("tiny", () => {
  it("usa o token da empresa e pede JSON", async () => {
    responder(() => ({ status: "OK" }));
    await tiny(2, "info.php");
    expect(chamadas[0].params.get("token")).toBe("token-bb");
    expect(chamadas[0].params.get("formato")).toBe("JSON");
  });

  it("transforma erro do Tiny em exceção com a mensagem", async () => {
    responder(() => ({ status: "Erro", codigo_erro: "32", erros: [{ erro: "Produto não encontrado" }] }));
    await expect(tiny(1, "produto.obter.php")).rejects.toThrow("Produto não encontrado");
  });

  it("tenta de novo uma vez quando o Tiny limita as chamadas (código 6)", async () => {
    let n = 0;
    responder(() => (n++ === 0 ? { status: "Erro", codigo_erro: 6, erros: [{ erro: "API bloqueada" }] } : { status: "OK", ok: 1 }));
    const p = tiny(1, "x.php");
    await vi.advanceTimersByTimeAsync(6000);
    const r = await p;
    expect(r.ok).toBe(1);
    expect(chamadas).toHaveLength(2);
  });

  it("avisa quando falta o token", async () => {
    delete process.env.TINY_TOKEN_JR;
    await expect(tiny(1, "x.php")).rejects.toBeInstanceOf(ErroTiny);
  });
});

describe("lancarEstoque", () => {
  it("envia o lançamento no formato do Tiny e lê o id e o saldo", async () => {
    responder(() => ({ status: "OK", registros: [{ registro: { id: "555", saldoEstoque: "7.000" } }] }));
    const r = await lancarEstoque(1, { idProduto: "123", tipo: "S", quantidade: 2, deposito: "almoxarifado", observacoes: "P.V 3521" });
    expect(JSON.parse(chamadas[0].params.get("estoque")!)).toEqual({
      estoque: { idProduto: 123, tipo: "S", quantidade: "2.000", deposito: "almoxarifado", observacoes: "P.V 3521" },
    });
    expect(r).toEqual({ tinyId: "555", saldo: 7 });
  });
});

describe("imagemDoProduto", () => {
  it("pega o primeiro anexo", async () => {
    responder(() => ({ status: "OK", produto: { id: "1", anexos: [{ anexo: "https://img/1.jpg" }] } }));
    expect(await imagemDoProduto(1, "1")).toBe("https://img/1.jpg");
  });
  it("usa imagem externa quando não há anexo", async () => {
    responder(() => ({ status: "OK", produto: { id: "1", anexos: [], imagens_externas: [{ imagem_externa: { url: "https://ext/2.png" } }] } }));
    expect(await imagemDoProduto(1, "1")).toBe("https://ext/2.png");
  });
});

describe("localizarSeparacao", () => {
  it("acha a separação pelo id do pedido de origem", async () => {
    responder(() => ({ status: "OK", numero_paginas: 1, separacoes: [{ id: "9", numero: "000", idOrigem: "77" }, { id: "10", idOrigem: "88" }] }));
    const s = await localizarSeparacao(1, { id: "88", numero: "3521", data_pedido: "10/12/2026" });
    expect(s?.id).toBe("10");
    expect(chamadas[0].params.get("dataInicial")).toBe("03/12/2026");
  });
});

describe("saldo por depósito", () => {
  it("lê o saldo de Uso e Consumo sem diferenciar maiúsculas", async () => {
    responder(() => ({
      status: "OK",
      produto: { saldo: "12", depositos: [{ deposito: { nome: "almoxarifado", saldo: "10" } }, { deposito: { nome: "USO E CONSUMO", saldo: "2.5" } }] },
    }));
    const est = await estoqueDoProduto(1, "1");
    expect(saldoNoDeposito(est, "Uso e Consumo")).toBe(2.5);
    expect(saldoNoDeposito(est, "Oficina")).toBeNull();
  });
});
