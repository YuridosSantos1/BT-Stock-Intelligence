import { describe, expect, it } from "vitest";
import { classifyAbc } from "./abc";

const classesById = (items: Parameters<typeof classifyAbc>[0]) =>
  Object.fromEntries(classifyAbc(items).map((r) => [r.id, r.abcClass]));

describe("classifyAbc", () => {
  it("retorna lista vazia quando não há itens", () => {
    expect(classifyAbc([])).toEqual([]);
  });

  it("classifica pela participação acumulada: A até 80%, B até 95%, C no restante", () => {
    // Valores: 80, 15, 5 (total 100). Acumulado: 80% -> A, 95% -> B, 100% -> C.
    const result = classesById([
      { id: "x", annualValue: 80 },
      { id: "y", annualValue: 15 },
      { id: "z", annualValue: 5 },
    ]);
    expect(result).toEqual({ x: "A", y: "B", z: "C" });
  });

  it("ordena do maior para o menor valor, independente da ordem de entrada", () => {
    const result = classifyAbc([
      { id: "pequeno", annualValue: 10 },
      { id: "grande", annualValue: 90 },
    ]);
    expect(result.map((r) => r.id)).toEqual(["grande", "pequeno"]);
    expect(result[0].abcClass).toBe("A");
  });

  it("calcula participação e acumulado corretamente", () => {
    const [first, second] = classifyAbc([
      { id: "a", annualValue: 300 },
      { id: "b", annualValue: 100 },
    ]);
    expect(first.share).toBeCloseTo(0.75);
    expect(first.cumulativeShare).toBeCloseTo(0.75);
    expect(second.share).toBeCloseTo(0.25);
    expect(second.cumulativeShare).toBeCloseTo(1);
  });

  it("um único item com valor é classe A", () => {
    expect(classesById([{ id: "unico", annualValue: 500 }])).toEqual({ unico: "A" });
  });

  it("itens com valor zero ficam em C", () => {
    const result = classesById([
      { id: "com-valor", annualValue: 100 },
      { id: "sem-valor", annualValue: 0 },
    ]);
    expect(result["sem-valor"]).toBe("C");
  });

  it("todos os valores zerados: todos em C, sem divisão por zero", () => {
    const result = classifyAbc([
      { id: "b", annualValue: 0 },
      { id: "a", annualValue: 0 },
    ]);
    expect(result.map((r) => [r.id, r.abcClass, r.share])).toEqual([
      ["a", "C", 0],
      ["b", "C", 0],
    ]);
  });

  it("empates são ordenados pelo id, de forma estável", () => {
    const result = classifyAbc([
      { id: "tb", annualValue: 50 },
      { id: "ta", annualValue: 50 },
    ]);
    expect(result.map((r) => r.id)).toEqual(["ta", "tb"]);
  });

  it("não altera o array de entrada", () => {
    const input = [
      { id: "1", annualValue: 1 },
      { id: "2", annualValue: 9 },
    ];
    const copy = input.map((i) => ({ ...i }));
    classifyAbc(input);
    expect(input).toEqual(copy);
  });

  it("rejeita valor negativo", () => {
    expect(() => classifyAbc([{ id: "neg", annualValue: -1 }])).toThrow(RangeError);
  });

  it("rejeita valor não numérico", () => {
    expect(() => classifyAbc([{ id: "nan", annualValue: Number.NaN }])).toThrow(RangeError);
  });
});
