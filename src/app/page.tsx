import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { buildSnapshot, DAY_MS } from "@/lib/server/analytics";
import { brl, num } from "@/lib/format";
import { Card } from "@/components/flash";



export default async function DashboardPage() {
  const db = await loadDatabase(await activeCompanyId());
  const snap = buildSnapshot(db);
  const countKind = (kind: string) => snap.alerts.filter((a) => a.kind === kind).length;
  const lastMonth = snap.now.getTime() - 30 * DAY_MS;
  const recentMovements = db.movements.filter((m) => new Date(m.createdAt).getTime() >= lastMonth).length;
  const classA = [...snap.abcClasses.values()].filter((c) => c === "A").length;
  const indicators = [
    { label: "Produtos cadastrados", value: num(db.products.length) },
    { label: "Valor do estoque", value: brl(snap.stockValue) },
    { label: "Itens em falta", value: num(countKind("falta")) },
    { label: "Abaixo do mínimo", value: num(countKind("abaixo_do_minimo")) },
    { label: "Pedir reposição", value: num(countKind("reposicao")) },
    { label: "Excesso de estoque", value: num(countKind("excesso")) },
    { label: "Baixo giro", value: num(countKind("baixo_giro")) },
    { label: "Itens classe A (Curva ABC)", value: num(classA) },
    { label: "Movimentações (30 dias)", value: num(recentMovements) },
    { label: "Pedidos em aberto", value: num(db.orders.filter((o) => o.status !== "recebido").length) },
  ];

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Dashboard</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {indicators.map((i) => (
          <div key={i.label} className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">{i.label}</p>
            <p className="mt-1 text-xl font-semibold">{i.value}</p>
          </div>
        ))}
      </div>
      <div className="mt-8">
        <Card title="Próximos passos">
          <ul className="list-disc pl-5 text-sm">
            <li>Cadastre produtos, categorias, marcas, fornecedores e depósitos.</li>
            <li>Registre entradas e saídas para o estoque aparecer aqui.</li>
            <li>Confira os alertas e gere pedidos a partir da reposição.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
