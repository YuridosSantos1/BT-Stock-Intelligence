import { getSession } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { buildSnapshot } from "@/lib/server/analytics";
import { totalStock } from "@/lib/domain/stock";
import { can } from "@/lib/domain/permissions";
import { brl, num } from "@/lib/format";
import { saveProduct, deleteProduct } from "@/app/actions";
import { Card, Flash, inputClass, labelClass, buttonClass, tableClass, thClass, tdClass } from "@/components/flash";

type SearchParams = { ok?: string; erro?: string; q?: string };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const session = await getSession();
  const canEdit = can(session.role, "produtos:editar");
  const db = await loadDatabase(session.companyId);
  const snap = buildSnapshot(db);
  const q = (params.q ?? "").trim().toLowerCase();

  const rows = db.products
    .filter((p) => {
      if (!q) return true;
      return [p.sku, p.name, p.barcode ?? ""].some((v) => v.toLowerCase().includes(q));
    })
    .sort((a, b) => a.sku.localeCompare(b.sku));

  const categoryName = (id?: string) => db.categories.find((c) => c.id === id)?.name ?? "—";
  const brandName = (id?: string) => db.brands.find((b) => b.id === id)?.name ?? "—";

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Produtos</h1>
      <Flash ok={params.ok} erro={params.erro} />

      {canEdit && <Card title="Novo produto">
        <form action={saveProduct} className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <label className={labelClass}>SKU *<input className={inputClass} name="sku" required maxLength={40} /></label>
          <label className={labelClass}>Nome *<input className={inputClass} name="name" required /></label>
          <label className={labelClass}>
            Código de barras / QR
            <input className={inputClass} name="barcode" placeholder="Leia com o leitor ou digite" />
          </label>
          <label className={labelClass}>
            Validade
            <input className={inputClass} type="date" name="expiresAt" />
          </label>
          <label className={labelClass}>
            Categoria
            <select className={inputClass} name="categoryId" defaultValue="">
              <option value="">—</option>
              {db.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Marca
            <select className={inputClass} name="brandId" defaultValue="">
              <option value="">—</option>
              {db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>Custo unitário (R$)<input className={inputClass} name="unitCost" inputMode="decimal" /></label>
          <label className={labelClass}>Estoque mínimo<input className={inputClass} name="minStock" inputMode="numeric" /></label>
          <label className={labelClass}>Estoque máximo<input className={inputClass} name="maxStock" inputMode="numeric" /></label>
          <label className={labelClass}>Ponto de reposição<input className={inputClass} name="reorderPoint" inputMode="numeric" /></label>
          <div className="col-span-2 md:col-span-4">
            <button className={buttonClass} type="submit">Cadastrar produto</button>
          </div>
        </form>
      </Card>}

      <Card title={`Lista (${num(db.products.length)} produtos)`}>
        <form className="mb-4 flex gap-2" method="get">
          <input className={inputClass} name="q" placeholder="Buscar por SKU, nome ou código" defaultValue={params.q ?? ""} />
          <button className={buttonClass} type="submit">Buscar</button>
        </form>
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>SKU</th>
                <th className={thClass}>Nome</th>
                <th className={thClass}>Categoria</th>
                <th className={thClass}>Marca</th>
                <th className={thClass}>Custo cadastrado</th>
                <th className={thClass}>Custo médio</th>
                <th className={thClass}>Estoque</th>
                <th className={thClass}>Mín / Máx / Repor</th>
                <th className={thClass}>Curva</th>
                <th className={thClass}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className={tdClass}>{p.sku}</td>
                  <td className={tdClass}>{p.name}</td>
                  <td className={tdClass}>{categoryName(p.categoryId)}</td>
                  <td className={tdClass}>{brandName(p.brandId)}</td>
                  <td className={tdClass}>{brl(p.unitCost)}</td>
                  <td className={tdClass}>{brl(snap.costs.avgCost.get(p.id) ?? p.unitCost)}</td>
                  <td className={tdClass}>{num(totalStock(snap.balances, p.id))}</td>
                  <td className={tdClass}>
                    {p.minStock} / {p.maxStock ?? "—"} / {p.reorderPoint}
                  </td>
                  <td className={tdClass}>{snap.abcClasses.get(p.id) ?? "C"}</td>
                  <td className={tdClass}>
                    {canEdit && (
                      <form action={deleteProduct}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className="text-red-700 hover:underline" type="submit">Excluir</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td className={tdClass} colSpan={9}>Nenhum produto encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
