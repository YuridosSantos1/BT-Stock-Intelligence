import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { buildSnapshot } from "@/lib/server/analytics";
import { totalStock } from "@/lib/domain/stock";
import { exportResponse, parseFormat } from "@/lib/server/export";

export async function GET(request: Request) {
  const format = parseFormat(new URL(request.url).searchParams.get("formato"));
  const db = await loadDatabase(await activeCompanyId());
  const snap = buildSnapshot(db);
  const categoryName = (id?: string) => db.categories.find((c) => c.id === id)?.name ?? "";
  const brandName = (id?: string) => db.brands.find((b) => b.id === id)?.name ?? "";

  const rows = db.products.map((p) => ({
    sku: p.sku,
    codigo_barras: p.barcode ?? "",
    nome: p.name,
    categoria: categoryName(p.categoryId),
    marca: brandName(p.brandId),
    custo_cadastrado: Number(p.unitCost.toFixed(2)),
    custo_medio: Number((snap.costs.avgCost.get(p.id) ?? p.unitCost).toFixed(2)),
    estoque: totalStock(snap.balances, p.id),
    minimo: p.minStock,
    maximo: p.maxStock ?? "",
    reposicao: p.reorderPoint,
    validade: p.expiresAt ?? "",
    curva_abc: snap.abcClasses.get(p.id) ?? "C",
  }));

  const headers = [
    "sku",
    "codigo_barras",
    "nome",
    "categoria",
    "marca",
    "custo_cadastrado",
    "custo_medio",
    "estoque",
    "minimo",
    "maximo",
    "reposicao",
    "validade",
    "curva_abc",
  ];
  return exportResponse(format, "produtos", "Produtos", headers, rows);
}
