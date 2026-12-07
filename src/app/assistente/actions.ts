"use server";

import { readDatabase } from "@/lib/server/store";
import { activeCompanyId } from "@/lib/server/session";
import { askAssistant, buildAssistantContext, type AssistantResult } from "@/lib/server/assistant";

export async function ask(_prev: AssistantResult | null, fd: FormData): Promise<AssistantResult> {
  const question = String(fd.get("question") ?? "").trim();
  if (!question) return { status: "error", message: "Escreva uma pergunta." };
  if (question.length > 1000) return { status: "error", message: "Pergunta muito longa (máximo 1000 caracteres)." };
  return askAssistant(question, buildAssistantContext(readDatabase(await activeCompanyId())));
}
