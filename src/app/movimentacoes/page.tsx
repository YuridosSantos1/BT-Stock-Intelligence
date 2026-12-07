import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { saveMovement } from "@/app/actions";
import { Card, Flash, inputClass, labelClass, buttonClass, tableClass, thClass, tdClass } from "@/components/flash";
import { dateTime, num } from "@/lib/format";



type SearchParams = { ok?: string; erro?: string };

const TYPE_LABEL: Record<string, string> = {
  entrada: "Entrada",
  saida: "Saída",
  devolucao: "Devolução",
  transferencia: "Transferência",
  perda: "Perda",
};

export default async function MovementsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = await loadDatabase(await activeCompanyId());
  const productLabel = (id: string) => {
    const p = db.products.find((x) => x.id === id);
    return p ? `${p.sku} - ${p.name}` : "(removido)";
  };
  const warehouseName = (id?: string) => db.warehouses.find((w) => w.id === id)?.name ?? "—";
  const recent = [...db.movements].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Movimentações</h1>
      <Flash ok={params.ok} erro={params.erro} />

      <Card title="Registrar movimentação">
        <form action={saveMovement} className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <label className={labelClass}>
            Tipo
            <select className={inputClass} name="type" defaultValue="entrada">
              <option value="entrada">Entrada</option>
              <option value="saida">Saída</option>
              <option value="devolucao">Devolução</option>
              <option value="transferencia">Transferência</option>
              <option value="perda">Perda (quebra, vencimento)</option>
            </select>
          </label>
          <label className={labelClass}>
            Produto
            <select className={inputClass} name="productId" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {db.products.map((p) => <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Depósito de origem
            <select className={inputClass} name="warehouseId" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {db.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Depósito de destino (transferência)
            <select className={inputClass} name="targetWarehouseId" defaultValue="">
              <option value="">—</option>
              {db.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>Quantidade<input className={inputClass} name="quantity" inputMode="numeric" required /></label>
          <label className={labelClass}>Custo unitário (entrada)<input className={inputClass} name="unitCost" inputMode="decimal" /></label>
          <label className={labelClass}>
            Fornecedor (entrada)
            <select className={inputClass} name="supplierId" defaultValue="">
              <option value="">—</option>
              {db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>Observação<input className={inputClass} name="note" /></label>
          <div className="col-span-2 md:col-span-4">
            <button className={buttonClass} type="submit">Registrar</button>
          </div>
        </form>
      </Card>

      <Card title="Últimas 100 movimentações">
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Data</th>
                <th className={thClass}>Tipo</th>
                <th className={thClass}>Produto</th>
                <th className={thClass}>Quantidade</th>
                <th className={thClass}>Depósito</th>
                <th className={thClass}>Destino</th>
                <th className={thClass}>Observação</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((m) => (
                <tr key={m.id}>
                  <td className={tdClass}>{dateTime(m.createdAt)}</td>
                  <td className={tdClass}>{TYPE_LABEL[m.type]}</td>
                  <td className={tdClass}>{productLabel(m.productId)}</td>
                  <td className={tdClass}>{num(m.quantity)}</td>
                  <td className={tdClass}>{warehouseName(m.warehouseId)}</td>
                  <td className={tdClass}>{warehouseName(m.targetWarehouseId)}</td>
                  <td className={tdClass}>{m.note ?? ""}</td>
                </tr>
              ))}
              {recent.length === 0 && (
                <tr><td className={tdClass} colSpan={7}>Nenhuma movimentação ainda.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
