import type { Product } from "./types";

export type ProductInput = Omit<Product, "id">;

export class ValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(issues.join("; "));
    this.name = "ValidationError";
  }
}

const isNonNegativeInt = (n: number) => Number.isInteger(n) && n >= 0;

/**
 * Valida e normaliza os dados de um produto. Lança ValidationError com todos os problemas,
 * para o formulário mostrar tudo de uma vez.
 */
export function normalizeProduct(input: ProductInput): ProductInput {
  const issues: string[] = [];

  const sku = input.sku?.trim().toUpperCase() ?? "";
  if (!sku) issues.push("SKU é obrigatório.");
  if (sku.length > 40) issues.push("SKU deve ter até 40 caracteres.");

  const name = input.name?.trim() ?? "";
  if (!name) issues.push("Nome é obrigatório.");

  if (!Number.isFinite(input.unitCost) || input.unitCost < 0) {
    issues.push("Custo unitário deve ser um número maior ou igual a zero.");
  }
  if (!isNonNegativeInt(input.minStock)) issues.push("Estoque mínimo deve ser um inteiro ≥ 0.");
  if (!isNonNegativeInt(input.reorderPoint)) issues.push("Ponto de reposição deve ser um inteiro ≥ 0.");
  if (input.maxStock !== undefined) {
    if (!isNonNegativeInt(input.maxStock)) {
      issues.push("Estoque máximo deve ser um inteiro ≥ 0.");
    } else if (input.maxStock < input.minStock) {
      issues.push("Estoque máximo não pode ser menor que o mínimo.");
    }
  }
  if (input.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) {
    issues.push("Validade deve estar no formato AAAA-MM-DD.");
  }

  if (issues.length) throw new ValidationError(issues);

  return {
    sku,
    name,
    barcode: input.barcode?.trim() || undefined,
    categoryId: input.categoryId || undefined,
    brandId: input.brandId || undefined,
    unitCost: input.unitCost,
    minStock: input.minStock,
    maxStock: input.maxStock,
    reorderPoint: input.reorderPoint,
    expiresAt: input.expiresAt || undefined,
  };
}

/** Confere se o SKU já existe (case-insensitive), ignorando o próprio produto na edição. */
export function assertUniqueSku(products: Product[], sku: string, ignoreId?: string): void {
  const clash = products.find((p) => p.sku === sku && p.id !== ignoreId);
  if (clash) throw new ValidationError([`Já existe um produto com o SKU ${sku}.`]);
}
