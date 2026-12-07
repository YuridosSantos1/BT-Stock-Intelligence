import type { Product } from "./types";
import { totalStock, type Balances } from "./stock";

export type AlertKind = "falta" | "abaixo_do_minimo" | "reposicao" | "excesso" | "baixo_giro";

export type StockAlert = {
  productId: string;
  kind: AlertKind;
  message: string;
};

export type AlertOptions = {
  /** Saídas por produto no período de análise (para baixo giro). */
  outboundLastPeriod: Map<string, number>;
  /** Produtos com saldo positivo e menos de N saídas no período são baixo giro. Padrão: 1. */
  slowMovingThreshold?: number;
};

/**
 * Gera alertas por produto:
 * - falta: saldo zero ou negativo
 * - abaixo_do_minimo: saldo abaixo do estoque mínimo
 * - reposicao: saldo no ponto de reposição ou abaixo (sugere comprar)
 * - excesso: saldo acima do máximo (quando o máximo existe)
 * - baixo_giro: tem saldo, mas teve poucas saídas no período
 */
export function stockAlerts(products: Product[], balances: Balances, options: AlertOptions): StockAlert[] {
  const slowThreshold = options.slowMovingThreshold ?? 1;
  const alerts: StockAlert[] = [];

  for (const p of products) {
    const stock = totalStock(balances, p.id);
    const outbound = options.outboundLastPeriod.get(p.id) ?? 0;

    if (stock <= 0) {
      alerts.push({ productId: p.id, kind: "falta", message: `${p.sku}: sem estoque.` });
    } else {
      if (stock < p.minStock) {
        alerts.push({
          productId: p.id,
          kind: "abaixo_do_minimo",
          message: `${p.sku}: ${stock} un., abaixo do mínimo de ${p.minStock}.`,
        });
      }
      if (stock <= p.reorderPoint) {
        alerts.push({
          productId: p.id,
          kind: "reposicao",
          message: `${p.sku}: ${stock} un., no ponto de reposição (${p.reorderPoint}). Comprar.`,
        });
      }
      if (p.maxStock !== undefined && stock > p.maxStock) {
        alerts.push({
          productId: p.id,
          kind: "excesso",
          message: `${p.sku}: ${stock} un., acima do máximo de ${p.maxStock}.`,
        });
      }
      if (outbound < slowThreshold) {
        alerts.push({
          productId: p.id,
          kind: "baixo_giro",
          message: `${p.sku}: ${stock} un. parados, com ${outbound} saída(s) no período.`,
        });
      }
    }
  }
  return alerts;
}
