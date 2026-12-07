import { ValidationError } from "./products";
import type { Movement, MovementType } from "./types";

export type MovementInput = Omit<Movement, "id" | "createdAt">;

export const MOVEMENT_TYPES: MovementType[] = ["entrada", "saida", "devolucao", "transferencia", "perda"];

/** Tipos que tiram mercadoria do depósito (saída, perda e a origem da transferência). */
export const LEAVING_TYPES: MovementType[] = ["saida", "perda", "transferencia"];

/** Saldo por produto e depósito. Chave: `${productId}|${warehouseId}`. */
export type Balances = Map<string, number>;

export const balanceKey = (productId: string, warehouseId: string) => `${productId}|${warehouseId}`;

export function balanceOf(balances: Balances, productId: string, warehouseId: string): number {
  return balances.get(balanceKey(productId, warehouseId)) ?? 0;
}

/** Soma o saldo de um produto em todos os depósitos. */
export function totalStock(balances: Balances, productId: string): number {
  let total = 0;
  for (const [key, qty] of balances) {
    if (key.startsWith(`${productId}|`)) total += qty;
  }
  return total;
}

/** Recalcula saldos a partir do histórico de movimentações, na ordem em que ocorreram. */
export function computeBalances(movements: Movement[]): Balances {
  const balances: Balances = new Map();
  const add = (productId: string, warehouseId: string, delta: number) => {
    const key = balanceKey(productId, warehouseId);
    balances.set(key, (balances.get(key) ?? 0) + delta);
  };

  for (const m of movements) {
    switch (m.type) {
      case "entrada":
      case "devolucao":
        add(m.productId, m.warehouseId, m.quantity);
        break;
      case "saida":
      case "perda":
        add(m.productId, m.warehouseId, -m.quantity);
        break;
      case "transferencia":
        if (m.targetWarehouseId) {
          add(m.productId, m.warehouseId, -m.quantity);
          add(m.productId, m.targetWarehouseId, m.quantity);
        }
        break;
    }
  }
  return balances;
}

/**
 * Valida um novo movimento contra os saldos atuais. Lança ValidationError se faltar dado,
 * se a transferência for para o mesmo depósito ou se a saída deixar o saldo negativo.
 */
export function validateMovement(input: MovementInput, balances: Balances): void {
  const issues: string[] = [];

  if (!MOVEMENT_TYPES.includes(input.type)) issues.push("Tipo de movimentação inválido.");
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    issues.push("Quantidade deve ser um inteiro maior que zero.");
  }
  if (!input.productId) issues.push("Produto é obrigatório.");
  if (!input.warehouseId) issues.push("Depósito é obrigatório.");

  if (input.type === "transferencia") {
    if (!input.targetWarehouseId) issues.push("Transferência precisa de depósito de destino.");
    else if (input.targetWarehouseId === input.warehouseId) {
      issues.push("Depósito de destino deve ser diferente do de origem.");
    }
  } else if (input.targetWarehouseId) {
    issues.push("Somente transferências usam depósito de destino.");
  }

  if (input.unitCost !== undefined && (!Number.isFinite(input.unitCost) || input.unitCost < 0)) {
    issues.push("Custo unitário deve ser maior ou igual a zero.");
  }

  const leavesWarehouse = LEAVING_TYPES.includes(input.type);
  if (leavesWarehouse && issues.length === 0) {
    const available = balanceOf(balances, input.productId, input.warehouseId);
    if (input.quantity > available) {
      issues.push(`Saldo insuficiente no depósito: disponível ${available}, pedido ${input.quantity}.`);
    }
  }

  if (issues.length) throw new ValidationError(issues);
}
