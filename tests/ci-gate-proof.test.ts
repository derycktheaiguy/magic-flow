import { describe, expect, it } from "vitest";

// Throwaway proof that the quality gate blocks a failing change. This branch is
// never merged.
describe("CI enforcement proof", () => {
  it("fails on purpose so the gate has something to block", () => {
    expect(1).toBe(2);
  });
});
