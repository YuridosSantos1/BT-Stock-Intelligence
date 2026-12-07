# BT Stock Intelligence

Sistema web de gestão de estoque, compras e logística para pequenas e médias empresas. Pensado para mais de 10 mil produtos, com várias empresas, filiais e depósitos.

> **Status:** módulos de estoque, compras, inventário, fornecedores, relatórios, exportação (CSV, .xlsx, PDF), permissões e múltiplas empresas implementados e testados. Assistente com Gemini ligado (chave no cofre do OpenBot). Ligação com Supabase e login real pendentes (faltam chaves do projeto).

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS
- PostgreSQL via Supabase
- Vitest para testes

## Como rodar

Pré-requisitos: Node.js 24 e npm.

```powershell
npm install
Copy-Item .env.example .env.local   # depois preencha os valores
npm run dev
```

Acesse http://localhost:3000.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm run lint` | ESLint |
| `npm run typecheck` | Checagem de tipos sem gerar arquivos |
| `npm test` | Testes unitários (Vitest) |

## Banco de dados

O esquema inicial fica em `db/migrations/0001_init.sql`. Aplique no projeto Supabase pelo SQL Editor, ou pela CLI do Supabase quando as migrations forem organizadas.

Todas as tabelas de negócio têm `company_id`, para separar os dados de cada empresa. Antes de expor qualquer tabela ao frontend, crie as políticas de RLS por `company_id`.

## Regras de negócio já implementadas

- **Curva ABC** (`src/lib/stock/abc.ts`): classe A até 80% do valor acumulado, B até 95%, C no restante. Itens sem valor ficam em C.

## Segurança

- Nenhum segredo no código. Use `.env.local`, que já está no `.gitignore`.
- `SUPABASE_SERVICE_ROLE_KEY` e `OPENAI_API_KEY` ficam só no servidor.
- Dados pessoais de fornecedores e usuários são tratados conforme a LGPD.
