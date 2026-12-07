import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { toCsv } from "../domain/csv";
import { csvResponse } from "./csv-response";

export type ExportFormat = "csv" | "xlsx" | "pdf";

export const EXPORT_FORMATS: ExportFormat[] = ["csv", "xlsx", "pdf"];

export type ExportRow = Record<string, string | number | undefined | null>;

/** Gera a resposta de download no formato pedido: CSV (Excel abre direto), .xlsx ou PDF. */
export async function exportResponse(
  format: ExportFormat,
  baseName: string,
  title: string,
  headers: string[],
  rows: ExportRow[],
): Promise<Response> {
  if (format === "csv") {
    return csvResponse(toCsv(headers, rows), `${baseName}.csv`);
  }
  if (format === "xlsx") {
    const bytes = await toXlsx(headers, rows, title);
    return new Response(new Blob([bytes]), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
      },
    });
  }
  const bytes = await toPdf(headers, rows, title);
  return new Response(new Blob([bytes as BlobPart]), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${baseName}.pdf"`,
    },
  });
}

export function parseFormat(raw: string | null): ExportFormat {
  return EXPORT_FORMATS.includes(raw as ExportFormat) ? (raw as ExportFormat) : "csv";
}

async function toXlsx(headers: string[], rows: ExportRow[], title: string): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "BT Stock Intelligence";
  const sheet = workbook.addWorksheet(title.slice(0, 31));
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  for (const row of rows) {
    sheet.addRow(headers.map((h) => row[h] ?? ""));
  }
  headers.forEach((h, i) => {
    sheet.getColumn(i + 1).width = Math.min(Math.max(h.length + 2, 12), 40);
  });
  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}

async function toPdf(headers: string[], rows: ExportRow[], title: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  // A4 deitado: cabe mais colunas.
  const width = 842;
  const height = 595;
  const margin = 36;
  const usable = width - margin * 2;
  const colWidth = usable / Math.max(headers.length, 1);
  const fontSize = 8;
  const rowHeight = 14;

  let page = pdf.addPage([width, height]);
  let y = height - margin;

  const drawHeader = () => {
    page.drawText(title, { x: margin, y, size: 13, font: bold, color: rgb(0.07, 0.12, 0.2) });
    y -= 12;
    page.drawText(`Gerado em ${new Date().toLocaleString("pt-BR")}`, { x: margin, y, size: 7, font, color: rgb(0.4, 0.4, 0.4) });
    y -= 18;
    headers.forEach((h, i) => drawCell(page, font, bold, h, i, y, colWidth, margin, fontSize, true));
    y -= rowHeight;
  };

  drawHeader();
  for (const row of rows) {
    if (y < margin + rowHeight) {
      page = pdf.addPage([width, height]);
      y = height - margin;
      drawHeader();
    }
    headers.forEach((h, i) => drawCell(page, font, font, String(row[h] ?? ""), i, y, colWidth, margin, fontSize, false));
    y -= rowHeight;
  }
  if (rows.length === 0) {
    page.drawText("Nenhum registro.", { x: margin, y, size: fontSize, font });
  }

  return pdf.save();
}

function drawCell(
  page: PDFPage,
  font: PDFFont,
  boldFont: PDFFont,
  value: string,
  column: number,
  y: number,
  colWidth: number,
  margin: number,
  size: number,
  isHeader: boolean,
) {
  const maxWidth = colWidth - 6;
  let text = value.replace(/[\r\n]+/g, " ");
  while (text.length > 1 && (isHeader ? boldFont : font).widthOfTextAtSize(text, size) > maxWidth) {
    text = text.slice(0, -1);
  }
  if (text !== value.replace(/[\r\n]+/g, " ")) text = text.slice(0, -2) + "..";
  page.drawText(text, {
    x: margin + column * colWidth + 3,
    y,
    size,
    font: isHeader ? boldFont : font,
    color: isHeader ? rgb(0.07, 0.12, 0.2) : rgb(0, 0, 0),
  });
}
