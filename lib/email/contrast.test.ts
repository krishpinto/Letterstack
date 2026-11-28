import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";

describe("contrastRatio", () => {
  it("measures WCAG contrast between hex colours", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#fff", "#fff")).toBeCloseTo(1, 5);
    // A mid grey on white is just under AA.
    expect(contrastRatio("#777777", "#ffffff")!).toBeLessThan(4.5);
    expect(contrastRatio("#ffffff", "#1F4D3A")!).toBeGreaterThan(4.5);
  });

  it("is the same either way round", () => {
    expect(contrastRatio("#1a1a1a", "#f0ece8")).toBeCloseTo(contrastRatio("#f0ece8", "#1a1a1a")!, 10);
  });

  it("says nothing about colours it can't read", () => {
    expect(contrastRatio("red", "#ffffff")).toBeNull();
    expect(contrastRatio("rgb(0,0,0)", "#ffffff")).toBeNull();
  });
});
