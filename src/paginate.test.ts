import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { paginate } from "./paginate";

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const flat = (pages: string[][]) => pages.flat().join(" ");
const shortWord = fc.stringMatching(/^[^\s]{1,40}$/);

describe("paginate", () => {
  it("never exceeds 40 columns", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 800 }), (t) =>
        paginate(t).every((p) => p.every((l) => l.length <= 40)),
      ),
    );
  });

  it("never exceeds 24 lines per page", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 3000 }), (t) =>
        paginate(t).every((p) => p.length <= 24),
      ),
    );
  });

  it("keeps the words in order (words up to 40 characters)", () => {
    fc.assert(
      fc.property(fc.array(shortWord, { maxLength: 300 }), (ws) => {
        expect(words(flat(paginate(ws.join(" "))))).toEqual(ws);
      }),
    );
  });

  it("keeps all characters in order when long words are hard-split", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 1500 }), (t) => {
        expect(words(flat(paginate(t))).join("")).toBe(words(t).join(""));
      }),
    );
  });

  it("gives one empty page for empty or blank text", () => {
    expect(paginate("")).toEqual([[]]);
    expect(paginate("  \n\t ")).toEqual([[]]);
  });

  it("honours custom width and height", () => {
    expect(paginate("aaa bbb ccc", 7, 1)).toEqual([["aaa bbb"], ["ccc"]]);
  });

  it("hard-splits a word longer than the width", () => {
    expect(paginate("x".repeat(45))).toEqual([["x".repeat(40), "xxxxx"]]);
  });
});
