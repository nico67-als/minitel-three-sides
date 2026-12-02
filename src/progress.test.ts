import { describe, expect, it } from "vitest";
import {
  emptyProgress,
  getOrder,
  loadProgress,
  parseProgress,
  resultFor,
  saveProgress,
  todayUtc,
  totals,
  withOrder,
  withResult,
} from "./progress";
import { eventKey } from "./edition";
import { EDITION } from "./fixtures";

const day = "2026-11-01";
const e0 = EDITION.events[0]!;

describe("progress", () => {
  it("round-trips through JSON", () => {
    let p = withOrder(emptyProgress(day), eventKey(e0), ["fox", "nyt", "hill"]);
    p = withResult(p, eventKey(e0), ["fox", "hill", "nyt"]);
    expect(parseProgress(JSON.stringify(p), day)).toEqual(p);
  });

  it("starts over on another day, or on junk", () => {
    const p = withOrder(emptyProgress(day), eventKey(e0), ["fox", "nyt", "hill"]);
    expect(parseProgress(JSON.stringify(p), "2026-11-02")).toEqual(emptyProgress("2026-11-02"));
    for (const junk of [null, "", "{", "[]", "null", '{"day":"2026-11-01","orders":{"x":["bad"]}}']) {
      const r = parseProgress(junk, day);
      expect(r.day).toBe(day);
      expect(getOrder(r, "x")).toBeUndefined();
    }
  });

  it("scores finished events only", () => {
    let p = withOrder(emptyProgress(day), eventKey(e0), ["fox", "nyt", "hill"]);
    expect(resultFor(p, e0)).toBeNull();
    p = withResult(p, eventKey(e0), ["fox", "hill", "nyt"]);
    expect(resultFor(p, e0)?.score).toBe(1);
    expect(totals(p, EDITION.events)).toEqual({ score: 1, max: 3 });
  });

  it("ignores stored data that does not fit the event", () => {
    let p = withOrder(emptyProgress(day), eventKey(e0), ["fox", "nyt"]);
    p = withResult(p, eventKey(e0), ["fox", "nyt"]);
    expect(resultFor(p, e0)).toBeNull();
  });

  it("handles a key like __proto__", () => {
    const p = withOrder(emptyProgress(day), "__proto__", ["nyt"]);
    expect(getOrder(parseProgress(JSON.stringify(p), day), "__proto__")).toEqual(["nyt"]);
    expect(getOrder(emptyProgress(day), "constructor")).toBeUndefined();
  });

  it("saves and loads with a store, and survives a broken store", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const p = withOrder(emptyProgress(day), eventKey(e0), ["fox", "nyt", "hill"]);
    saveProgress(p, store);
    expect(loadProgress(day, store)).toEqual(p);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(() => saveProgress(p, broken)).not.toThrow();
    expect(loadProgress(day, broken)).toEqual(emptyProgress(day));
  });

  it("formats the UTC day", () => {
    expect(todayUtc(new Date("2026-11-01T23:59:59Z"))).toBe("2026-11-01");
  });
});
