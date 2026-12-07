import { describe, expect, it } from "vitest";
import type { Movement, Product, Quote, PurchaseOrderItem } from "./types";
import { normalizeProduct, assertUniqueSku, ValidationError } from "./products";
import { computeBalances, validateMovement, balanceOf, totalStock, balanceKey } from "./stock";
import { stockAlerts } from "./alerts";
import { compareCount, rotatingBatch } from "./inventory";
import { bestQuotes, suggestedQuantity, orderTotal, nextPurchaseStatus } from "./purchasing";
import { periodKey, summarizeMovements, outboundByProduct, coverageDays, turnover } from "./reports";
import { parseCsv, toCsv } from "./csv";
import { movingAverage, expectedDemand } from "./forecast";
import { computeCosts, costTotals } from "./cost";
import { can, ROLE_PERMISSIONS } from "./permissions";

describe("perda", () => {
  it("perda tira do saldo como saída", () => {
    const balances = computeBalances([
      mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 5 }),
      mov({ type: "perda", productId: "p", warehouseId: "w", quantity: 2 }),
    ]);
    expect(balanceOf(balances, "p", "w")).toBe(3);
  });

  it("perda sem saldo suficiente é bloqueada", () => {
    expect(() =>
      validateMovement({ type: "perda", productId: "p", warehouseId: "w", quantity: 1 }, new Map()),
    ).toThrow(/Saldo insuficiente/);
  });
});

describe("custo médio", () => {
  const p = product({ id: "p", unitCost: 10 });

  it("média ponderada entre duas entradas com custos diferentes", () => {
    const costs = computeCosts(
      [
        mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 10, unitCost: 10, createdAt: "2026-01-01" }),
        mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 10, unitCost: 20, createdAt: "2026-01-02" }),
      ],
      [p],
    );
    expect(costs.avgCost.get("p")).toBeCloseTo(15);
    expect(costs.stockValue).toBeCloseTo(20 * 15);
  });

  it("saída sai pelo custo médio atual e entra no custo da saída", () => {
    const saida = mov({ type: "saida", productId: "p", warehouseId: "w", quantity: 4, createdAt: "2026-01-03" });
    const costs = computeCosts(
      [
        mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 10, unitCost: 10, createdAt: "2026-01-01" }),
        mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 10, unitCost: 20, createdAt: "2026-01-02" }),
        saida,
      ],
      [p],
    );
    expect(costs.movementCost.get(saida.id)).toBeCloseTo(4 * 15);
    expect(costs.stockValue).toBeCloseTo(16 * 15);
  });

  it("perdas e custo das saídas aparecem nos totais do período", () => {
    const perda = mov({ type: "perda", productId: "p", warehouseId: "w", quantity: 2, createdAt: "2026-02-01" });
    const movements = [
      mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 10, unitCost: 10, createdAt: "2026-01-01" }),
      perda,
    ];
    const costs = computeCosts(movements, [p]);
    const totals = costTotals(movements, costs, "2026-01-15");
    expect(totals.lossQuantity).toBe(2);
    expect(totals.lossCost).toBeCloseTo(20);
    expect(totals.outboundCost).toBe(0);
  });
});

describe("permissões", () => {
  it("leitura só vê relatórios e exporta", () => {
    expect(can("leitura", "relatorios:ver")).toBe(true);
    expect(can("leitura", "movimentar")).toBe(false);
  });

  it("operador movimenta e conta, mas não ajusta estoque nem compra", () => {
    expect(can("operador", "movimentar")).toBe(true);
    expect(can("operador", "contar")).toBe(true);
    expect(can("operador", "ajustar_estoque")).toBe(false);
    expect(can("operador", "compras:editar")).toBe(false);
  });

  it("só admin gerencia usuários e empresas", () => {
    expect(can("gestor", "usuarios:gerenciar")).toBe(false);
    expect(can("admin", "usuarios:gerenciar")).toBe(true);
    expect(can("admin", "empresas:gerenciar")).toBe(true);
    expect(Object.keys(ROLE_PERMISSIONS)).toHaveLength(4);
  });
});

const mov = (over: Partial<Movement> & Pick<Movement, "type" | "productId" | "warehouseId" | "quantity">): Movement => ({
  id: Math.random().toString(36).slice(2),
  createdAt: "2026-01-10T12:00:00.000Z",
  ...over,
});

const product = (over: Partial<Product> & { id: string }): Product => ({
  sku: over.id.toUpperCase(),
  name: `Produto ${over.id}`,
  unitCost: 10,
  minStock: 0,
  reorderPoint: 0,
  ...over,
});

describe("products", () => {
  it("normaliza SKU e nome e remove espaços", () => {
    const p = normalizeProduct({
      sku: "  ab-1 ",
      name: " Caneta ",
      unitCost: 2.5,
      minStock: 5,
      reorderPoint: 10,
    });
    expect(p.sku).toBe("AB-1");
    expect(p.name).toBe("Caneta");
  });

  it("junta todos os problemas de uma vez", () => {
    try {
      normalizeProduct({ sku: "", name: "", unitCost: -1, minStock: 1.5, reorderPoint: 0 });
      expect.fail("deveria lançar");
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as ValidationError).issues.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("rejeita máximo menor que mínimo", () => {
    expect(() =>
      normalizeProduct({ sku: "X", name: "X", unitCost: 1, minStock: 10, maxStock: 5, reorderPoint: 0 }),
    ).toThrow(ValidationError);
  });

  it("rejeita SKU duplicado, ignorando o próprio produto na edição", () => {
    const list = [product({ id: "a" })];
    expect(() => assertUniqueSku(list, "A")).toThrow(ValidationError);
    expect(() => assertUniqueSku(list, "A", "a")).not.toThrow();
  });
});

describe("estoque (saldos e movimentações)", () => {
  it("entrada soma, saída subtrai, devolução soma", () => {
    const balances = computeBalances([
      mov({ type: "entrada", productId: "p", warehouseId: "w1", quantity: 10 }),
      mov({ type: "saida", productId: "p", warehouseId: "w1", quantity: 4 }),
      mov({ type: "devolucao", productId: "p", warehouseId: "w1", quantity: 1 }),
    ]);
    expect(balanceOf(balances, "p", "w1")).toBe(7);
  });

  it("transferência move entre depósitos sem alterar o total", () => {
    const balances = computeBalances([
      mov({ type: "entrada", productId: "p", warehouseId: "w1", quantity: 10 }),
      mov({ type: "transferencia", productId: "p", warehouseId: "w1", targetWarehouseId: "w2", quantity: 3 }),
    ]);
    expect(balanceOf(balances, "p", "w1")).toBe(7);
    expect(balanceOf(balances, "p", "w2")).toBe(3);
    expect(totalStock(balances, "p")).toBe(10);
  });

  it("bloqueia saída maior que o saldo", () => {
    const balances = computeBalances([mov({ type: "entrada", productId: "p", warehouseId: "w1", quantity: 2 })]);
    expect(() =>
      validateMovement({ type: "saida", productId: "p", warehouseId: "w1", quantity: 3 }, balances),
    ).toThrow(/Saldo insuficiente/);
  });

  it("bloqueia transferência para o mesmo depósito e sem destino", () => {
    const balances = new Map<string, number>([[balanceKey("p", "w1"), 5]]);
    expect(() =>
      validateMovement({ type: "transferencia", productId: "p", warehouseId: "w1", targetWarehouseId: "w1", quantity: 1 }, balances),
    ).toThrow(ValidationError);
    expect(() =>
      validateMovement({ type: "transferencia", productId: "p", warehouseId: "w1", quantity: 1 }, balances),
    ).toThrow(ValidationError);
  });

  it("bloqueia quantidade zero ou fracionada", () => {
    expect(() =>
      validateMovement({ type: "entrada", productId: "p", warehouseId: "w1", quantity: 0 }, new Map()),
    ).toThrow(ValidationError);
    expect(() =>
      validateMovement({ type: "entrada", productId: "p", warehouseId: "w1", quantity: 1.5 }, new Map()),
    ).toThrow(ValidationError);
  });
});

describe("alertas", () => {
  const outbound = new Map<string, number>([["ok", 5]]);

  it("detecta falta, mínimo, reposição, excesso e baixo giro", () => {
    const products = [
      product({ id: "zerado", minStock: 1, reorderPoint: 2 }),
      product({ id: "baixo", minStock: 5, reorderPoint: 3, maxStock: 100 }),
      product({ id: "cheio", minStock: 1, reorderPoint: 2, maxStock: 10 }),
    ];
    const balances = computeBalances([
      mov({ type: "entrada", productId: "baixo", warehouseId: "w", quantity: 2 }),
      mov({ type: "entrada", productId: "cheio", warehouseId: "w", quantity: 50 }),
    ]);
    const alerts = stockAlerts(products, balances, { outboundLastPeriod: outbound });
    const kinds = (id: string) => alerts.filter((a) => a.productId === id).map((a) => a.kind).sort();

    expect(kinds("zerado")).toEqual(["falta"]);
    expect(kinds("baixo")).toEqual(["abaixo_do_minimo", "baixo_giro", "reposicao"].sort());
    expect(kinds("cheio")).toEqual(["baixo_giro", "excesso"].sort());
  });

  it("não gera baixo giro para item que saiu no período", () => {
    const products = [product({ id: "ok" })];
    const balances = computeBalances([mov({ type: "entrada", productId: "ok", warehouseId: "w", quantity: 9 })]);
    const alerts = stockAlerts(products, balances, { outboundLastPeriod: outbound });
    expect(alerts.find((a) => a.kind === "baixo_giro")).toBeUndefined();
  });
});

describe("inventário", () => {
  it("calcula divergências e acuracidade", () => {
    const system = new Map([["a", 10], ["b", 5], ["c", 0]]);
    const result = compareCount(system, { a: 10, b: 3, c: 0 });
    expect(result.checked).toBe(3);
    expect(result.divergences).toEqual([{ productId: "b", system: 5, counted: 3, difference: -2 }]);
    expect(result.accuracy).toBeCloseTo(2 / 3);
  });

  it("sem contagem, acuracidade é 1 (nada a errar)", () => {
    expect(compareCount(new Map(), {}).accuracy).toBe(1);
  });

  it("rotativo: A todo dia, B em dias pares, C a cada 4 dias", () => {
    const classes = { a1: "A" as const, b1: "B" as const, c1: "C" as const } as const;
    expect(rotatingBatch(classes, 0)).toEqual(["a1", "b1", "c1"]);
    expect(rotatingBatch(classes, 1)).toEqual(["a1"]);
    expect(rotatingBatch(classes, 2)).toEqual(["a1", "b1"]);
    expect(rotatingBatch(classes, 4)).toEqual(["a1", "b1", "c1"]);
  });
});

describe("compras", () => {
  const q = (productId: string, supplierId: string, unitPrice: number, createdAt: string): Quote => ({
    id: `${productId}-${supplierId}`,
    productId,
    supplierId,
    unitPrice,
    createdAt,
  });

  it("escolhe a menor cotação por produto", () => {
    const best = bestQuotes([
      q("p", "s1", 10, "2026-01-01"),
      q("p", "s2", 8, "2026-01-02"),
      q("p", "s3", 9, "2026-01-03"),
    ]);
    expect(best.get("p")).toEqual({ productId: "p", supplierId: "s2", unitPrice: 8 });
  });

  it("em empate de preço, vence a cotação mais antiga", () => {
    const best = bestQuotes([q("p", "s1", 5, "2026-02-01"), q("p", "s2", 5, "2026-01-01")]);
    expect(best.get("p")?.supplierId).toBe("s2");
  });

  it("quantidade sugerida leva ao máximo, e no mínimo 1", () => {
    expect(suggestedQuantity({ stock: 2, minStock: 1, reorderPoint: 3, maxStock: 20 })).toBe(18);
    expect(suggestedQuantity({ stock: 30, minStock: 1, reorderPoint: 3, maxStock: 20 })).toBe(1);
    expect(suggestedQuantity({ stock: 0, minStock: 4, reorderPoint: 3 })).toBe(6);
  });

  it("total do pedido soma quantidade x preço", () => {
    const items: PurchaseOrderItem[] = [
      { productId: "a", quantity: 2, unitPrice: 10.5 },
      { productId: "b", quantity: 1, unitPrice: 4 },
    ];
    expect(orderTotal(items)).toBeCloseTo(25);
  });

  it("status do pedido só avança uma etapa por vez", () => {
    expect(nextPurchaseStatus("solicitado", "cotado")).toBe("cotado");
    expect(() => nextPurchaseStatus("solicitado", "recebido")).toThrow();
    expect(() => nextPurchaseStatus("recebido", "pedido")).toThrow();
  });
});

describe("relatórios", () => {
  it("monta a chave do período para cada tipo", () => {
    const d = "2026-05-17T10:00:00.000Z";
    expect(periodKey(d, "dia")).toBe("2026-05-17");
    expect(periodKey(d, "mes")).toBe("2026-05");
    expect(periodKey(d, "trimestre")).toBe("2026-T2");
    expect(periodKey(d, "semestre")).toBe("2026-S1");
    expect(periodKey("2026-11-01", "semestre")).toBe("2026-S2");
    expect(periodKey(d, "ano")).toBe("2026");
  });

  it("resume entradas, saídas e valor de entrada por mês", () => {
    const rows = summarizeMovements(
      [
        mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 10, unitCost: 2, createdAt: "2026-01-05" }),
        mov({ type: "saida", productId: "p", warehouseId: "w", quantity: 3, createdAt: "2026-01-06" }),
        mov({ type: "entrada", productId: "p", warehouseId: "w", quantity: 1, createdAt: "2026-02-01" }),
      ],
      "mes",
      () => 5,
    );
    expect(rows).toEqual([
      { period: "2026-01", entradas: 10, saidas: 3, devolucoes: 0, transferencias: 0, perdas: 0, valorEntradas: 20 },
      { period: "2026-02", entradas: 1, saidas: 0, devolucoes: 0, transferencias: 0, perdas: 0, valorEntradas: 5 },
    ]);
  });

  it("saídas por produto desde uma data", () => {
    const out = outboundByProduct(
      [
        mov({ type: "saida", productId: "p", warehouseId: "w", quantity: 2, createdAt: "2026-03-01" }),
        mov({ type: "saida", productId: "p", warehouseId: "w", quantity: 9, createdAt: "2025-01-01" }),
      ],
      "2026-01-01",
    );
    expect(out.get("p")).toBe(2);
  });

  it("cobertura e giro, sem divisão por zero", () => {
    expect(coverageDays(30, 30, 30)).toBeCloseTo(30);
    expect(coverageDays(30, 0, 30)).toBeNull();
    expect(turnover(12, 4)).toBe(3);
    expect(turnover(12, 0)).toBeNull();
  });
});

describe("CSV", () => {
  it("lê campos com aspas, separador ; e quebra de linha", () => {
    const text = 'sku;nome\r\nA1;"Caneta; azul"\r\nB2;"Lápis ""HB"""\r\n';
    const table = parseCsv(text);
    expect(table.headers).toEqual(["sku", "nome"]);
    expect(table.rows).toEqual([
      { sku: "A1", nome: "Caneta; azul" },
      { sku: "B2", nome: 'Lápis "HB"' },
    ]);
  });

  it("detecta vírgula como separador e remove BOM", () => {
    const table = parseCsv("﻿sku,nome\nX,Y\n");
    expect(table.headers).toEqual(["sku", "nome"]);
    expect(table.rows[0]).toEqual({ sku: "X", nome: "Y" });
  });

  it("exporta e reimporta com o mesmo conteúdo", () => {
    const rows = [{ sku: "A", nome: 'Tinta; "azul"\nlinha' }];
    const back = parseCsv(toCsv(["sku", "nome"], rows));
    expect(back.rows).toEqual([{ sku: "A", nome: 'Tinta; "azul"\nlinha' }]);
  });
});

describe("previsão de demanda", () => {
  it("média móvel usa os últimos valores", () => {
    expect(movingAverage([1, 2, 3, 10], 2)).toBe(6.5);
    expect(movingAverage([], 3)).toBe(0);
  });

  it("demanda até a reposição = média diária x prazo, arredondada para cima", () => {
    expect(expectedDemand([2, 2, 3], 5, 30)).toBe(Math.ceil((7 / 3) * 5));
    expect(() => expectedDemand([1], -1)).toThrow(RangeError);
  });
});
