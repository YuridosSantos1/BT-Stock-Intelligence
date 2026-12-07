/**
 * Previsão de demanda por média móvel simples. Não usa IA: é uma estimativa transparente,
 * que serve de base para sugerir compras. A previsão por IA fica para uma etapa futura.
 */

/** Média dos últimos `window` valores. Se houver menos valores, usa todos. */
export function movingAverage(values: number[], window: number): number {
  if (values.length === 0 || window <= 0) return 0;
  const slice = values.slice(-window);
  return slice.reduce((sum, v) => sum + v, 0) / slice.length;
}

/**
 * Demanda esperada até a próxima reposição: média diária de saída x prazo de entrega em dias.
 * `dailyOutbound` é a série de saídas por dia, do mais antigo para o mais recente.
 */
export function expectedDemand(dailyOutbound: number[], leadTimeDays: number, window = 30): number {
  if (leadTimeDays < 0) throw new RangeError("Prazo de entrega não pode ser negativo.");
  return Math.ceil(movingAverage(dailyOutbound, window) * leadTimeDays);
}
