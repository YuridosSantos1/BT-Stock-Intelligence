import Link from "next/link";
import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { bestQuotes, orderTotal } from "@/lib/domain/purchasing";
import { Card, tableClass, thClass, tdClass } from "@/components/flash";
import { brl, num } from "@/lib/format";

export default async function SuppliersPage() {
  const db = await loadDatabase(await activeCompanyId());
  const best = bestQuotes(db.quotes);

  const rows = db.suppliers.map((s) => ({
    supplier: s,
    quotes: db.quotes.filter((q) => q.supplierId === s.id).length,
    bestProducts: [...best.values()].filter((b) => b.supplierId === s.id).length,
    orders: db.orders.filter((o) => o.supplierId === s.id),
  }));

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Fornecedores</h1>
      <Card title={`Fornecedores cadastrados (${num(db.suppliers.length)})`}>
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Nome</th>
                <th className={thClass}>Cotações</th>
                <th className={thClass}>Melhor preço em</th>
                <th className={thClass}>Pedidos</th>
                <th className={thClass}>Valor comprado</th>
                <th className={thClass}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.supplier.id}>
                  <td className={tdClass}>{r.supplier.name}</td>
                  <td className={tdClass}>{num(r.quotes)}</td>
                  <td className={tdClass}>{num(r.bestProducts)} produto(s)</td>
                  <td className={tdClass}>{num(r.orders.length)}</td>
                  <td className={tdClass}>{brl(r.orders.reduce((s, o) => s + orderTotal(o.items), 0))}</td>
                  <td className={tdClass}>
                    <Link className="underline" href={`/fornecedores/${r.supplier.id}`}>Histórico</Link>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td className={tdClass} colSpan={6}>Nenhum fornecedor cadastrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
