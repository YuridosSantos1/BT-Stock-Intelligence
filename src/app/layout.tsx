import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "BT Stock Intelligence",
  description: "Gestão de estoque, compras e logística",
};

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/produtos", label: "Produtos" },
  { href: "/cadastros", label: "Cadastros" },
  { href: "/movimentacoes", label: "Movimentações" },
  { href: "/alertas", label: "Alertas" },
  { href: "/inventario", label: "Inventário" },
  { href: "/compras", label: "Compras" },
  { href: "/fornecedores", label: "Fornecedores" },
  { href: "/relatorios", label: "Relatórios" },
  { href: "/importar-exportar", label: "Importar / Exportar" },
  { href: "/assistente", label: "Assistente" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900 flex flex-col md:flex-row">
        <nav aria-label="Principal" className="md:w-56 bg-slate-900 text-slate-100 p-4">
          <p className="font-semibold mb-4">BT Stock Intelligence</p>
          <ul className="flex flex-wrap gap-2 md:flex-col">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link className="block rounded px-2 py-1 hover:bg-slate-700" href={item.href}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <main className="flex-1 p-4 md:p-8 max-w-6xl w-full">
          <Suspense fallback={<p className="text-sm text-slate-500">Carregando...</p>}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}
