import type { Movement, Product } from "./types";

/**
 * Custo médio ponderado por produto, calculado em ordem cronológica.
 * - Entrada com custo: novo custo médio = (qtd atual x custo médio + qtd entrada x custo da entrada) / nova qtd.
 * - Entrada sem custo: usa o custo unitário cadastrado do produto.
 * - Devolução entra ao custo médio atual, sem mudar o custo médio.
 * - Saída e perda saem ao custo médio atual; esse valor é o custo da mercadoria vendida ou perdida.
 * - Transferência não muda o custo médio do produto (é só entre depósitos da mesma empresa).
 */

export type CostState = {
  avgCost: Map<string, number>;
  quantity: Map<string, number>;
  /** Custo de cada movimentação de saída ou perda, pelo id do movimento. */
  movementCost: Map<string, number>;
  /** Valor financeiro do estoque: soma de (quantidade x custo médio) de todos os produtos. */
  stockValue: number;
};

export function computeCosts(movements: Movement[], products: Product[]): CostState {
  const unitCost = new Map(products.map((p) => [p.id, p.unitCost]));
  const avgCost = new Map<string, number>();
  const quantity = new Map<string, number>();
  const movementCost = new Map<string, number>();

  const ordered = movements
    .map((m, index) => ({ m, index }))
    .sort((a, b) => a.m.createdAt.localeCompare(b.m.createdAt) || a.index - b.index)
    .map((x) => x.m);

  const currentAvg = (productId: string) => avgCost.get(productId) ?? unitCost.get(productId) ?? 0;
  const currentQty = (productId: string) => quantity.get(productId) ?? 0;

  for (const m of ordered) {
    switch (m.type) {
      case "entrada": {
        const cost = m.unitCost ?? currentAvg(m.productId);
        const oldQty = currentQty(m.productId);
        const newQty = oldQty + m.quantity;
        avgCost.set(m.productId, newQty > 0 ? (oldQty * currentAvg(m.productId) + m.quantity * cost) / newQty : cost);
        quantity.set(m.productId, newQty);
        break;
      }
      case "devolucao":
        quantity.set(m.productId, currentQty(m.productId) + m.quantity);
        break;
      case "saida":
      case "perda": {
        movementCost.set(m.id, m.quantity * currentAvg(m.productId));
        quantity.set(m.productId, currentQty(m.productId) - m.quantity);
        break;
      }
      case "transferencia":
        break;
    }
  }

  let stockValue = 0;
  for (const [productId, qty] of quantity) {
    stockValue += Math.max(qty, 0) * currentAvg(productId);
  }

  return { avgCost: new Map(products.map((p) => [p.id, currentAvg(p.id)])), quantity, movementCost, stockValue };
}

export type CostTotals = {
  /** Custo das saídas (CMV) desde a data. */
  outboundCost: number;
  /** Custo das perdas desde a data. */
  lossCost: number;
  lossQuantity: number;
};

export function costTotals(movements: Movement[], costs: CostState, sinceIso: string): CostTotals {
  let outboundCost = 0;
  let lossCost = 0;
  let lossQuantity = 0;
  for (const m of movements) {
    if (m.createdAt < sinceIso) continue;
    const cost = costs.movementCost.get(m.id) ?? 0;
    if (m.type === "saida") outboundCost += cost;
    if (m.type === "perda") {
      lossCost += cost;
      lossQuantity += m.quantity;
    }
  }
  return { outboundCost, lossCost, lossQuantity };
}
