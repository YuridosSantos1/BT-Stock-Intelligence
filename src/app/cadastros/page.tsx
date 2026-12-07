import { activeCompanyId, getSession } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { saveCategory, saveBrand, saveSupplier, saveWarehouse, saveUser, saveCompany, setSession } from "@/app/actions";
import { can } from "@/lib/domain/permissions";
import { Card, Flash, inputClass, labelClass, buttonClass, tableClass, thClass, tdClass } from "@/components/flash";

type SearchParams = { ok?: string; erro?: string };

function NameForm({ action, placeholder }: { action: (fd: FormData) => Promise<void>; placeholder: string }) {
  return (
    <form action={action} className="flex gap-2">
      <input className={inputClass} name="name" placeholder={placeholder} required />
      <button className={buttonClass} type="submit">Adicionar</button>
    </form>
  );
}

const ROLE_LABEL = { admin: "Administrador", gestor: "Gestor", operador: "Operador", leitura: "Somente leitura" };

export default async function RegistrationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const session = await getSession();
  const db = await loadDatabase(await activeCompanyId());
  const canEdit = can(session.role, "cadastros:editar");
  const canUsers = can(session.role, "usuarios:gerenciar");
  const canCompanies = can(session.role, "empresas:gerenciar");

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Cadastros</h1>
      <Flash ok={params.ok} erro={params.erro} />

      <Card title="Empresa e acesso (sessão deste computador)">
        <p className="mb-3 text-sm">
          Empresa atual: <strong>{session.companies.find((c) => c.id === session.companyId)?.name ?? "—"}</strong> ·
          Usuário: <strong>{session.user?.name ?? "nenhum escolhido"}</strong> · Perfil:{" "}
          <strong>{ROLE_LABEL[session.role]}</strong>
        </p>
        {session.bootstrap && (
          <p className="mb-3 text-sm text-amber-800">
            Nenhum usuário cadastrado: o acesso está como administrador para o primeiro cadastro. Cadastre um usuário para restringir o acesso.
          </p>
        )}
        <form action={setSession} className="grid gap-3 md:grid-cols-3">
          <label className={labelClass}>
            Empresa
            <select className={inputClass} name="companyId" defaultValue={session.companyId}>
              {session.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Entrar como
            <select className={inputClass} name="userId" defaultValue={session.user?.id ?? ""}>
              <option value="">Nenhum (somente leitura)</option>
              {db.users.map((u) => <option key={u.id} value={u.id}>{u.name} ({ROLE_LABEL[u.role]})</option>)}
            </select>
          </label>
          <div className="self-end">
            <button className={buttonClass} type="submit">Trocar sessão</button>
          </div>
        </form>
        <p className="mt-3 text-xs text-slate-500">
          Isto não é login seguro. Quem usa o computador pode trocar a sessão. O login de verdade depende do Supabase Auth, ainda não ligado.
        </p>
      </Card>

      {canCompanies && (
        <Card title="Empresas">
          <form action={saveCompany} className="flex gap-2">
            <input className={inputClass} name="name" placeholder="Nome da nova empresa" required />
            <button className={buttonClass} type="submit">Criar empresa</button>
          </form>
          <p className="mt-3 text-xs text-slate-500">Cada empresa tem produtos, depósitos, usuários e movimentos separados.</p>
        </Card>
      )}

      {!canEdit && <p className="mb-4 text-sm text-amber-800">Seu perfil só pode consultar os cadastros.</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Categorias">
          {canEdit && <NameForm action={saveCategory} placeholder="Nova categoria" />}
          <ul className="mt-3 list-disc pl-5 text-sm">{db.categories.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
        </Card>

        <Card title="Marcas">
          {canEdit && <NameForm action={saveBrand} placeholder="Nova marca" />}
          <ul className="mt-3 list-disc pl-5 text-sm">{db.brands.map((b) => <li key={b.id}>{b.name}</li>)}</ul>
        </Card>

        <Card title="Fornecedores">
          {canEdit && (
            <form action={saveSupplier} className="grid gap-2">
              <input className={inputClass} name="name" placeholder="Nome do fornecedor" required />
              <label className={labelClass}>
                CNPJ / CPF (opcional)
                <input className={inputClass} name="document" />
              </label>
              <button className={buttonClass} type="submit">Adicionar fornecedor</button>
            </form>
          )}
          <ul className="mt-3 list-disc pl-5 text-sm">
            {db.suppliers.map((s) => <li key={s.id}>{s.name}{s.document ? ` (${s.document})` : ""}</li>)}
          </ul>
        </Card>

        <Card title="Depósitos e filiais">
          {canEdit && (
            <form action={saveWarehouse} className="flex flex-wrap gap-2">
              <input className={inputClass + " min-w-40 flex-1"} name="name" placeholder="Nome" required />
              <select className={inputClass + " w-auto"} name="kind" defaultValue="deposito">
                <option value="deposito">Depósito</option>
                <option value="filial">Filial</option>
              </select>
              <button className={buttonClass} type="submit">Adicionar</button>
            </form>
          )}
          <ul className="mt-3 list-disc pl-5 text-sm">
            {db.warehouses.map((w) => (
              <li key={w.id}>{w.name} <span className="text-slate-500">({w.kind === "filial" ? "filial" : "depósito"})</span></li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Usuários e níveis de acesso">
        {canUsers ? (
          <form action={saveUser} className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label className={labelClass}>Nome<input className={inputClass} name="name" required /></label>
            <label className={labelClass}>E-mail<input className={inputClass} type="email" name="email" required /></label>
            <label className={labelClass}>
              Perfil
              <select className={inputClass} name="role" defaultValue="operador">
                <option value="admin">Administrador</option>
                <option value="gestor">Gestor</option>
                <option value="operador">Operador</option>
                <option value="leitura">Somente leitura</option>
              </select>
            </label>
            <div className="self-end">
              <button className={buttonClass} type="submit">Cadastrar usuário</button>
            </div>
          </form>
        ) : (
          <p className="text-sm">Só administradores cadastram usuários.</p>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Administrador: tudo. Gestor: tudo, menos usuários e empresas. Operador: movimenta e conta. Somente leitura: relatórios e exportação.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Nome</th>
                <th className={thClass}>E-mail</th>
                <th className={thClass}>Perfil</th>
              </tr>
            </thead>
            <tbody>
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td className={tdClass}>{u.name}</td>
                  <td className={tdClass}>{u.email}</td>
                  <td className={tdClass}>{ROLE_LABEL[u.role]}</td>
                </tr>
              ))}
              {db.users.length === 0 && (
                <tr><td className={tdClass} colSpan={3}>Nenhum usuário cadastrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
