import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { initialState, reduce } from "./app";
import type { FunctionKey } from "./keys";

const keys: FunctionKey[] = ["ENVOI", "SUITE", "RETOUR", "SOMMAIRE", "GUIDE", "CONNEXION"];

describe("reduce", () => {
  it("ignores everything but CONNEXION while offline", () => {
    for (const k of keys.filter((k) => k !== "CONNEXION")) {
      const s = initialState(3);
      expect(reduce(s, k)).toEqual(s);
    }
  });

  it("connects, then hangs up", () => {
    const on = reduce(initialState(3), "CONNEXION");
    expect(on.connected).toBe(true);
    expect(reduce(on, "CONNEXION").connected).toBe(false);
  });

  it("keeps the page inside bounds for any key sequence", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...keys), { maxLength: 60 }), fc.integer({ min: 1, max: 6 }), (seq, n) => {
        const s = seq.reduce(reduce, initialState(n));
        expect(s.page).toBeGreaterThanOrEqual(0);
        expect(s.page).toBeLessThan(n);
      }),
    );
  });

  it("SOMMAIRE opens the index and GUIDE opens help", () => {
    const on = reduce(initialState(2), "CONNEXION");
    expect(reduce(on, "SOMMAIRE").view).toBe("index");
    expect(reduce(on, "GUIDE").view).toBe("help");
  });
});
