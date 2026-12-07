import { activeCompanyId } from "@/lib/server/session";
import Link from "next/link";
import { loadDatabase } from "@/lib/server/store";
import { createInventory } from "@/app/actions";
import { Card, Flash, inputClass, labelClass, buttonClass, tableClass, thClass, tdClass } from "@/components/flash";
import { dateTime, num } from "@/lib/format";



type SearchParams = { ok?: string; erro?: string };

export default async function InventoryListPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = await loadDatabase(await activeCompanyId());
  const warehouseName = (id: string) => db.warehouses.find((w) => w.id === id)?.name ?? "—";
  const counts = [...db.inventories].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Inventário</h1>
      <Flash ok={params.ok} erro={params.erro} />

      <Card title="Novo inventário">
        <form action={createInventory} className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className={labelClass}>
            Depósito
            <select className={inputClass} name="warehouseId" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {db.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Tipo
            <select className={inputClass} name="kind" defaultValue="geral">
              <option value="geral">Geral (todos os produtos)</option>
              <option value="rotativo">Rotativo (A todo dia, B e C em intervalos)</option>
            </select>
          </label>
          <div className="self-end">
            <button className={buttonClass} type="submit">Iniciar contagem</button>
          </div>
        </form>
      </Card>

      <Card title="Contagens">
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Data</th>
                <th className={thClass}>Depósito</th>
                <th className={thClass}>Tipo</th>
                <th className={thClass}>Itens</th>
                <th className={thClass}>Contados</th>
                <th className={thClass}></th>
              </tr>
            </thead>
            <tbody>
              {counts.map((inv) => (
                <tr key={inv.id}>
                  <td className={tdClass}>{dateTime(inv.createdAt)}</td>
                  <td className={tdClass}>{warehouseName(inv.warehouseId)}</td>
                  <td className={tdClass}>{inv.kind}</td>
                  <td className={tdClass}>{num(inv.productIds.length)}</td>
                  <td className={tdClass}>{num(Object.keys(inv.counted).length)}</td>
                  <td className={tdClass}>
                    <Link className="text-slate-900 underline" href={`/inventario/${inv.id}`}>Abrir</Link>
                  </td>
                </tr>
              ))}
              {counts.length === 0 && (
                <tr><td className={tdClass} colSpan={6}>Nenhum inventário ainda.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
