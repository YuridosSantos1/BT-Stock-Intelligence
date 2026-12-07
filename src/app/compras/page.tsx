import Link from "next/link";
import { getSession } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { purchaseSuggestions } from "@/lib/server/analytics";
import { saveQuote, generateOrdersFromSuggestions, advanceOrder } from "@/app/actions";
import { bestQuotes, orderTotal } from "@/lib/domain/purchasing";
import { can } from "@/lib/domain/permissions";
import type { PurchaseStatus } from "@/lib/domain/types";
import { Card, Flash, inputClass, labelClass, buttonClass, tableClass, thClass, tdClass } from "@/components/flash";
import { brl, dateTime, num } from "@/lib/format";

type SearchParams = { ok?: string; erro?: string };

const STATUS_LABEL: Record<PurchaseStatus, string> = {
  solicitado: "Solicitado",
  cotado: "Cotado",
  pedido: "Pedido enviado",
  recebido: "Recebido",
};

const STATUS_FLOW: PurchaseStatus[] = ["solicitado", "cotado", "pedido", "recebido"];

export default async function PurchasingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const session = await getSession();
  const db = await loadDatabase(session.companyId);
  const canEdit = can(session.role, "compras:editar");
  const best = bestQuotes(db.quotes);
  const suggestions = purchaseSuggestions(db, new Date());
  const productLabel = (id: string) => {
    const p = db.products.find((x) => x.id === id);
    return p ? `${p.sku} - ${p.name}` : id;
  };
  const supplierName = (id: string) => db.suppliers.find((s) => s.id === id)?.name ?? "—";

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Compras</h1>
      <Flash ok={params.ok} erro={params.erro} />
      {!canEdit && <p className="mb-4 text-sm text-amber-800">Seu perfil só pode consultar as compras.</p>}

      <Card title={`Sugestões de compra (${num(suggestions.length)})`}>
        <p className="mb-3 text-sm text-slate-600">
          Produtos em falta, abaixo do mínimo ou no ponto de reposição. A quantidade é a maior entre a reposição até o máximo
          e a demanda prevista até a entrega (média dos últimos 30 dias x 7 dias de prazo).
        </p>
        {suggestions.length === 0 ? (
          <p className="text-sm">Nenhuma sugestão agora.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Produto</th>
                  <th className={thClass}>Estoque</th>
                  <th className={thClass}>Ponto de reposição</th>
                  <th className={thClass}>Demanda prevista (7 dias)</th>
                  <th className={thClass}>Sugestão</th>
                  <th className={thClass}>Fornecedor</th>
                  <th className={thClass}>Preço</th>
                  <th className={thClass}>Total</th>
                </tr>
              </thead>
              <tbody>
                {suggestions.map((s) => (
                  <tr key={s.productId}>
                    <td className={tdClass}>{s.sku} - {s.name}</td>
                    <td className={tdClass}>{num(s.stock)}</td>
                    <td className={tdClass}>{num(s.reorderPoint)}</td>
                    <td className={tdClass}>{num(s.forecast)}</td>
                    <td className={tdClass}>{num(s.quantity)}</td>
                    <td className={tdClass}>{s.supplierName ?? <span className="text-amber-800">sem cotação</span>}</td>
                    <td className={tdClass}>{s.unitPrice === undefined ? "—" : brl(s.unitPrice)}</td>
                    <td className={tdClass}>{s.unitPrice === undefined ? "—" : brl(s.unitPrice * s.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canEdit && (
          <form action={generateOrdersFromSuggestions} className="mt-4">
            <button className={buttonClass} type="submit">Gerar pedidos com as sugestões</button>
          </form>
        )}
      </Card>

      {canEdit && (
        <Card title="Registrar cotação">
          <form action={saveQuote} className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <label className={labelClass}>
              Produto
              <select className={inputClass} name="productId" required defaultValue="">
                <option value="" disabled>Escolha</option>
                {db.products.map((p) => <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              Fornecedor
              <select className={inputClass} name="supplierId" required defaultValue="">
                <option value="" disabled>Escolha</option>
                {db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className={labelClass}>Preço unitário (R$)<input className={inputClass} name="unitPrice" inputMode="decimal" required /></label>
            <div className="self-end">
              <button className={buttonClass} type="submit">Salvar cotação</button>
            </div>
          </form>
        </Card>
      )}

      <Card title="Melhor preço por produto">
        {best.size === 0 ? (
          <p className="text-sm">Nenhuma cotação ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Produto</th>
                  <th className={thClass}>Melhor fornecedor</th>
                  <th className={thClass}>Preço</th>
                </tr>
              </thead>
              <tbody>
                {[...best.values()].map((b) => (
                  <tr key={b.productId}>
                    <td className={tdClass}>{productLabel(b.productId)}</td>
                    <td className={tdClass}>
                      <Link className="underline" href={`/fornecedores/${b.supplierId}`}>{supplierName(b.supplierId)}</Link>
                    </td>
                    <td className={tdClass}>{brl(b.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Pedidos">
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Criado em</th>
                <th className={thClass}>Fornecedor</th>
                <th className={thClass}>Itens</th>
                <th className={thClass}>Total</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Próxima etapa</th>
              </tr>
            </thead>
            <tbody>
              {db.orders.map((o) => {
                const next = STATUS_FLOW[STATUS_FLOW.indexOf(o.status) + 1];
                return (
                  <tr key={o.id}>
                    <td className={tdClass}>{dateTime(o.createdAt)}</td>
                    <td className={tdClass}>{supplierName(o.supplierId)}</td>
                    <td className={tdClass}>
                      {o.items.map((i) => `${num(i.quantity)} x ${productLabel(i.productId)}`).join("; ")}
                    </td>
                    <td className={tdClass}>{brl(orderTotal(o.items))}</td>
                    <td className={tdClass}>{STATUS_LABEL[o.status]}</td>
                    <td className={tdClass}>
                      {next && canEdit ? (
                        <form action={advanceOrder}>
                          <input type="hidden" name="orderId" value={o.id} />
                          <input type="hidden" name="target" value={next} />
                          <button className="text-slate-900 underline" type="submit">
                            Marcar como {STATUS_LABEL[next].toLowerCase()}
                          </button>
                        </form>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
              {db.orders.length === 0 && (
                <tr><td className={tdClass} colSpan={6}>Nenhum pedido ainda.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
