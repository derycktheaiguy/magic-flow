import { describe, expect, it } from "vitest";

// Throwaway proof that the quality gate blocks a failing change. This branch is
// never merged.
describe("CI enforcement proof", () => {
  it("passes after the fix so the same PR becomes mergeable", () => {
    expect(1).toBe(1);
  });
});
