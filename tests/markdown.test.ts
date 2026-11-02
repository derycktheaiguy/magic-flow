import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "@/lib/ai/markdown";

describe("Assistant reply formatting", () => {
  it("reads bold, italics and code inside a line", () => {
    expect(parseInline("**Gate Code:** 2281 and *two* `dogs`")).toEqual([
      { text: "Gate Code:", bold: true },
      { text: " 2281 and " },
      { text: "two", italic: true },
      { text: " " },
      { text: "dogs", code: true },
    ]);
    // Asterisks used as math or in prices are left alone.
    expect(parseInline("2 * 3 = 6, budget $18,000")).toEqual([{ text: "2 * 3 = 6, budget $18,000" }]);
    expect(parseInline("snake_case_name stays")).toEqual([{ text: "snake_case_name stays" }]);
  });

  it("groups lists, headings and paragraphs", () => {
    const blocks = parseMarkdown("**Facts for tomorrow:**\n\n*   **Gate:** 2281\n*   Dogs\n\n1. Text her\n2) Knock\n\n## Next\nCall back\nby Friday");
    expect(blocks.map((b) => b.type)).toEqual(["p", "ul", "ol", "heading", "p"]);
    expect(blocks[1]).toEqual({ type: "ul", items: [[{ text: "Gate:", bold: true }, { text: " 2281" }], [{ text: "Dogs" }]] });
    expect(blocks[2].type === "ol" && blocks[2].items).toHaveLength(2);
    expect(blocks[4]).toEqual({ type: "p", lines: [[{ text: "Call back" }], [{ text: "by Friday" }]] });
  });

  it("keeps markup-looking text as plain text", () => {
    expect(parseMarkdown("<img src=x onerror=alert(1)>")).toEqual([{ type: "p", lines: [[{ text: "<img src=x onerror=alert(1)>" }]] }]);
  });
});
