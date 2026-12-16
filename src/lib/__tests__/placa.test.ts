import { describe, expect, it } from "vitest";
import { placasNoTexto } from "../placa";

describe("placasNoTexto", () => {
  it("acha placas Mercosul e antigas, com ou sem traço", () => {
    expect(placasNoTexto("Veículo RXS-5B77 Tector")).toEqual(["RXS5B77"]);
    expect(placasNoTexto("placa: abc1234 / FQQ 1G73")).toEqual(["ABC1234", "FQQ1G73"]);
  });
  it("não confunde com códigos maiores", () => {
    expect(placasNoTexto("SKU 5801690072 e ABCD12345")).toEqual([]);
    expect(placasNoTexto("")).toEqual([]);
    expect(placasNoTexto(null)).toEqual([]);
  });
  it("não repete", () => {
    expect(placasNoTexto("RXS5B77 RXS-5B77")).toEqual(["RXS5B77"]);
  });
});
