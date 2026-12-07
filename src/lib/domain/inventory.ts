import type { AbcClass } from "../stock/abc";

export type Divergence = {
  productId: string;
  system: number;
  counted: number;
  difference: number; // contado - sistema
};

export type CountResult = {
  divergences: Divergence[];
  checked: number;
  /** Acuracidade: itens sem divergência / itens conferidos, em 0..1. */
  accuracy: number;
};

/**
 * Compara o saldo do sistema com a contagem física.
 * Só conta itens que foram efetivamente contados; itens sem contagem não entram na acuracidade.
 */
export function compareCount(
  systemByProduct: Map<string, number>,
  counted: Record<string, number>,
): CountResult {
  const divergences: Divergence[] = [];
  let checked = 0;

  for (const [productId, countedQty] of Object.entries(counted)) {
    checked++;
    const system = systemByProduct.get(productId) ?? 0;
    const difference = countedQty - system;
    if (difference !== 0) {
      divergences.push({ productId, system, counted: countedQty, difference });
    }
  }

  const accuracy = checked === 0 ? 1 : (checked - divergences.length) / checked;
  return { divergences, checked, accuracy };
}

/**
 * Inventário rotativo: itens A são contados todo dia, B a cada 2 dias e C a cada 4 dias.
 * `day` é um contador de dias (0, 1, 2...). Retorna os ids que entram na contagem do dia.
 */
export function rotatingBatch(classes: Record<string, AbcClass>, day: number): string[] {
  return Object.entries(classes)
    .filter(([, abc]) => {
      if (abc === "A") return true;
      if (abc === "B") return day % 2 === 0;
      return day % 4 === 0;
    })
    .map(([id]) => id)
    .sort();
}
