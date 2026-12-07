"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { ValidationError, assertUniqueSku, normalizeProduct, type ProductInput } from "@/lib/domain/products";
import {
  computeBalances,
  validateMovement,
  balanceOf,
  MOVEMENT_TYPES,
  type MovementInput,
} from "@/lib/domain/stock";
import { compareCount, rotatingBatch } from "@/lib/domain/inventory";
import { nextPurchaseStatus } from "@/lib/domain/purchasing";
import { parseCsv } from "@/lib/domain/csv";
import { can, DENIED_MESSAGE, type Permission } from "@/lib/domain/permissions";
import type { Database, MovementType, PurchaseStatus, UserRole, WarehouseKind } from "@/lib/domain/types";
import { audit, createCompany, newId, updateDatabase } from "@/lib/server/store";
import { buildSnapshot, DAY_MS, purchaseSuggestions } from "@/lib/server/analytics";
import { getSession, COMPANY_COOKIE, USER_COOKIE } from "@/lib/server/session";

// ---------- helpers de formulário ----------

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

/** Número com vírgula ou ponto. Vazio vira NaN, e a validação acusa. */
function num(fd: FormData, key: string): number {
  return parseDecimal(text(fd, key));
}

function numOr(fd: FormData, key: string, fallback: number): number {
  return text(fd, key) === "" ? fallback : num(fd, key);
}

function optionalId(fd: FormData, key: string): string | undefined {
  return text(fd, key) || undefined;
}

function parseDecimal(raw: string): number {
  if (raw === "") return NaN;
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  return Number(normalized);
}

function messageOf(err: unknown): string {
  if (err instanceof ValidationError) return err.issues.join(" ");
  if (err instanceof Error) return err.message;
  return "Erro inesperado.";
}

type Actor = { name: string; role: UserRole };

/**
 * Ponto único de entrada das ações que alteram dados. Confere sessão e permissão, grava na
 * empresa ativa e volta à página com a mensagem. Se algo falhar, nada é gravado.
 */
async function run(
  path: string,
  permission: Permission,
  work: (db: Database, actor: Actor) => string,
): Promise<never> {
  let message: string;
  try {
    const session = await getSession();
    const actor: Actor = { name: session.user?.name ?? "sem usuário", role: session.role };
    if (!can(actor.role, permission)) throw new Error(DENIED_MESSAGE);
    message = updateDatabase(session.companyId, (db) => work(db, actor));
  } catch (err) {
    redirect(`${path}?erro=${encodeURIComponent(messageOf(err))}`);
  }
  revalidatePath(path);
  redirect(`${path}?ok=${encodeURIComponent(message)}`);
}

function logAudit(db: Database, actor: Actor, action: string, entity: string, entityId: string, summary: string) {
  audit(db, action, entity, entityId, `${summary} · por ${actor.name}`);
}

// ---------- sessão e empresas ----------

export async function setSession(fd: FormData) {
  const jar = await cookies();
  const companyId = text(fd, "companyId");
  const userId = text(fd, "userId");
  jar.set(COMPANY_COOKIE, companyId, { path: "/", sameSite: "lax", httpOnly: true });
  jar.set(USER_COOKIE, userId, { path: "/", sameSite: "lax", httpOnly: true });
  revalidatePath("/", "layout");
  redirect("/cadastros?ok=" + encodeURIComponent("Sessão atualizada."));
}

export async function saveCompany(fd: FormData) {
  const name = text(fd, "name");
  let error = "";
  try {
    const session = await getSession();
    if (!can(session.role, "empresas:gerenciar")) throw new Error(DENIED_MESSAGE);
    if (!name) throw new Error("Nome da empresa é obrigatório.");
    if (session.companies.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`Já existe empresa com o nome "${name}".`);
    }
    createCompany(name);
  } catch (err) {
    error = messageOf(err);
  }
  revalidatePath("/cadastros");
  redirect(error ? `/cadastros?erro=${encodeURIComponent(error)}` : `/cadastros?ok=${encodeURIComponent(`Empresa criada: ${name}.`)}`);
}

// ---------- produtos ----------

export async function saveProduct(fd: FormData) {
  const input: ProductInput = {
    sku: text(fd, "sku"),
    name: text(fd, "name"),
    barcode: text(fd, "barcode") || undefined,
    categoryId: optionalId(fd, "categoryId"),
    brandId: optionalId(fd, "brandId"),
    unitCost: numOr(fd, "unitCost", 0),
    minStock: numOr(fd, "minStock", 0),
    maxStock: text(fd, "maxStock") === "" ? undefined : num(fd, "maxStock"),
    reorderPoint: numOr(fd, "reorderPoint", 0),
    expiresAt: text(fd, "expiresAt") || undefined,
  };

  await run("/produtos", "produtos:editar", (db, actor) => {
    const normalized = normalizeProduct(input);
    assertUniqueSku(db.products, normalized.sku);
    const id = newId();
    db.products.push({ id, ...normalized });
    logAudit(db, actor, "criar", "produto", id, `${normalized.sku} - ${normalized.name}`);
    return "Produto cadastrado.";
  });
}

export async function deleteProduct(fd: FormData) {
  const id = text(fd, "id");
  await run("/produtos", "produtos:editar", (db, actor) => {
    const product = db.products.find((p) => p.id === id);
    if (!product) throw new Error("Produto não encontrado.");
    const used =
      db.movements.some((m) => m.productId === id) ||
      db.quotes.some((q) => q.productId === id) ||
      db.orders.some((o) => o.items.some((i) => i.productId === id));
    if (used) throw new Error("Este produto tem movimentações, cotações ou pedidos e não pode ser excluído.");
    db.products = db.products.filter((p) => p.id !== id);
    logAudit(db, actor, "excluir", "produto", id, `${product.sku} - ${product.name}`);
    return "Produto excluído.";
  });
}

// ---------- cadastros simples ----------

type NamedCollection = "categories" | "brands" | "suppliers" | "warehouses";

async function saveNamed(fd: FormData, collection: NamedCollection, label: string) {
  const name = text(fd, "name");
  const document = text(fd, "document") || undefined;
  const kindRaw = text(fd, "kind");
  const kind: WarehouseKind = kindRaw === "filial" ? "filial" : "deposito";
  const feminine = label === "categoria" || label === "marca" || label === "filial";

  await run("/cadastros", "cadastros:editar", (db, actor) => {
    if (!name) throw new Error(`Nome da ${label} é obrigatório.`);
    const clash = db[collection].some((item) => item.name.toLowerCase() === name.toLowerCase());
    if (clash) throw new Error(`Já existe ${label} com o nome "${name}".`);
    const id = newId();
    if (collection === "suppliers") {
      db.suppliers.push({ id, name, document });
    } else if (collection === "warehouses") {
      db.warehouses.push({ id, name, kind });
    } else {
      (db[collection] as { id: string; name: string }[]).push({ id, name });
    }
    logAudit(db, actor, "criar", label, id, name);
    const cap = `${label[0].toUpperCase()}${label.slice(1)}`;
    return `${cap} cadastr${feminine ? "ada" : "ado"}: ${name}.`;
  });
}

export async function saveCategory(fd: FormData) {
  await saveNamed(fd, "categories", "categoria");
}
export async function saveBrand(fd: FormData) {
  await saveNamed(fd, "brands", "marca");
}
export async function saveSupplier(fd: FormData) {
  await saveNamed(fd, "suppliers", "fornecedor");
}
export async function saveWarehouse(fd: FormData) {
  await saveNamed(fd, "warehouses", text(fd, "kind") === "filial" ? "filial" : "depósito");
}

const USER_ROLES: UserRole[] = ["admin", "gestor", "operador", "leitura"];

export async function saveUser(fd: FormData) {
  const name = text(fd, "name");
  const email = text(fd, "email").toLowerCase();
  const role = text(fd, "role") as UserRole;
  await run("/cadastros", "usuarios:gerenciar", (db, actor) => {
    if (!name) throw new Error("Nome do usuário é obrigatório.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail inválido.");
    if (!USER_ROLES.includes(role)) throw new Error("Perfil de acesso inválido.");
    if (db.users.some((u) => u.email === email)) throw new Error(`Já existe usuário com o e-mail ${email}.`);
    const id = newId();
    db.users.push({ id, name, email, role });
    logAudit(db, actor, "criar", "usuário", id, `${name} (${role})`);
    return `Usuário cadastrado: ${name}.`;
  });
}

// ---------- movimentações ----------

export async function saveMovement(fd: FormData) {
  const type = text(fd, "type") as MovementType;
  const input: MovementInput = {
    type,
    productId: text(fd, "productId"),
    warehouseId: text(fd, "warehouseId"),
    targetWarehouseId: type === "transferencia" ? optionalId(fd, "targetWarehouseId") : undefined,
    quantity: num(fd, "quantity"),
    unitCost: text(fd, "unitCost") === "" ? undefined : num(fd, "unitCost"),
    supplierId: optionalId(fd, "supplierId"),
    note: text(fd, "note") || undefined,
  };

  await run("/movimentacoes", "movimentar", (db, actor) => {
    if (!MOVEMENT_TYPES.includes(type)) throw new Error("Tipo de movimentação inválido.");
    const product = db.products.find((p) => p.id === input.productId);
    if (!product) throw new Error("Produto não encontrado.");
    if (!db.warehouses.some((w) => w.id === input.warehouseId)) throw new Error("Depósito não encontrado.");
    validateMovement(input, computeBalances(db.movements));
    const id = newId();
    db.movements.push({ id, ...input, createdAt: new Date().toISOString() });
    logAudit(db, actor, "movimentar", "movimentação", id, `${type} ${input.quantity} x ${product.sku}`);
    return `Movimentação registrada: ${type}, ${input.quantity} un. de ${product.sku}.`;
  });
}

// ---------- inventário ----------

export async function createInventory(fd: FormData) {
  const warehouseId = text(fd, "warehouseId");
  const kind = text(fd, "kind") === "rotativo" ? "rotativo" : "geral";
  let newInventoryId = "";
  let error = "";
  try {
    const session = await getSession();
    if (!can(session.role, "contar")) throw new Error(DENIED_MESSAGE);
    updateDatabase(session.companyId, (db) => {
      if (!db.warehouses.some((w) => w.id === warehouseId)) throw new Error("Depósito não encontrado.");
      const snap = buildSnapshot(db);
      let productIds: string[];
      if (kind === "geral") {
        productIds = db.products.map((p) => p.id);
      } else {
        const classes = Object.fromEntries(snap.abcClasses);
        const day = Math.floor(Date.now() / DAY_MS);
        productIds = rotatingBatch(classes, day);
      }
      if (productIds.length === 0) throw new Error("Não há produtos para contar.");
      newInventoryId = newId();
      db.inventories.push({
        id: newInventoryId,
        warehouseId,
        kind,
        productIds,
        counted: {},
        createdAt: new Date().toISOString(),
      });
      logAudit(db, { name: session.user?.name ?? "sem usuário", role: session.role }, "criar", "inventário", newInventoryId, `${kind}, ${productIds.length} itens`);
    });
  } catch (err) {
    error = messageOf(err);
  }
  if (error) redirect(`/inventario?erro=${encodeURIComponent(error)}`);
  revalidatePath("/inventario");
  redirect(`/inventario/${newInventoryId}`);
}

export async function saveCount(fd: FormData) {
  const inventoryId = text(fd, "inventoryId");
  await run(`/inventario/${inventoryId}`, "contar", (db, actor) => {
    const inv = db.inventories.find((i) => i.id === inventoryId);
    if (!inv) throw new Error("Inventário não encontrado.");
    let saved = 0;
    for (const [key, raw] of fd.entries()) {
      if (!key.startsWith("count_") || String(raw).trim() === "") continue;
      const productId = key.slice("count_".length);
      if (!inv.productIds.includes(productId)) continue;
      const qty = parseDecimal(String(raw).trim());
      if (!Number.isInteger(qty) || qty < 0) throw new Error("Contagem deve ser um inteiro maior ou igual a zero.");
      inv.counted[productId] = qty;
      saved++;
    }
    logAudit(db, actor, "contar", "inventário", inv.id, `${saved} item(ns) contado(s)`);
    return `${saved} contagem(ns) salva(s).`;
  });
}

/** Aplica as divergências como ajustes: sobra vira entrada, falta vira saída. */
export async function applyInventoryAdjustments(fd: FormData) {
  const inventoryId = text(fd, "inventoryId");
  await run(`/inventario/${inventoryId}`, "ajustar_estoque", (db, actor) => {
    const inv = db.inventories.find((i) => i.id === inventoryId);
    if (!inv) throw new Error("Inventário não encontrado.");
    const balances = computeBalances(db.movements);
    const systemByProduct = new Map<string, number>();
    for (const productId of Object.keys(inv.counted)) {
      systemByProduct.set(productId, balanceOf(balances, productId, inv.warehouseId));
    }
    const { divergences } = compareCount(systemByProduct, inv.counted);
    if (divergences.length === 0) return "Nenhuma divergência para ajustar.";

    const now = new Date().toISOString();
    for (const d of divergences) {
      db.movements.push({
        id: newId(),
        type: d.difference > 0 ? "entrada" : "saida",
        productId: d.productId,
        warehouseId: inv.warehouseId,
        quantity: Math.abs(d.difference),
        note: `Ajuste de inventário ${inv.id}`,
        createdAt: now,
      });
    }
    logAudit(db, actor, "ajustar", "inventário", inv.id, `${divergences.length} ajuste(s)`);
    return `${divergences.length} ajuste(s) lançado(s) no estoque.`;
  });
}

// ---------- compras ----------

export async function saveQuote(fd: FormData) {
  const productId = text(fd, "productId");
  const supplierId = text(fd, "supplierId");
  const unitPrice = num(fd, "unitPrice");
  await run("/compras", "compras:editar", (db, actor) => {
    if (!db.products.some((p) => p.id === productId)) throw new Error("Produto não encontrado.");
    if (!db.suppliers.some((s) => s.id === supplierId)) throw new Error("Fornecedor não encontrado.");
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error("Preço deve ser maior ou igual a zero.");
    const id = newId();
    db.quotes.push({ id, productId, supplierId, unitPrice, createdAt: new Date().toISOString() });
    logAudit(db, actor, "cotar", "cotação", id, `${unitPrice}`);
    return "Cotação registrada.";
  });
}

/**
 * Cria pedidos a partir das sugestões de compra (reposição, falta e previsão de demanda).
 * Usa a melhor cotação de cada produto e agrupa por fornecedor. Produto sem cotação fica de fora.
 */
export async function generateOrdersFromSuggestions() {
  await run("/compras", "compras:editar", (db, actor) => {
    const suggestions = purchaseSuggestions(db, new Date());
    const bySupplier = new Map<string, { productId: string; quantity: number; unitPrice: number }[]>();
    let withoutQuote = 0;

    for (const s of suggestions) {
      if (s.supplierId === undefined || s.unitPrice === undefined) {
        withoutQuote++;
        continue;
      }
      const list = bySupplier.get(s.supplierId) ?? [];
      list.push({ productId: s.productId, quantity: s.quantity, unitPrice: s.unitPrice });
      bySupplier.set(s.supplierId, list);
    }

    const now = new Date().toISOString();
    for (const [supplierId, items] of bySupplier) {
      db.orders.push({ id: newId(), supplierId, items, status: "solicitado", createdAt: now });
    }
    logAudit(db, actor, "gerar", "pedidos", "sugestoes", `${bySupplier.size} pedido(s)`);
    const extra = withoutQuote ? ` ${withoutQuote} produto(s) sem cotação ficaram de fora.` : "";
    return `${bySupplier.size} pedido(s) criado(s).${extra}`;
  });
}

export async function advanceOrder(fd: FormData) {
  const orderId = text(fd, "orderId");
  const target = text(fd, "target") as PurchaseStatus;
  await run("/compras", "compras:editar", (db, actor) => {
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Pedido não encontrado.");
    order.status = nextPurchaseStatus(order.status, target);
    if (target === "recebido") {
      const warehouseId = db.warehouses[0]?.id;
      if (!warehouseId) throw new Error("Cadastre um depósito antes de receber pedidos.");
      const now = new Date().toISOString();
      for (const item of order.items) {
        db.movements.push({
          id: newId(),
          type: "entrada",
          productId: item.productId,
          warehouseId,
          quantity: item.quantity,
          unitCost: item.unitPrice,
          supplierId: order.supplierId,
          note: `Recebimento do pedido ${order.id}`,
          createdAt: now,
        });
      }
    }
    logAudit(db, actor, "status", "pedido", order.id, target);
    return `Pedido atualizado: ${target}.`;
  });
}

// ---------- importação de produtos (CSV) ----------

export async function importProducts(fd: FormData) {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) {
    redirect(`/importar-exportar?erro=${encodeURIComponent("Escolha um arquivo CSV.")}`);
  }
  const content = await (file as File).text();
  const table = parseCsv(content);

  const required = ["sku", "nome"];
  const missing = required.filter((h) => !table.headers.includes(h));
  if (missing.length) {
    redirect(`/importar-exportar?erro=${encodeURIComponent(`Colunas obrigatórias faltando: ${missing.join(", ")}.`)}`);
  }

  // Tudo ou nada: se qualquer linha tiver erro, nada é importado.
  const rowErrors: string[] = [];
  const inputs: ProductInput[] = [];
  table.rows.forEach((row, idx) => {
    try {
      inputs.push(
        normalizeProduct({
          sku: row.sku ?? "",
          name: row.nome ?? "",
          barcode: row.codigo_barras || undefined,
          unitCost: row.custo ? parseDecimal(row.custo) : 0,
          minStock: row.minimo ? parseDecimal(row.minimo) : 0,
          maxStock: row.maximo ? parseDecimal(row.maximo) : undefined,
          reorderPoint: row.reposicao ? parseDecimal(row.reposicao) : 0,
          expiresAt: row.validade || undefined,
        }),
      );
    } catch (err) {
      rowErrors.push(`linha ${idx + 2}: ${messageOf(err)}`);
    }
  });
  if (rowErrors.length) {
    redirect(`/importar-exportar?erro=${encodeURIComponent(rowErrors.slice(0, 5).join(" | "))}`);
  }

  await run("/importar-exportar", "importar", (db, actor) => {
    const seen = new Set<string>();
    for (const input of inputs) {
      if (seen.has(input.sku)) throw new Error(`SKU ${input.sku} aparece mais de uma vez no arquivo.`);
      seen.add(input.sku);
      assertUniqueSku(db.products, input.sku);
    }
    for (const input of inputs) {
      const id = newId();
      db.products.push({ id, ...input });
    }
    logAudit(db, actor, "importar", "produtos", "csv", `${inputs.length} produto(s)`);
    return `${inputs.length} produto(s) importado(s).`;
  });
}
