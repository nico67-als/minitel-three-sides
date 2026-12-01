import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { revealedCount, takeChars, totalChars } from "./reveal";

describe("revealedCount", () => {
  it("prints 120 characters per second", () => {
    expect(revealedCount(1000, 5000)).toBe(120);
    expect(revealedCount(500, 5000)).toBe(60);
  });

  it("is monotonic and capped", () => {
    fc.assert(
      fc.property(fc.nat(100000), fc.nat(100000), fc.nat(2000), (a, b, total) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(revealedCount(lo, total)).toBeLessThanOrEqual(revealedCount(hi, total));
        expect(revealedCount(hi, total)).toBeLessThanOrEqual(total);
      }),
    );
  });
});

describe("takeChars", () => {
  it("returns exactly `count` characters", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 1, maxLength: 40 })),
        fc.nat(1000),
        (lines, n) => {
          expect(totalChars(takeChars(lines, n))).toBe(Math.min(n, totalChars(lines)));
        },
      ),
    );
  });
});
