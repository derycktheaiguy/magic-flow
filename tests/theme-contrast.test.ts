import { describe, expect, it } from "vitest";
import { contrast, readableOn, TEXT_PAIRS, THEMES, themeTokens } from "@/lib/theme/themes";

// Field crews read this on a phone in daylight: body text must reach AAA (7:1),
// everything else carrying text must reach AA (4.5:1), in every theme.
describe.each(THEMES.map((t) => t.id))("theme %s", (id) => {
  const tokens = themeTokens(id);
  it.each(TEXT_PAIRS)("%s on %s", (fg, bg, min) => {
    expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
  });
});

describe("brand colors", () => {
  it("picks readable text or refuses", () => {
    expect(readableOn("#1d4ed8")).toBe("#ffffff");
    expect(readableOn("#fde047")).toBe("#111111");
    expect(readableOn("#7a7a7a")).toBeNull();
  });
});
