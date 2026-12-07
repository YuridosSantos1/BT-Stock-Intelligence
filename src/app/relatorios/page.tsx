import { activeCompanyId } from "@/lib/server/session";
import Link from "next/link";
import { loadDatabase } from "@/lib/server/store";
import { buildSnapshot, isoDaysAgo } from "@/lib/server/analytics";
import { costTotals } from "@/lib/domain/cost";
import { PERIODS, summarizeMovements, coverageDays, turnover, type Period } from "@/lib/domain/reports";
import { compareCount } from "@/lib/domain/inventory";
import { computeBalances, balanceOf, totalStock } from "@/lib/domain/stock";
import { Card, tableClass, thClass, tdClass, buttonClass } from "@/components/flash";
import { brl, num, pct } from "@/lib/format";



const PERIOD_LABEL: Record<Period, string> = {
  dia: "Diário",
  mes: "Mensal",
  trimestre: "Trimestral",
  semestre: "Semestral",
  ano: "Anual",
};

function parsePeriod(value: string | undefined): Period {
  return PERIODS.includes(value as Period) ? (value as Period) : "mes";
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { periodo } = await searchParams;
  const period = parsePeriod(periodo);
  const db = await loadDatabase(await activeCompanyId());
  const snap = buildSnapshot(db);
  const unitCostOf = (id: string) => db.products.find((p) => p.id === id)?.unitCost ?? 0;
  const rows = summarizeMovements(db.movements, period, unitCostOf);

  // Indicadores de estoque
  const productsWithStock = db.products.filter((p) => totalStock(snap.balances, p.id) > 0);
  const outbound30Total = [...snap.outbound30.values()].reduce((s, v) => s + v, 0);
  const costs30 = costTotals(db.movements, snap.costs, isoDaysAgo(30));
  const stockNow = db.products.reduce((s, p) => s + totalStock(snap.balances, p.id), 0);
  const turnoverIndex = turnover(outbound30Total, stockNow);
  const ruptures = db.products.filter((p) => totalStock(snap.balances, p.id) <= 0).length;

  // Acuracidade média dos inventários já contados
  const accuracies = db.inventories
    .filter((inv) => Object.keys(inv.counted).length > 0)
    .map((inv) => {
      const balances = computeBalances(db.movements);
      const system = new Map(
        Object.keys(inv.counted).map((pid) => [pid, balanceOf(balances, pid, inv.warehouseId)] as const),
      );
      return compareCount(system, inv.counted).accuracy;
    });
  const avgAccuracy = accuracies.length ? accuracies.reduce((s, v) => s + v, 0) / accuracies.length : null;

  const coverageRows = productsWithStock
    .map((p) => ({
      p,
      cover: coverageDays(totalStock(snap.balances, p.id), snap.outbound30.get(p.id) ?? 0, 30),
    }))
    .filter((r) => r.cover !== null)
    .sort((a, b) => (a.cover ?? 0) - (b.cover ?? 0))
    .slice(0, 10);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Relatórios</h1>

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Período">
        {PERIODS.map((p) => (
          <Link
            key={p}
            href={`/relatorios?periodo=${p}`}
            className={`rounded px-3 py-1 text-sm ${p === period ? "bg-slate-900 text-white" : "bg-white border border-slate-300"}`}
          >
            {PERIOD_LABEL[p]}
          </Link>
        ))}
      </nav>

      <Card title={`Movimentações · ${PERIOD_LABEL[period]}`}>
        <div className="mb-3 flex justify-end">
          {(["csv", "xlsx", "pdf"] as const).map((f) => (
            <a key={f} className={buttonClass} href={`/exportar/relatorio?periodo=${period}&formato=${f}`}>
              Exportar {f.toUpperCase()}
            </a>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Período</th>
                <th className={thClass}>Entradas</th>
                <th className={thClass}>Saídas</th>
                <th className={thClass}>Devoluções</th>
                <th className={thClass}>Transferências</th>
                <th className={thClass}>Valor de entrada</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.period}>
                  <td className={tdClass}>{r.period}</td>
                  <td className={tdClass}>{num(r.entradas)}</td>
                  <td className={tdClass}>{num(r.saidas)}</td>
                  <td className={tdClass}>{num(r.devolucoes)}</td>
                  <td className={tdClass}>{num(r.transferencias)}</td>
                  <td className={tdClass}>{brl(r.valorEntradas)}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td className={tdClass} colSpan={6}>Sem movimentações neste recorte.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Indicadores">
        <ul className="grid gap-2 text-sm md:grid-cols-2">
          <li>Giro (saídas dos últimos 30 dias ÷ saldo atual): {turnoverIndex === null ? "sem dados" : turnoverIndex.toFixed(2)}</li>
          <li>Rupturas (produtos sem saldo agora): {num(ruptures)} · índice de ruptura: {db.products.length ? pct(ruptures / db.products.length) : "—"}</li>
          <li>Acuracidade média dos inventários: {avgAccuracy === null ? "sem contagem" : pct(avgAccuracy)}</li>
          <li>Valor do estoque (custo médio): {brl(snap.stockValue)}</li>
          <li>Custo das saídas no período (CMV, 30 dias): {brl(costs30.outboundCost)}</li>
          <li>Perdas no período (30 dias): {num(costs30.lossQuantity)} un. · {brl(costs30.lossCost)}{outbound30Total ? ` · ${pct(costs30.lossQuantity / (outbound30Total + costs30.lossQuantity))} do total de saídas (com perdas)` : ""}</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Perda é o tipo de movimentação “Perda” (quebra, vencimento). Custo das saídas e valor do estoque usam o custo médio ponderado.
        </p>
      </Card>

      <Card title="Cobertura: produtos que acabam antes (top 10)">
        {coverageRows.length === 0 ? (
          <p className="text-sm">Sem saídas nos últimos 30 dias para calcular cobertura.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">
            {coverageRows.map((r) => (
              <li key={r.p.id}>
                {r.p.sku} - {r.p.name}: {(r.cover ?? 0).toFixed(0)} dias de cobertura
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Histórico de alterações (últimas 50)">
        <ul className="list-disc pl-5 text-sm">
          {[...db.audit]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 50)
            .map((a) => (
              <li key={a.id}>
                {new Date(a.createdAt).toLocaleString("pt-BR")}: {a.action} {a.entity} ({a.summary})
              </li>
            ))}
          {db.audit.length === 0 && <li>Nenhuma alteração registrada.</li>}
        </ul>
      </Card>
    </>
  );
}
