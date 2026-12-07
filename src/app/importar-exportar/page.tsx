import { importProducts } from "@/app/actions";
import { Card, Flash, inputClass, buttonClass } from "@/components/flash";


type SearchParams = { ok?: string; erro?: string };

export default async function ImportExportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Importar e exportar</h1>
      <Flash ok={params.ok} erro={params.erro} />

      <Card title="Importar produtos (CSV)">
        <p className="mb-3 text-sm">
          Colunas: <code>sku</code> e <code>nome</code> (obrigatórias); <code>codigo_barras</code>, <code>custo</code>,{" "}
          <code>minimo</code>, <code>maximo</code>, <code>reposicao</code>, <code>validade</code> (AAAA-MM-DD).
          Aceita separador <code>;</code> ou <code>,</code>. Se uma linha tiver erro, nada é importado.
        </p>
        <form action={importProducts} className="flex flex-wrap items-center gap-3">
          <input className={inputClass + " max-w-sm"} type="file" name="file" accept=".csv,text/csv" required />
          <button className={buttonClass} type="submit">Importar</button>
        </form>
      </Card>

      <Card title="Exportar">
        <ul className="list-disc space-y-2 pl-5 text-sm">
          {[
            { label: "Produtos", href: "/exportar/produtos" },
            { label: "Movimentações", href: "/exportar/movimentacoes" },
            { label: "Relatório mensal", href: "/exportar/relatorio?periodo=mes" },
          ].map((item) => (
            <li key={item.label}>
              {item.label}:{" "}
              <a className="underline" href={`${item.href}${item.href.includes("?") ? "&" : "?"}formato=csv`}>CSV</a>
              {" · "}
              <a className="underline" href={`${item.href}${item.href.includes("?") ? "&" : "?"}formato=xlsx`}>Excel (.xlsx)</a>
              {" · "}
              <a className="underline" href={`${item.href}${item.href.includes("?") ? "&" : "?"}formato=pdf`}>PDF</a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          CSV usa separador <code>;</code>, que o Excel em português abre direto.
        </p>
      </Card>
    </>
  );
}
