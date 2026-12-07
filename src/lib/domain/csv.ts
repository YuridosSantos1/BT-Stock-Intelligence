/**
 * CSV sem dependências. Aceita vírgula ou ponto e vírgula (o Excel em português usa `;`).
 * Campos entre aspas podem conter o separador, quebras de linha e aspas escapadas ("").
 */

export type CsvTable = {
  headers: string[];
  rows: Record<string, string>[];
};

function detectDelimiter(firstLine: string): "," | ";" {
  const commas = (firstLine.match(/,/g) ?? []).length;
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  return semicolons > commas ? ";" : ",";
}

function splitRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      record.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}

export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^﻿/, ""); // remove BOM do Excel
  const firstLine = clean.split(/\r?\n/)[0] ?? "";
  const delimiter = detectDelimiter(firstLine);
  const [headerRow = [], ...dataRows] = splitRecords(clean, delimiter);
  const headers = headerRow.map((h) => h.trim());

  const rows = dataRows.map((cells) => {
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = (cells[idx] ?? "").trim();
    });
    return row;
  });
  return { headers, rows };
}

function escapeCell(value: string | number | undefined | null, delimiter: string): string {
  const text = value === undefined || value === null ? "" : String(value);
  const needsQuotes = text.includes(delimiter) || /["\r\n]/.test(text);
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Gera CSV com separador `;` (padrão do Excel em português). */
export function toCsv(headers: string[], rows: Array<Record<string, string | number | undefined | null>>): string {
  const delimiter = ";";
  const lines = [headers.map((h) => escapeCell(h, delimiter)).join(delimiter)];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h], delimiter)).join(delimiter));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}
