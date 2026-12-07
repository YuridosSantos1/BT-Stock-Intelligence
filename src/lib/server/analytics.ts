import type { Database, Movement, Product } from "../domain/types";
import { computeBalances, totalStock, type Balances } from "../domain/stock";
import { stockAlerts, type StockAlert } from "../domain/alerts";
import { outboundByProduct } from "../domain/reports";
import { computeCosts } from "../domain/cost";
import { expectedDemand } from "../domain/forecast";
import { bestQuotes, suggestedQuantity } from "../domain/purchasing";
import { classifyAbc, type AbcClass } from "../stock/abc";

export const DAY_MS = 24 * 60 * 60 * 1000;

export const isoDaysAgo = (days: number, now = new Date()) =>
  new Date(now.getTime() - days * DAY_MS).toISOString();

/** Prazo padrão de entrega de um fornecedor, em dias, usado na previsão até a reposição. */
export const DEFAULT_LEAD_TIME_DAYS = 7;

/** Saídas (saída + perda) por dia, do mais antigo para o mais recente. */
export function dailyOutboundSeries(movements: Movement[], productId: string, days: number, now = new Date()): number[] {
  const series = new Array<number>(days).fill(0);
  const start = now.getTime() - days * DAY_MS;
  for (const m of movements) {
    if (m.productId !== productId || (m.type !== "saida" && m.type !== "perda")) continue;
    const t = new Date(m.createdAt).getTime();
    if (t < start || t > now.getTime()) continue;
    const index = Math.min(days - 1, Math.floor((t - start) / DAY_MS));
    series[index] += m.quantity;
  }
  return series;
}

/** Calcula, de uma vez, tudo o que as telas de estoque precisam. */
export function buildSnapshot(db: Database, now = new Date()) {
  const balances: Balances = computeBalances(db.movements);
  const outbound30 = outboundByProduct(db.movements, isoDaysAgo(30, now));
  const outbound365 = outboundByProduct(db.movements, isoDaysAgo(365, now));
  const costs = computeCosts(db.movements, db.products);

  const productById = new Map(db.products.map((p) => [p.id, p]));

  const abcInput = db.products.map((p) => ({
    id: p.id,
    annualValue: (outbound365.get(p.id) ?? 0) * (costs.avgCost.get(p.id) ?? p.unitCost),
  }));
  const abcClasses = new Map<string, AbcClass>(classifyAbc(abcInput).map((r) => [r.id, r.abcClass]));

  const alerts: StockAlert[] = stockAlerts(db.products, balances, { outboundLastPeriod: outbound30 });

  return {
    balances,
    outbound30,
    outbound365,
    productById,
    abcClasses,
    alerts,
    costs,
    stockValue: costs.stockValue,
    now,
  };
}

export type Snapshot = ReturnType<typeof buildSnapshot>;

export type PurchaseSuggestion = {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  reorderPoint: number;
  forecast: number;
  quantity: number;
  supplierId?: string;
  supplierName?: string;
  unitPrice?: number;
  alertKinds: string[];
};

/**
 * Sugestões de compra: produtos em falta ou no ponto de reposição.
 * Quantidade = maior valor entre a reposição até o máximo e a demanda prevista até a entrega.
 * Melhor cotação define fornecedor e preço; sem cotação, ficam sem fornecedor.
 */
export function purchaseSuggestions(db: Database, now = new Date()): PurchaseSuggestion[] {
  const snap = buildSnapshot(db, now);
  const best = bestQuotes(db.quotes);
  const supplierName = (id: string) => db.suppliers.find((s) => s.id === id)?.name;

  const needed = new Map<string, string[]>();
  for (const a of snap.alerts) {
    if (a.kind !== "falta" && a.kind !== "reposicao" && a.kind !== "abaixo_do_minimo") continue;
    needed.set(a.productId, [...(needed.get(a.productId) ?? []), a.kind]);
  }

  const result: PurchaseSuggestion[] = [];
  for (const product of db.products) {
    const kinds = needed.get(product.id);
    if (!kinds) continue;
    const stock = totalStock(snap.balances, product.id);
    const forecast = expectedDemand(dailyOutboundSeries(db.movements, product.id, 30, now), DEFAULT_LEAD_TIME_DAYS);
    const byReorder = suggestedQuantity({
      stock,
      minStock: product.minStock,
      reorderPoint: product.reorderPoint,
      maxStock: product.maxStock,
    });
    const quote = best.get(product.id);
    result.push({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      stock,
      reorderPoint: product.reorderPoint,
      forecast,
      quantity: Math.max(byReorder, forecast),
      supplierId: quote?.supplierId,
      supplierName: quote ? supplierName(quote.supplierId) : undefined,
      unitPrice: quote?.unitPrice,
      alertKinds: kinds,
    });
  }
  return result.sort((a, b) => a.sku.localeCompare(b.sku));
}

export function describeProduct(product: Product | undefined): string {
  return product ? `${product.sku} - ${product.name}` : "(produto removido)";
}
