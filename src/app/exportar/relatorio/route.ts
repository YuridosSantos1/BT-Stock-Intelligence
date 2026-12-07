import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { PERIODS, summarizeMovements, type Period } from "@/lib/domain/reports";
import { exportResponse, parseFormat } from "@/lib/server/export";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const raw = params.get("periodo") ?? "mes";
  const period: Period = PERIODS.includes(raw as Period) ? (raw as Period) : "mes";
  const format = parseFormat(params.get("formato"));
  const db = await loadDatabase(await activeCompanyId());
  const unitCostOf = (id: string) => db.products.find((p) => p.id === id)?.unitCost ?? 0;

  const rows = summarizeMovements(db.movements, period, unitCostOf).map((r) => ({
    periodo: r.period,
    entradas: r.entradas,
    saidas: r.saidas,
    devolucoes: r.devolucoes,
    transferencias: r.transferencias,
    perdas: r.perdas,
    valor_entradas: Number(r.valorEntradas.toFixed(2)),
  }));

  const headers = ["periodo", "entradas", "saidas", "devolucoes", "transferencias", "perdas", "valor_entradas"];
  return exportResponse(format, `relatorio-${period}`, `Relatório ${period}`, headers, rows);
}
