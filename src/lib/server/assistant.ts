import type { Database } from "../domain/types";
import { buildSnapshot, isoDaysAgo, purchaseSuggestions } from "./analytics";
import { totalStock } from "../domain/stock";

export type AssistantResult =
  | { status: "ok"; answer: string }
  | { status: "not_configured"; message: string }
  | { status: "error"; message: string };

/**
 * Resumo numérico do estoque enviado ao modelo. Só agregados e SKUs: sem dados de fornecedores
 * nem de usuários, para respeitar a LGPD.
 */
export function buildAssistantContext(db: Database): string {
  const snap = buildSnapshot(db);
  const count = (kind: string) => snap.alerts.filter((a) => a.kind === kind).length;
  const topA = db.products
    .filter((p) => snap.abcClasses.get(p.id) === "A")
    .slice(0, 20)
    .map((p) => `${p.sku} (estoque ${totalStock(snap.balances, p.id)})`);
  const skusOf = (kind: string) => {
    const list = snap.alerts
      .filter((a) => a.kind === kind)
      .map((a) => db.products.find((p) => p.id === a.productId)?.sku)
      .filter((s): s is string => Boolean(s));
    return list.join(", ") || "nenhum";
  };
  const suggestions = purchaseSuggestions(db, snap.now);

  return [
    `Produtos cadastrados: ${db.products.length}`,
    `Valor do estoque: R$ ${snap.stockValue.toFixed(2)}`,
    `Em falta: ${count("falta")}; abaixo do mínimo: ${count("abaixo_do_minimo")}; no ponto de reposição: ${count("reposicao")}; excesso: ${count("excesso")}; baixo giro: ${count("baixo_giro")}`,
    `Pedidos em aberto: ${db.orders.filter((o) => o.status !== "recebido").length}`,
    `Itens classe A (Curva ABC): ${topA.join(", ") || "nenhum"}`,
    `Produtos em falta: ${skusOf("falta")}`,
    `Produtos abaixo do mínimo: ${skusOf("abaixo_do_minimo")}`,
    `Produtos para comprar (ponto de reposição): ${skusOf("reposicao")}`,
    `Sugestões de compra: ${suggestions.map((s) => `${s.sku} (qtd ${s.quantity}, demanda prevista ${s.forecast})`).join("; ") || "nenhuma"}`,
    `Perdas no período (30 dias): ${db.movements.filter((m) => m.type === "perda" && m.createdAt >= isoDaysAgo(30)).reduce((s, m) => s + m.quantity, 0)} un.`,
  ].join("\n");
}

/** Extrai o texto da resposta do Gemini (candidates[0].content.parts[].text). */
function extractGeminiText(data: unknown): string {
  const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates ?? [];
  return (candidates[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}

const SYSTEM_PROMPT =
  "Você é o assistente de estoque de uma pequena empresa. Responda em português, de forma curta, com base só nos dados fornecidos. Se os dados não bastarem, diga isso.";

/**
 * Pergunta ao Gemini (Google AI Studio). Chave em GEMINI_API_KEY; modelo em GEMINI_MODEL
 * (padrão gemini-2.5-flash). Envia só os resumos de `buildAssistantContext`.
 */
export async function askAssistant(question: string, context: string): Promise<AssistantResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  if (!apiKey) {
    return {
      status: "not_configured",
      message: "Assistente desligado: falta a chave GEMINI_API_KEY (Google AI Studio) no ambiente do servidor.",
    };
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            {
              role: "user",
              parts: [{ text: `Dados atuais do estoque:\n${context}\n\nPergunta: ${question}` }],
            },
          ],
        }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!response.ok) {
      return { status: "error", message: `O serviço de IA respondeu com erro ${response.status}.` };
    }
    const answer = extractGeminiText(await response.json());
    return answer ? { status: "ok", answer } : { status: "error", message: "A IA não devolveu texto." };
  } catch {
    return { status: "error", message: "Não consegui falar com o serviço de IA agora." };
  }
}
