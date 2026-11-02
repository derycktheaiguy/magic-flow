// The small slice of Markdown chat models use (bold, italics, code, bullet and
// numbered lists, headings), parsed to plain data. Rendering builds React
// elements from it, never HTML strings, so model output cannot inject markup.

export type Inline = { text: string; bold?: boolean; italic?: boolean; code?: boolean };
export type Block =
  | { type: "p"; lines: Inline[][] }
  | { type: "heading"; parts: Inline[] }
  | { type: "ul" | "ol"; items: Inline[][] };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  // Code first, then **bold** / __bold__, then *italic* / _italic_.
  const re = /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])|(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])/g;
  let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ text: m[1], code: true });
    else if (m[2] !== undefined || m[3] !== undefined)
      out.push(...parseInline(m[2] ?? m[3]).map((p) => ({ ...p, bold: true })));
    else out.push(...parseInline(m[4] ?? m[5]).map((p) => ({ ...p, italic: true })));
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  let para: Inline[][] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", lines: para });
    para = [];
  };
  for (const raw of src.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const bullet = line.match(BULLET);
    const number = bullet ? null : line.match(NUMBER);
    const heading = bullet || number ? null : line.match(HEADING);
    const listed = bullet ?? number;
    if (listed) {
      flush();
      const type = bullet ? "ul" : "ol";
      const item = parseInline(listed[1]);
      const prev = blocks.at(-1);
      if (prev && prev.type === type) prev.items.push(item);
      else blocks.push({ type, items: [item] });
    } else if (heading) {
      flush();
      blocks.push({ type: "heading", parts: parseInline(heading[1]) });
    } else if (!line.trim()) {
      flush();
    } else if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flush(); // A horizontal rule reads fine as a break.
    } else {
      para.push(parseInline(line.trim()));
    }
  }
  flush();
  return blocks;
}
