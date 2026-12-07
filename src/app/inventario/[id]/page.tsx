import { activeCompanyId } from "@/lib/server/session";
import { notFound } from "next/navigation";
import { loadDatabase } from "@/lib/server/store";
import { computeBalances, balanceOf } from "@/lib/domain/stock";
import { compareCount } from "@/lib/domain/inventory";
import { saveCount, applyInventoryAdjustments } from "@/app/actions";
import { Card, Flash, inputClass, buttonClass, tableClass, thClass, tdClass } from "@/components/flash";
import { num, pct } from "@/lib/format";



type SearchParams = { ok?: string; erro?: string };

export default async function InventoryCountPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const db = await loadDatabase(await activeCompanyId());
  const inv = db.inventories.find((i) => i.id === id);
  if (!inv) notFound();

  const balances = computeBalances(db.movements);
  const products = inv.productIds
    .map((pid) => db.products.find((p) => p.id === pid))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .sort((a, b) => a.sku.localeCompare(b.sku));

  const systemByProduct = new Map(products.map((p) => [p.id, balanceOf(balances, p.id, inv.warehouseId)]));
  const result = compareCount(systemByProduct, inv.counted);
  const warehouse = db.warehouses.find((w) => w.id === inv.warehouseId)?.name ?? "—";

  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Contagem {inv.kind} · {warehouse}</h1>
      <p className="mb-6 text-sm text-slate-600">
        Conte cada item e digite a quantidade. Deixe em branco o que ainda não foi contado.
      </p>
      <Flash ok={query.ok} erro={query.erro} />

      <Card title="Contagem">
        <form action={saveCount}>
          <input type="hidden" name="inventoryId" value={inv.id} />
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>SKU</th>
                  <th className={thClass}>Nome</th>
                  <th className={thClass}>Sistema</th>
                  <th className={thClass}>Contado</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className={tdClass}>{p.sku}</td>
                    <td className={tdClass}>{p.name}</td>
                    <td className={tdClass}>{num(systemByProduct.get(p.id) ?? 0)}</td>
                    <td className={tdClass}>
                      <input
                        className={inputClass + " w-28"}
                        name={`count_${p.id}`}
                        inputMode="numeric"
                        defaultValue={inv.counted[p.id] ?? ""}
                        aria-label={`Quantidade contada de ${p.sku}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <button className={buttonClass} type="submit">Salvar contagem</button>
          </div>
        </form>
      </Card>

      <Card title={`Resultado (${num(result.checked)} conferidos · acuracidade ${pct(result.accuracy)})`}>
        {result.divergences.length === 0 ? (
          <p className="text-sm">Nenhuma divergência até agora.</p>
        ) : (
          <>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Produto</th>
                  <th className={thClass}>Sistema</th>
                  <th className={thClass}>Contado</th>
                  <th className={thClass}>Diferença</th>
                </tr>
              </thead>
              <tbody>
                {result.divergences.map((d) => {
                  const p = db.products.find((x) => x.id === d.productId);
                  return (
                    <tr key={d.productId}>
                      <td className={tdClass}>{p ? `${p.sku} - ${p.name}` : d.productId}</td>
                      <td className={tdClass}>{num(d.system)}</td>
                      <td className={tdClass}>{num(d.counted)}</td>
                      <td className={tdClass}>{d.difference > 0 ? `+${num(d.difference)}` : num(d.difference)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <form action={applyInventoryAdjustments} className="mt-4">
              <input type="hidden" name="inventoryId" value={inv.id} />
              <button className={buttonClass} type="submit">Lançar ajustes no estoque</button>
            </form>
          </>
        )}
      </Card>
    </>
  );
}
