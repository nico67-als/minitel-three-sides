import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { fit, scaleFor, statusLine } from "./screen";

describe("scaleFor", () => {
  it("uses whole numbers, at least 1", () => {
    fc.assert(
      fc.property(fc.nat(5000), fc.nat(5000), (w, h) => {
        const s = scaleFor(w, h);
        expect(Number.isInteger(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(1);
      }),
    );
  });

  it("fits whenever the reference size fits", () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 5000 }), fc.integer({ min: 250, max: 5000 }), (w, h) => {
        const s = scaleFor(w, h);
        expect(320 * s).toBeLessThanOrEqual(w);
        expect(250 * s).toBeLessThanOrEqual(h);
      }),
    );
  });
});

describe("statusLine", () => {
  it("is exactly 40 columns", () => {
    expect(statusLine(true, "P 1/3", 0)).toHaveLength(40);
    expect(statusLine(false, "", 12)).toHaveLength(40);
  });
  it("shows indicator, page and score", () => {
    const s = statusLine(true, "P 2/3", 7);
    expect(s).toContain("ONLINE");
    expect(s).toContain("P 2/3");
    expect(s.trimEnd().endsWith("SCORE 7")).toBe(true);
  });
});

it("fit pads and cuts to the width", () => {
  expect(fit("ab", 4)).toBe("ab  ");
  expect(fit("abcdef", 4)).toBe("abcd");
});
