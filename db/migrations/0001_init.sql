-- Esquema inicial do BT Stock Intelligence (PostgreSQL / Supabase).
-- Cada empresa tem seus próprios dados: toda tabela de negócio carrega company_id.

CREATE TABLE companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id          uuid PRIMARY KEY,           -- igual ao id do Supabase Auth
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  full_name   text NOT NULL,
  email       text NOT NULL,
  role        text NOT NULL CHECK (role IN ('admin', 'gestor', 'operador', 'leitura')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, email)
);

CREATE TABLE warehouses (                   -- depósitos e filiais
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name        text NOT NULL,
  UNIQUE (company_id, name)
);

CREATE TABLE categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name        text NOT NULL,
  UNIQUE (company_id, name)
);

CREATE TABLE brands (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name        text NOT NULL,
  UNIQUE (company_id, name)
);

CREATE TABLE suppliers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name        text NOT NULL,
  document    text,                       -- CNPJ/CPF: dado pessoal, tratar conforme a LGPD
  UNIQUE (company_id, name)
);

CREATE TABLE products (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  sku             text NOT NULL,
  barcode         text,                   -- código de barras / QR lido na entrada
  name            text NOT NULL,
  category_id     uuid REFERENCES categories (id) ON DELETE SET NULL,
  brand_id        uuid REFERENCES brands (id) ON DELETE SET NULL,
  unit_cost       numeric(14, 4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  min_stock       integer NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  max_stock       integer CHECK (max_stock IS NULL OR max_stock >= min_stock),
  reorder_point   integer NOT NULL DEFAULT 0 CHECK (reorder_point >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, sku)
);

CREATE INDEX products_company_barcode_idx ON products (company_id, barcode);
CREATE INDEX products_category_idx ON products (category_id);
CREATE INDEX products_brand_idx ON products (brand_id);

CREATE TABLE stock_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  product_id      uuid NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  warehouse_id    uuid NOT NULL REFERENCES warehouses (id) ON DELETE RESTRICT,
  target_warehouse_id uuid REFERENCES warehouses (id) ON DELETE RESTRICT,
  type            text NOT NULL CHECK (type IN ('entrada', 'saida', 'devolucao', 'transferencia')),
  quantity        integer NOT NULL CHECK (quantity > 0),
  unit_cost       numeric(14, 4) CHECK (unit_cost IS NULL OR unit_cost >= 0),
  supplier_id     uuid REFERENCES suppliers (id) ON DELETE SET NULL,
  created_by      uuid REFERENCES users (id) ON DELETE SET NULL,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- transferência precisa de destino diferente da origem; os demais tipos não usam destino
  CHECK (
    (type = 'transferencia' AND target_warehouse_id IS NOT NULL AND target_warehouse_id <> warehouse_id)
    OR (type <> 'transferencia' AND target_warehouse_id IS NULL)
  )
);

CREATE INDEX stock_movements_product_idx ON stock_movements (product_id, created_at);
CREATE INDEX stock_movements_company_idx ON stock_movements (company_id, created_at);

-- Segurança: no Supabase, ative RLS em todas as tabelas expostas e crie políticas por company_id.
-- A chave service_role nunca vai para o frontend.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
