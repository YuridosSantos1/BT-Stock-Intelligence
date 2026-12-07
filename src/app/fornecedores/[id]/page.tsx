import { notFound } from "next/navigation";
import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { bestQuotes, orderTotal } from "@/lib/domain/purchasing";
import { Card, tableClass, thClass, tdClass } from "@/components/flash";
import { brl, dateTime, num, pct } from "@/lib/format";

const STATUS_LABEL = { solicitado: "Solicitado", cotado: "Cotado", pedido: "Pedido enviado", recebido: "Recebido" };

export default async function SupplierHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await loadDatabase(await activeCompanyId());
  const supplier = db.suppliers.find((s) => s.id === id);
  if (!supplier) notFound();

  const productLabel = (pid: string) => {
    const p = db.products.find((x) => x.id === pid);
    return p ? `${p.sku} - ${p.name}` : pid;
  };

  // Variação de preço: cada cotação comparada com a anterior do mesmo produto, de qualquer fornecedor.
  const quotesSorted = [...db.quotes].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lastPrice = new Map<string, number>();
  const history = quotesSorted.map((q) => {
    const previous = lastPrice.get(q.productId);
    lastPrice.set(q.productId, q.unitPrice);
    return { ...q, variation: previous === undefined || previous === 0 ? null : (q.unitPrice - previous) / previous };
  });
  const ours = history.filter((q) => q.supplierId === id).reverse();

  const best = bestQuotes(db.quotes);
  const wins = [...best.values()].filter((b) => b.supplierId === id);
  const orders = db.orders.filter((o) => o.supplierId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">{supplier.name}</h1>
      <p className="mb-6 text-sm text-slate-600">
        {supplier.document ? `Documento: ${supplier.document} · ` : ""}
        Melhor preço em {num(wins.length)} produto(s) · {num(orders.length)} pedido(s)
      </p>

      <Card title="Cotações (mais recentes primeiro)">
        {ours.length === 0 ? (
          <p className="text-sm">Nenhuma cotação deste fornecedor.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Data</th>
                  <th className={thClass}>Produto</th>
                  <th className={thClass}>Preço</th>
                  <th className={thClass}>Variação vs. cotação anterior</th>
                </tr>
              </thead>
              <tbody>
                {ours.map((q) => (
                  <tr key={q.id}>
                    <td className={tdClass}>{dateTime(q.createdAt)}</td>
                    <td className={tdClass}>{productLabel(q.productId)}</td>
                    <td className={tdClass}>{brl(q.unitPrice)}</td>
                    <td className={tdClass}>
                      {q.variation === null ? "primeira cotação" : `${q.variation > 0 ? "+" : ""}${pct(q.variation)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Pedidos">
        {orders.length === 0 ? (
          <p className="text-sm">Nenhum pedido com este fornecedor.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Criado em</th>
                  <th className={thClass}>Itens</th>
                  <th className={thClass}>Total</th>
                  <th className={thClass}>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className={tdClass}>{dateTime(o.createdAt)}</td>
                    <td className={tdClass}>{o.items.map((i) => `${num(i.quantity)} x ${productLabel(i.productId)}`).join("; ")}</td>
                    <td className={tdClass}>{brl(orderTotal(o.items))}</td>
                    <td className={tdClass}>{STATUS_LABEL[o.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
