// RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside
// quotes, CRLF or LF rows, and a UTF-8 byte-order mark.

export function decodeCsv(bytes: Uint8Array) {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  // Excel on Windows often saves Windows-1252; a replacement character means UTF-8 was wrong.
  const text = utf8.includes("�") ? new TextDecoder("windows-1252").decode(bytes) : utf8;
  return text.replace(/^﻿/, "");
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const blank = (r: string[]) => r.every((v) => v.trim() === "");

// Header row plus records keyed by header. Duplicate headers get " (2)".
// Blank records are dropped; `lines` keeps each record's number in the file
// (the header is 1) so problems point at the right row.
export function readTable(text: string) {
  const all = parseCsv(text);
  const start = all.findIndex((r) => !blank(r));
  const head = start >= 0 ? all[start] : [];
  const body = all.map((r, i) => ({ r, line: i + 1 })).filter(({ r }, i) => i > start && !blank(r));
  const seen = new Map<string, number>();
  const headers = head.map((h, i) => {
    const name = h.trim() || `Column ${i + 1}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n > 1 ? `${name} (${n})` : name;
  });
  const rows = body.map(({ r }) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
  return { headers, rows, lines: body.map((b) => b.line) };
}

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // A leading = @ (or + - not starting a number) makes spreadsheets run a
  // formula; prefix a quote so exports are safe to open. Phone numbers stay as is.
  const safe = /^[=@\t\r]|^[+-](?![\d\s(.])/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const toCsv = (headers: string[], rows: unknown[][]) => "﻿" + [headers, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
