import { cookies } from "next/headers";
import type { Company, User, UserRole } from "../domain/types";
import { listCompanies, readDatabase } from "./store";

/**
 * Sessão local: empresa e usuário escolhidos no cabeçalho do sistema, guardados em cookies.
 * ATENÇÃO: isso NÃO é autenticação. Quem acessa o computador pode trocar o cookie.
 * Login de verdade (Supabase Auth) depende das chaves do projeto e ainda não está ligado.
 *
 * Regra de perfil:
 * - usuário escolhido: vale o perfil dele;
 * - nenhum usuário cadastrado na empresa: acesso de administrador, para o primeiro cadastro;
 * - usuários cadastrados, mas nenhum escolhido: somente leitura.
 */

export const COMPANY_COOKIE = "bt_company";
export const USER_COOKIE = "bt_user";

export type Session = {
  companyId: string;
  companies: Company[];
  user: User | null;
  role: UserRole;
  bootstrap: boolean;
};

/** Id da empresa ativa, para ler os dados nas páginas e rotas. */
export async function activeCompanyId(): Promise<string> {
  return (await getSession()).companyId;
}

export async function getSession(): Promise<Session> {
  const jar = await cookies();
  const companies = listCompanies();
  const wanted = jar.get(COMPANY_COOKIE)?.value;
  const companyId = companies.find((c) => c.id === wanted)?.id ?? companies[0]?.id ?? "";

  const db = readDatabase(companyId);
  const userId = jar.get(USER_COOKIE)?.value;
  const user = db.users.find((u) => u.id === userId) ?? null;

  const bootstrap = db.users.length === 0;
  const role: UserRole = user ? user.role : bootstrap ? "admin" : "leitura";

  return { companyId, companies, user, role, bootstrap };
}
