import type { Movement } from "./types";

export type Period = "dia" | "mes" | "trimestre" | "semestre" | "ano";

export const PERIODS: Period[] = ["dia", "mes", "trimestre", "semestre", "ano"];

/** Chave do período para uma data ISO (AAAA-MM-DD ou ISO completo). Usa a data UTC do texto. */
export function periodKey(isoDate: string, period: Period): string {
  const day = isoDate.slice(0, 10);
  const [year, month] = day.split("-");
  const m = Number(month);
  switch (period) {
    case "dia":
      return day;
    case "mes":
      return `${year}-${month}`;
    case "trimestre":
      return `${year}-T${Math.ceil(m / 3)}`;
    case "semestre":
      return `${year}-S${m <= 6 ? 1 : 2}`;
    case "ano":
      return year;
  }
}

export type PeriodSummary = {
  period: string;
  entradas: number;
  saidas: number;
  devolucoes: number;
  transferencias: number;
  perdas: number;
  valorEntradas: number;
};

/**
 * Resume as movimentações por período. `unitCostOf` completa o custo quando a
 * movimentação de entrada não tem custo próprio.
 */
export function summarizeMovements(
  movements: Movement[],
  period: Period,
  unitCostOf: (productId: string) => number = () => 0,
): PeriodSummary[] {
  const byPeriod = new Map<string, PeriodSummary>();

  for (const m of movements) {
    const key = periodKey(m.createdAt, period);
    const row =
      byPeriod.get(key) ??
      { period: key, entradas: 0, saidas: 0, devolucoes: 0, transferencias: 0, perdas: 0, valorEntradas: 0 };

    switch (m.type) {
      case "entrada":
        row.entradas += m.quantity;
        row.valorEntradas += m.quantity * (m.unitCost ?? unitCostOf(m.productId));
        break;
      case "saida":
        row.saidas += m.quantity;
        break;
      case "devolucao":
        row.devolucoes += m.quantity;
        break;
      case "transferencia":
        row.transferencias += m.quantity;
        break;
      case "perda":
        row.perdas += m.quantity;
        break;
    }
    byPeriod.set(key, row);
  }

  return [...byPeriod.values()].sort((a, b) => a.period.localeCompare(b.period));
}

/** Total de saídas por produto desde uma data ISO (inclusive). Base para giro e baixo giro. */
export function outboundByProduct(movements: Movement[], sinceIso: string): Map<string, number> {
  const result = new Map<string, number>();
  for (const m of movements) {
    if (m.type === "saida" && m.createdAt >= sinceIso) {
      result.set(m.productId, (result.get(m.productId) ?? 0) + m.quantity);
    }
  }
  return result;
}

/** Cobertura em dias: quanto tempo o saldo dura no ritmo de saída atual. null se não há saída. */
export function coverageDays(stock: number, outboundInPeriod: number, periodDays: number): number | null {
  if (outboundInPeriod <= 0) return null;
  const avgDaily = outboundInPeriod / periodDays;
  return stock / avgDaily;
}

/** Giro: saídas no período dividido pelo saldo médio. Quanto maior, mais o item gira. */
export function turnover(outboundInPeriod: number, averageStock: number): number | null {
  if (averageStock <= 0) return null;
  return outboundInPeriod / averageStock;
}
