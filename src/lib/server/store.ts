import { connection } from "next/server";
import { mkdirSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AuditEntry, Company, Database } from "../domain/types";

/**
 * Armazenamento local em arquivo JSON (data/db.json), para desenvolver sem banco.
 * Cada empresa tem o seu próprio Database. O esquema SQL do Supabase está em db/migrations;
 * a troca para o Supabase é uma etapa à parte, que depende das chaves do projeto.
 */

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "db.json");

type StoredCompany = Company & { data: Database };
type StoreFile = { companies: StoredCompany[] };

export function emptyDatabase(): Database {
  return {
    categories: [],
    brands: [],
    suppliers: [],
    warehouses: [{ id: "deposito-principal", name: "Depósito principal", kind: "deposito" }],
    users: [],
    products: [],
    movements: [],
    quotes: [],
    orders: [],
    inventories: [],
    audit: [],
  };
}

function readStore(): StoreFile {
  if (!existsSync(DATA_FILE)) {
    const store: StoreFile = {
      companies: [{ id: newId(), name: "Minha empresa", data: emptyDatabase() }],
    };
    writeStore(store);
    return store;
  }
  const parsed = JSON.parse(readFileSync(DATA_FILE, "utf8")) as StoreFile | Database;
  if ("companies" in parsed) return parsed;
  // Formato antigo (uma empresa só, sem o campo companies): migra para o formato novo.
  return { companies: [{ id: newId(), name: "Minha empresa", data: parsed }] };
}

/** Grava em arquivo temporário e troca no lugar, para não deixar o JSON pela metade. */
function writeStore(store: StoreFile): void {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
  renameSync(tmp, DATA_FILE);
}

export function listCompanies(): Company[] {
  return readStore().companies.map(({ id, name }) => ({ id, name }));
}

/** Retorna a empresa pedida, ou a primeira se o id não existir. */
function findCompany(store: StoreFile, companyId?: string): StoredCompany {
  const company = store.companies.find((c) => c.id === companyId) ?? store.companies[0];
  if (!company) throw new Error("Nenhuma empresa cadastrada.");
  return company;
}

export function readDatabase(companyId?: string): Database {
  return findCompany(readStore(), companyId).data;
}

/** Lê, altera e grava os dados de uma empresa. Se a função lançar erro, nada é gravado. */
export function updateDatabase<T>(companyId: string | undefined, mutate: (db: Database) => T): T {
  const store = readStore();
  const company = findCompany(store, companyId);
  const result = mutate(company.data);
  writeStore(store);
  return result;
}

export function createCompany(name: string): Company {
  const store = readStore();
  const company: StoredCompany = { id: newId(), name, data: emptyDatabase() };
  store.companies.push(company);
  writeStore(store);
  return { id: company.id, name: company.name };
}

export const newId = () => randomUUID();

export function audit(db: Database, action: string, entity: string, entityId: string, summary: string): void {
  const entry: AuditEntry = {
    id: newId(),
    action,
    entity,
    entityId,
    summary,
    createdAt: new Date().toISOString(),
  };
  db.audit.push(entry);
}

/**
 * Leitura para páginas e rotas. Espera a requisição antes de ler o arquivo, para o Next
 * não tentar gerar a página no build (cacheComponents).
 */
export async function loadDatabase(companyId?: string): Promise<Database> {
  await connection();
  return readDatabase(companyId);
}
