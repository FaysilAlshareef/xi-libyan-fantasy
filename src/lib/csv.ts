/**
 * Tiny CSV/TSV parser for admin imports. Accepts text pasted from Excel / Google Sheets (tabs)
 * or saved .csv files (commas or semicolons). Handles quoted fields and a UTF-8 BOM.
 */
export type Table = { headers: string[]; rows: { line: number; cells: Record<string, string> }[] };

function detectDelimiter(firstLine: string) {
  const counts = [["\t", 0], [";", 0], [",", 0]] as [string, number][];
  for (const c of counts) c[1] = firstLine.split(c[0]).length - 1;
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

function splitRecords(text: string, delim: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out;
}

export const normHeader = (h: string) => h.trim().toLowerCase().replace(/[\s-]+/g, "_");

export function parseTable(raw: string): Table {
  const text = raw.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const records = splitRecords(text, detectDelimiter(firstLine));
  const headers = (records[0] ?? []).map(normHeader);
  const rows = records.slice(1)
    .map((r, i) => ({ line: i + 2, cells: Object.fromEntries(headers.map((h, j) => [h, (r[j] ?? "").trim()])) }))
    .filter((r) => Object.values(r.cells).some((v) => v !== ""));
  return { headers, rows };
}

/** CSV text with a BOM so Excel opens Arabic correctly. */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [headers, ...rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}
