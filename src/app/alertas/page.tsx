import { activeCompanyId } from "@/lib/server/session";
import { loadDatabase } from "@/lib/server/store";
import { buildSnapshot } from "@/lib/server/analytics";
import { Card } from "@/components/flash";
import { num } from "@/lib/format";
import type { AlertKind } from "@/lib/domain/alerts";



const SECTIONS: { kind: AlertKind; title: string; help: string }[] = [
  { kind: "falta", title: "Em falta", help: "Saldo zerado. Compre ou transfira com urgência." },
  { kind: "abaixo_do_minimo", title: "Abaixo do mínimo", help: "Saldo menor que o estoque mínimo cadastrado." },
  { kind: "reposicao", title: "Ponto de reposição", help: "Hora de comprar. Gere o pedido na tela de Compras." },
  { kind: "excesso", title: "Excesso de estoque", help: "Saldo acima do máximo. Evite nova compra." },
  { kind: "baixo_giro", title: "Baixo giro", help: "Tem saldo, mas quase não saiu nos últimos 30 dias." },
];

export default async function AlertsPage() {
  const db = await loadDatabase(await activeCompanyId());
  const snap = buildSnapshot(db);
  const productLabel = (id: string) => {
    const p = db.products.find((x) => x.id === id);
    return p ? `${p.sku} - ${p.name}` : id;
  };

  const soon = snap.now.getTime() + 30 * 24 * 60 * 60 * 1000;
  const expiring = db.products
    .filter((p) => p.expiresAt && new Date(`${p.expiresAt}T23:59:59Z`).getTime() <= soon)
    .sort((a, b) => (a.expiresAt ?? "").localeCompare(b.expiresAt ?? ""));

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Alertas de estoque</h1>
      <p className="mb-6 text-sm text-slate-600">
        Notificações automáticas por e-mail ou WhatsApp ainda não estão ligadas. Por enquanto, os alertas aparecem aqui.
      </p>
      <Card title={`Vencimento em até 30 dias (${num(expiring.length)})`}>
        <p className="mb-3 text-sm text-slate-600">Produtos com validade vencida ou próxima. Dê saída ou desconte antes.</p>
        {expiring.length === 0 ? (
          <p className="text-sm">Nada aqui.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">
            {expiring.map((p) => (
              <li key={p.id}>{p.sku} - {p.name}: vence em {p.expiresAt}</li>
            ))}
          </ul>
        )}
      </Card>
      {SECTIONS.map((section) => {
        const items = snap.alerts.filter((a) => a.kind === section.kind);
        return (
          <Card key={section.kind} title={`${section.title} (${num(items.length)})`}>
            <p className="mb-3 text-sm text-slate-600">{section.help}</p>
            {items.length === 0 ? (
              <p className="text-sm">Nada aqui.</p>
            ) : (
              <ul className="list-disc pl-5 text-sm">
                {items.map((a, i) => (
                  <li key={`${a.productId}-${i}`}>
                    <span className="font-medium">{productLabel(a.productId)}</span>: {a.message}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
    </>
  );
}
