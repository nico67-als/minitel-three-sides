import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  eventKey,
  isValidOrder,
  outletsOf,
  parseEdition,
  scoreGuesses,
  shortLink,
  shuffle,
  versionsFor,
  type Outlet,
} from "./edition";
import { EDITION, event } from "./fixtures";

describe("shuffle", () => {
  it("keeps the same items", () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), fc.infiniteStream(fc.double({ min: 0, max: 0.999, noNaN: true })), (items, stream) => {
        const it = stream[Symbol.iterator]();
        const out = shuffle(items, () => it.next().value as number);
        expect([...out].sort()).toEqual([...items].sort());
      }),
    );
  });
});

describe("versionsFor", () => {
  it("gives letters A, B, C in the order of the outlets", () => {
    const e = EDITION.events[0]!;
    const order: Outlet[] = ["fox", "nyt", "hill"];
    const v = versionsFor(e, order);
    expect(v.map((x) => x.letter)).toEqual(["A", "B", "C"]);
    expect(v.map((x) => x.article.outlet)).toEqual(order);
  });

  it("uses one article per outlet", () => {
    const e = event("X", ["nyt", "fox"]);
    e.articles.push({ ...e.articles[0]!, title: "older" });
    expect(outletsOf(e)).toEqual(["nyt", "fox"]);
    expect(versionsFor(e, ["nyt", "fox"])).toHaveLength(2);
  });

  it("validates an order against the event", () => {
    const e = EDITION.events[1]!;
    expect(isValidOrder(e, ["fox", "nyt"])).toBe(true);
    expect(isValidOrder(e, ["fox", "hill"])).toBe(false);
    expect(isValidOrder(e, ["fox"])).toBe(false);
  });
});

describe("scoreGuesses", () => {
  it("counts right guesses and is bounded by the length", () => {
    expect(scoreGuesses(["nyt", "hill", "fox"], ["nyt", "fox", "hill"])).toBe(1);
    expect(scoreGuesses(["nyt", "hill", "fox"], ["nyt", "hill", "fox"])).toBe(3);
    expect(scoreGuesses(["nyt", "fox"], [])).toBe(0);
  });
});

describe("shortLink", () => {
  it("drops www and the query, and fits the width", () => {
    expect(shortLink("https://www.nytimes.com/2026/11/01/us/story.html?smid=x", 60)).toBe("nytimes.com/2026/11/01/us/story.html");
    fc.assert(
      fc.property(fc.webUrl(), fc.integer({ min: 5, max: 40 }), (url, max) => shortLink(url, max).length <= max),
    );
  });

  it("cuts long links with dots", () => {
    expect(shortLink("https://example.com/a-very-long-path-name", 20)).toBe("example.com/a-ver...");
  });

  it("returns an empty string for a bad URL", () => {
    expect(shortLink("not a url", 20)).toBe("");
  });
});

describe("parseEdition", () => {
  it("accepts the API shape and ignores extra fields", () => {
    const e = parseEdition({ ...EDITION, feedErrors: [] });
    expect(e.events).toHaveLength(2);
    expect(e.blindSpots).toHaveLength(1);
  });

  it("throws on a wrong top-level shape", () => {
    expect(() => parseEdition(null)).toThrow();
    expect(() => parseEdition({ events: [] })).toThrow();
    expect(() => parseEdition({ error: "Edition unavailable" })).toThrow();
  });

  it("drops articles with a non-web link, and events left with fewer than two outlets", () => {
    const bad = event("Bad", ["nyt", "fox"]);
    bad.articles[0]!.link = "javascript:alert(1)";
    const e = parseEdition({ events: [bad, EDITION.events[0]], blindSpots: [] });
    expect(e.events.map((x) => x.label)).toEqual(["Fed holds rates"]);
  });
});

describe("eventKey", () => {
  it("ignores the label and the article order, and changes with the articles", () => {
    const e = EDITION.events[0]!;
    expect(eventKey({ ...e, label: "Other wording" })).toBe(eventKey(e));
    expect(eventKey({ ...e, articles: [...e.articles].reverse() })).toBe(eventKey(e));
    expect(eventKey(EDITION.events[1]!)).not.toBe(eventKey(e));
    expect(eventKey(e).split("|")).toHaveLength(3);
  });
});
