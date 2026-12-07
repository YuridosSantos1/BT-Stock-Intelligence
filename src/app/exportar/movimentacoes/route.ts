import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { exportResponse, parseFormat } from "@/lib/server/export";

export async function GET(request: Request) {
  const format = parseFormat(new URL(request.url).searchParams.get("formato"));
  const db = await loadDatabase(await activeCompanyId());
  const productSku = (id: string) => db.products.find((p) => p.id === id)?.sku ?? "";
  const warehouseName = (id?: string) => db.warehouses.find((w) => w.id === id)?.name ?? "";

  const rows = [...db.movements]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((m) => ({
      data: m.createdAt,
      tipo: m.type,
      sku: productSku(m.productId),
      quantidade: m.quantity,
      deposito: warehouseName(m.warehouseId),
      destino: warehouseName(m.targetWarehouseId),
      custo_unitario: m.unitCost ?? "",
      observacao: m.note ?? "",
    }));

  const headers = ["data", "tipo", "sku", "quantidade", "deposito", "destino", "custo_unitario", "observacao"];
  return exportResponse(format, "movimentacoes", "Movimentações", headers, rows);
}
