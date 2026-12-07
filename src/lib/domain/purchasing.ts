import type { PurchaseOrderItem, PurchaseStatus, Quote } from "./types";

export type BestQuote = {
  productId: string;
  supplierId: string;
  unitPrice: number;
};

/**
 * Para cada produto, retorna a cotação de menor preço unitário.
 * Empate: vence a cotação mais antiga, para o resultado ser estável.
 */
export function bestQuotes(quotes: Quote[]): Map<string, BestQuote> {
  const best = new Map<string, Quote>();
  for (const q of quotes) {
    const current = best.get(q.productId);
    if (
      !current ||
      q.unitPrice < current.unitPrice ||
      (q.unitPrice === current.unitPrice && q.createdAt < current.createdAt)
    ) {
      best.set(q.productId, q);
    }
  }
  const result = new Map<string, BestQuote>();
  for (const [productId, q] of best) {
    result.set(productId, { productId, supplierId: q.supplierId, unitPrice: q.unitPrice });
  }
  return result;
}

/** Quantidade sugerida para repor um item: leva o saldo até o máximo (ou 2x o ponto de reposição). */
export function suggestedQuantity(input: {
  stock: number;
  minStock: number;
  reorderPoint: number;
  maxStock?: number;
}): number {
  const target = input.maxStock ?? Math.max(input.reorderPoint * 2, input.minStock, 1);
  return Math.max(target - input.stock, 1);
}

export function orderTotal(items: PurchaseOrderItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
}

const NEXT_STATUS: Record<PurchaseStatus, PurchaseStatus | null> = {
  solicitado: "cotado",
  cotado: "pedido",
  pedido: "recebido",
  recebido: null,
};

/** Avança o status do pedido em uma etapa. Lança erro se tentar pular etapas. */
export function nextPurchaseStatus(current: PurchaseStatus, target: PurchaseStatus): PurchaseStatus {
  if (NEXT_STATUS[current] !== target) {
    throw new Error(`Não é possível mudar de "${current}" para "${target}".`);
  }
  return target;
}
