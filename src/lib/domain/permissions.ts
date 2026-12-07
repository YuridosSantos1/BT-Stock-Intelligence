import type { UserRole } from "./types";

export type Permission =
  | "produtos:editar"
  | "cadastros:editar"
  | "movimentar"
  | "contar"
  | "ajustar_estoque"
  | "compras:editar"
  | "importar"
  | "exportar"
  | "relatorios:ver"
  | "usuarios:gerenciar"
  | "empresas:gerenciar";

const READ_ONLY: Permission[] = ["relatorios:ver", "exportar"];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: [
    "produtos:editar",
    "cadastros:editar",
    "movimentar",
    "contar",
    "ajustar_estoque",
    "compras:editar",
    "importar",
    "exportar",
    "relatorios:ver",
    "usuarios:gerenciar",
    "empresas:gerenciar",
  ],
  gestor: [
    "produtos:editar",
    "cadastros:editar",
    "movimentar",
    "contar",
    "ajustar_estoque",
    "compras:editar",
    "importar",
    "exportar",
    "relatorios:ver",
  ],
  operador: ["movimentar", "contar", ...READ_ONLY],
  leitura: [...READ_ONLY],
};

export function can(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export const DENIED_MESSAGE = "Seu perfil não permite esta ação.";
