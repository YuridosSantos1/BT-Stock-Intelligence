export type AbcClass = "A" | "B" | "C";

export type AbcInput = {
  id: string;
  /** Valor financeiro anual do item (ex.: consumo anual x custo unitário). Não pode ser negativo. */
  annualValue: number;
};

export type AbcResult = {
  id: string;
  annualValue: number;
  /** Participação do item no valor total, em 0..1. */
  share: number;
  /** Participação acumulada até este item (inclusive), em 0..1. */
  cumulativeShare: number;
  abcClass: AbcClass;
};

/** Limite de participação acumulada para a classe A (80% do valor). */
export const ABC_A_LIMIT = 0.8;
/** Limite de participação acumulada para a classe B (95% do valor). Acima disso é C. */
export const ABC_B_LIMIT = 0.95;

/** Tolerância para somas de ponto flutuante (ex.: 0.8 + 0.15 pode dar 0.9500000000000001). */
const FLOAT_TOLERANCE = 1e-9;

/**
 * Classifica itens pela Curva ABC.
 *
 * Ordena do maior para o menor valor. A classe depende do acumulado ANTES do item:
 * se o acumulado anterior está abaixo de 80%, o item é A; abaixo de 95%, B; o restante, C.
 * Assim o item que cruza 80% continua em A, e um item único (100%) é A.
 * Itens sem valor (zero) ficam em C. Empates são ordenados pelo id, para o resultado ser estável.
 */
export function classifyAbc(items: AbcInput[]): AbcResult[] {
  for (const item of items) {
    if (!Number.isFinite(item.annualValue) || item.annualValue < 0) {
      throw new RangeError(
        `annualValue inválido para o item "${item.id}": use um número maior ou igual a zero.`,
      );
    }
  }

  const total = items.reduce((sum, item) => sum + item.annualValue, 0);
  if (total === 0) {
    return [...items]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((item) => ({
        id: item.id,
        annualValue: item.annualValue,
        share: 0,
        cumulativeShare: 0,
        abcClass: "C",
      }));
  }

  const sorted = [...items].sort(
    (a, b) => b.annualValue - a.annualValue || a.id.localeCompare(b.id),
  );

  let accumulated = 0;
  return sorted.map((item) => {
    const share = item.annualValue / total;
    const previousShare = accumulated;
    accumulated += share;
    const cumulativeShare = Math.min(accumulated, 1);

    let abcClass: AbcClass = "C";
    if (item.annualValue === 0) {
      abcClass = "C";
    } else if (previousShare < ABC_A_LIMIT - FLOAT_TOLERANCE) {
      abcClass = "A";
    } else if (previousShare < ABC_B_LIMIT - FLOAT_TOLERANCE) {
      abcClass = "B";
    }

    return {
      id: item.id,
      annualValue: item.annualValue,
      share,
      cumulativeShare,
      abcClass,
    };
  });
}
