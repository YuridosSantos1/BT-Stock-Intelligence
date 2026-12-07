export type Id = string;

export type Category = { id: Id; name: string };
export type Brand = { id: Id; name: string };
export type Supplier = { id: Id; name: string; document?: string };
export type WarehouseKind = "deposito" | "filial";
export type Warehouse = { id: Id; name: string; kind?: WarehouseKind };

export type UserRole = "admin" | "gestor" | "operador" | "leitura";
export type User = { id: Id; name: string; email: string; role: UserRole };

export type Product = {
  id: Id;
  sku: string;
  barcode?: string;
  name: string;
  categoryId?: Id;
  brandId?: Id;
  unitCost: number;
  minStock: number;
  maxStock?: number;
  reorderPoint: number;
  expiresAt?: string; // AAAA-MM-DD
};

export type MovementType = "entrada" | "saida" | "devolucao" | "transferencia" | "perda";

export type Movement = {
  id: Id;
  type: MovementType;
  productId: Id;
  warehouseId: Id;
  targetWarehouseId?: Id; // só em transferência
  quantity: number;
  unitCost?: number;
  supplierId?: Id;
  note?: string;
  createdAt: string; // ISO
};

export type PurchaseStatus = "solicitado" | "cotado" | "pedido" | "recebido";

export type Quote = {
  id: Id;
  productId: Id;
  supplierId: Id;
  unitPrice: number;
  createdAt: string;
};

export type PurchaseOrderItem = { productId: Id; quantity: number; unitPrice: number };

export type PurchaseOrder = {
  id: Id;
  supplierId: Id;
  items: PurchaseOrderItem[];
  status: PurchaseStatus;
  createdAt: string;
};

export type InventoryKind = "geral" | "rotativo";

export type InventoryCount = {
  id: Id;
  warehouseId: Id;
  kind: InventoryKind;
  productIds: Id[];
  counted: Record<Id, number>; // productId -> quantidade contada
  createdAt: string;
};

export type AuditEntry = {
  id: Id;
  action: string;
  entity: string;
  entityId: Id;
  summary: string;
  createdAt: string;
};

export type Company = { id: Id; name: string };

/** Dados de uma empresa. Cada empresa tem seu próprio conjunto de cadastros e movimentos. */
export type Database = {
  categories: Category[];
  brands: Brand[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
  users: User[];
  products: Product[];
  movements: Movement[];
  quotes: Quote[];
  orders: PurchaseOrder[];
  inventories: InventoryCount[];
  audit: AuditEntry[];
};
