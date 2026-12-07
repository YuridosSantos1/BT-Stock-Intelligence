"use client";

import { useActionState } from "react";
import { ask } from "./actions";
import { Card, inputClass, buttonClass } from "@/components/flash";
import type { AssistantResult } from "@/lib/server/assistant";

export default function AssistantPage() {
  const [result, formAction, pending] = useActionState<AssistantResult | null, FormData>(ask, null);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Assistente de estoque</h1>
      <Card title="Pergunte sobre o estoque">
        <form action={formAction} className="flex flex-col gap-3">
          <label className="text-sm font-medium" htmlFor="question">Pergunta</label>
          <textarea
            id="question"
            name="question"
            rows={3}
            maxLength={1000}
            className={inputClass}
            placeholder="Ex.: quais produtos devo comprar esta semana?"
            required
          />
          <div>
            <button className={buttonClass} type="submit" disabled={pending}>
              {pending ? "Consultando..." : "Perguntar"}
            </button>
          </div>
        </form>
        <p className="mt-3 text-xs text-slate-500">
          Os dados enviados são resumos do estoque e SKUs. Não vão dados de fornecedores nem de usuários.
        </p>
      </Card>

      {result && (
        <Card title="Resposta">
          {result.status === "ok" ? (
            <p className="whitespace-pre-wrap text-sm">{result.answer}</p>
          ) : (
            <p className="text-sm text-amber-800" role="status">{result.message}</p>
          )}
        </Card>
      )}
    </>
  );
}
