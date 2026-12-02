import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Outlet } from "./config.js";
import {
  LABEL_MAX, MAX_BLIND_SPOTS, MAX_EVENTS,
  buildEdition, buildPrompt, flattenArticles, parseGroups, secondsUntilNextUtcMidnight, selectEdition,
  shortenLabel, toEvents,
  type Event, type Grouper,
} from "./edition.js";
import { fetchAllFeeds, type Article } from "./feeds.js";

const NOW = new Date("2026-12-01T17:00:00Z");
const OUTLET_LIST: Outlet[] = ["nyt", "hill", "fox"];

const art = (outlet: Outlet, n: number): Article => ({
  outlet, title: `t${n}`, summary: `s${n}`, link: `https://x/${outlet}/${n}`,
  date: new Date(NOW.getTime() - n * 60_000).toISOString(),
});

describe("parseGroups", () => {
  it("accepts a valid group and trims the label", () => {
    expect(parseGroups({ groups: [{ label: "  Senate leadership vote ", ids: [0, 2, 2] }] }, 3)).toEqual([
      { label: "Senate leadership vote", ids: [0, 2] },
    ]);
  });

  it("throws when the top-level shape is wrong", () => {
    for (const raw of [null, "x", [], {}, { groups: "no" }, { groups: {} }]) {
      expect(() => parseGroups(raw, 3)).toThrow();
    }
  });

  it("drops invalid groups and keeps the valid ones", () => {
    const good = { label: "Good", ids: [0] };
    const bad = [
      null, "x", {},
      { label: "", ids: [1] },
      { label: "   ", ids: [1] },
      { label: 5, ids: [1] },
      { label: "line\nbreak", ids: [1] },
      { label: "tab\there", ids: [1] },
      { label: "No ids", ids: [] },
      { label: "Ids not array", ids: "1" },
      { label: "Unknown id", ids: [1, 99] },
      { label: "Negative id", ids: [-1] },
      { label: "Float id", ids: [1.5] },
      { label: "String id", ids: ["1"] },
    ];
    expect(parseGroups({ groups: [...bad, good] }, 3)).toEqual([good]);
  });

  it("keeps a group with an over-long label and shortens the label on a word boundary", () => {
    const label = "Senate Democrats re-elect Schumer as leader";
    expect(Array.from(label)).toHaveLength(43);
    const [g] = parseGroups({ groups: [{ label, ids: [0] }] }, 1);
    expect(g?.ids).toEqual([0]);
    expect(Array.from(g!.label).length).toBeLessThanOrEqual(LABEL_MAX);
    expect(label.startsWith(g!.label)).toBe(true);
    expect(g!.label).toBe("Senate Democrats re-elect Schumer as");
  });

  it("accepts a label of exactly 36 characters", () => {
    const label = "a".repeat(LABEL_MAX);
    expect(parseGroups({ groups: [{ label, ids: [0] }] }, 1)).toHaveLength(1);
  });

  it("removes already-used ids from later groups and drops a group left with none", () => {
    const out = parseGroups({ groups: [{ label: "A", ids: [0, 1] }, { label: "B", ids: [1, 2] }, { label: "C", ids: [2] }] }, 3);
    expect(out).toEqual([{ label: "A", ids: [0, 1] }, { label: "B", ids: [2] }]);
  });

  it("still drops the whole group when it also holds an out-of-range id", () => {
    const out = parseGroups({ groups: [{ label: "A", ids: [0] }, { label: "B", ids: [0, 1, 99] }] }, 3);
    expect(out).toEqual([{ label: "A", ids: [0] }]);
  });

  it("only ever returns ids that exist in the input (property)", () => {
    fc.assert(
      fc.property(fc.anything(), fc.integer({ min: 0, max: 10 }), (raw, count) => {
        let groups;
        try { groups = parseGroups(raw, count); } catch { return; }
        const seen = new Set<number>();
        for (const g of groups) {
          expect(Array.from(g.label).length).toBeLessThanOrEqual(LABEL_MAX);
          for (const id of g.ids) {
            expect(Number.isInteger(id) && id >= 0 && id < count).toBe(true);
            expect(seen.has(id)).toBe(false);
            seen.add(id);
          }
        }
      }),
    );
  });
});

describe("shortenLabel", () => {
  it("leaves labels of 36 characters or fewer unchanged", () => {
    expect(shortenLabel("Short label")).toBe("Short label");
    expect(shortenLabel("a".repeat(LABEL_MAX))).toBe("a".repeat(LABEL_MAX));
  });

  it("cuts at the last word that fits and drops trailing punctuation", () => {
    expect(shortenLabel("Israel and Hamas agree to a ceasefire, hostages freed")).toBe("Israel and Hamas agree to a");
    expect(shortenLabel("Fed cuts rates by a quarter point, markets rally")).toBe("Fed cuts rates by a quarter point");
  });

  it("hard-cuts when there is no word boundary", () => {
    expect(shortenLabel("a".repeat(50))).toBe("a".repeat(LABEL_MAX));
    expect(shortenLabel("é".repeat(50))).toBe("é".repeat(LABEL_MAX));
  });

  it("never exceeds the limit and never ends with a space or punctuation (property)", () => {
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom("a", "b", "é", " ", ",", ".", "😀") , maxLength: 120 }), (raw) => {
        const out = shortenLabel(raw);
        expect(Array.from(out).length).toBeLessThanOrEqual(LABEL_MAX);
        if (Array.from(raw.trim()).length > LABEL_MAX) expect(out).not.toMatch(/[\s\p{P}]$/u);
      }),
    );
  });
});

describe("selectEdition", () => {
  const ev = (label: string, outlets: Outlet[], size = outlets.length, age = 0): Event => ({
    label, outlets,
    articles: Array.from({ length: size }, (_, i) => ({ ...art(outlets[i % outlets.length]!, age), link: `${label}${i}` })),
  });

  it("puts events covered by 3 outlets first, then fills with events covered by 2", () => {
    const events = [
      ev("two-a", ["nyt", "fox"]), ev("three-a", OUTLET_LIST), ev("two-b", ["hill", "fox"]),
      ev("three-b", OUTLET_LIST), ev("one-a", ["nyt"]),
    ];
    const { events: picked, blindSpots } = selectEdition(events);
    expect(picked.map((e) => e.label).slice(0, 2).sort()).toEqual(["three-a", "three-b"]);
    expect(picked.map((e) => e.label).slice(2).sort()).toEqual(["two-a", "two-b"]);
    expect(blindSpots.map((e) => e.label)).toEqual(["one-a"]);
  });

  it("caps the edition at 5 events and does not fill with two-outlet events when 5 have all three", () => {
    const events = [
      ...Array.from({ length: 7 }, (_, i) => ev(`three-${i}`, OUTLET_LIST)),
      ev("two", ["nyt", "fox"]),
    ];
    const { events: picked } = selectEdition(events);
    expect(picked).toHaveLength(MAX_EVENTS);
    expect(picked.every((e) => e.outlets.length === 3)).toBe(true);
  });

  it("completes up to 5 with two-outlet events", () => {
    const events = [
      ev("three", OUTLET_LIST),
      ...Array.from({ length: 6 }, (_, i) => ev(`two-${i}`, ["nyt", "hill"])),
    ];
    const { events: picked } = selectEdition(events);
    expect(picked).toHaveLength(MAX_EVENTS);
    expect(picked[0]?.label).toBe("three");
  });

  it("caps blind spots at 5 and never mixes them with the edition", () => {
    const events = Array.from({ length: 8 }, (_, i) => ev(`one-${i}`, ["fox"]));
    const { events: picked, blindSpots } = selectEdition(events);
    expect(picked).toEqual([]);
    expect(blindSpots).toHaveLength(MAX_BLIND_SPOTS);
  });

  it("ranks by number of articles, then by most recent", () => {
    const { events: picked } = selectEdition([
      ev("small-new", OUTLET_LIST, 3, 1), ev("big-old", OUTLET_LIST, 6, 500), ev("small-old", OUTLET_LIST, 3, 300),
    ]);
    expect(picked.map((e) => e.label)).toEqual(["big-old", "small-new", "small-old"]);
  });

  it("respects all selection rules for any input (property)", () => {
    const arbEvent = fc
      .tuple(fc.subarray(OUTLET_LIST, { minLength: 1 }), fc.integer({ min: 0, max: 99 }))
      .map(([outlets, n]) => ev(`e${n}-${outlets.join("")}-${Math.random()}`, outlets));
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 30 }), (events) => {
        const { events: picked, blindSpots } = selectEdition(events);
        expect(picked.length).toBeLessThanOrEqual(MAX_EVENTS);
        expect(blindSpots.length).toBeLessThanOrEqual(MAX_BLIND_SPOTS);
        expect(picked.every((e) => e.outlets.length >= 2)).toBe(true);
        expect(blindSpots.every((e) => e.outlets.length === 1)).toBe(true);
        const sizes = picked.map((e) => e.outlets.length);
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
        const threes = events.filter((e) => e.outlets.length === 3).length;
        expect(picked.filter((e) => e.outlets.length === 3).length).toBe(Math.min(threes, MAX_EVENTS));
      }),
    );
  });
});

describe("buildPrompt", () => {
  it("sends ids, titles and summaries, and no outlet names", () => {
    const { system, user } = buildPrompt([art("nyt", 0), art("fox", 1)]);
    expect(JSON.parse(user)).toEqual([{ id: 0, title: "t0", summary: "s0" }, { id: 1, title: "t1", summary: "s1" }]);
    expect(user).not.toMatch(/nyt|fox|hill/);
    expect(system).toMatch(/Neutral and factual/);
    expect(system).toContain(`hard limit is ${LABEL_MAX} characters`);
    expect(system).not.toMatch(/\b(nyt|new york times|the hill|fox)\b/i);
  });
});

describe("buildEdition on recorded fixtures with a mocked LLM", () => {
  const fixture = (n: string) => readFileSync(new URL(`./fixtures/${n}.xml`, import.meta.url), "utf8");
  const files: Record<string, string> = {
    "https://rss.nytimes.com/services/xml/rss/nyt/US.xml": "nyt-us",
    "https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml": "nyt-politics",
    "https://rss.nytimes.com/services/xml/rss/nyt/World.xml": "nyt-world",
    "https://thehill.com/feed/": "hill",
    "https://moxie.foxnews.com/google-publisher/politics.xml": "fox-politics",
    "https://moxie.foxnews.com/google-publisher/us.xml": "fox-us",
    "https://moxie.foxnews.com/google-publisher/world.xml": "fox-world",
  };
  const load = async () => (await fetchAllFeeds(NOW, async (u) => new Response(fixture(files[u]!)))).articles;

  /** Ids of the articles whose title contains the text, in the flat list order. */
  const idsOf = (all: Article[], ...needles: string[]) =>
    all.flatMap((a, i) => (needles.some((n) => a.title.includes(n)) ? [i] : []));

  it("builds the edition, with a single LLM call", async () => {
    const byOutlet = await load();
    const all = flattenArticles(byOutlet);
    const schumer = idsOf(all, "Schumer", "Battle lines form among Senate Democrats");
    // The fixtures hold no second real two-outlet event (the Fox Kim Jong Un article is older than 24 h).
    // This pair is arbitrary: the mock decides the grouping, the test checks the selection mechanics.
    const israel = idsOf(all, "Eisenkot", "Netanyahu a 'step away'");
    const crypto = idsOf(all, "Crypto Billionaire");
    expect(new Set(schumer.map((i) => all[i]!.outlet))).toEqual(new Set(OUTLET_LIST));

    let calls = 0;
    const llm: Grouper = async () => {
      calls++;
      return {
        groups: [
          { label: "Senate Democrats pick a leader", ids: schumer },
          { label: "Israel politics and Iran", ids: israel },
          { label: "Trump crypto earnings", ids: crypto },
          { label: "Invented event", ids: [9999] },
        ],
      };
    };
    const edition = await buildEdition(byOutlet, llm);

    expect(calls).toBe(1);
    expect(edition.events.map((e) => e.label)).toEqual(["Senate Democrats pick a leader", "Israel politics and Iran"]);
    expect(edition.events[0]?.outlets).toEqual(["nyt", "hill", "fox"]);
    expect(edition.events[1]?.outlets).toEqual(["nyt", "fox"]);
    expect(edition.blindSpots.map((e) => e.label)).toEqual(["Trump crypto earnings"]);
    expect(edition.blindSpots[0]?.outlets).toEqual(["nyt"]);
  });

  it("never returns an article that was not in the input", async () => {
    const byOutlet = await load();
    const all = flattenArticles(byOutlet);
    const links = new Set(all.map((a) => a.link));
    const edition = await buildEdition(byOutlet, async () => ({
      groups: [{ label: "All of it", ids: all.map((_, i) => i) }, { label: "Ghost", ids: [all.length] }],
    }));
    const shown = [...edition.events, ...edition.blindSpots].flatMap((e) => e.articles);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((a) => links.has(a.link))).toBe(true);
  });

  it("rejects an output with the wrong top-level shape", async () => {
    await expect(buildEdition(await load(), async () => ({ events: [] }))).rejects.toThrow(/schema/);
  });

  it("does not call the LLM when there are no articles", async () => {
    const llm: Grouper = async () => { throw new Error("should not be called"); };
    await expect(buildEdition({ nyt: [], hill: [], fox: [] }, llm)).resolves.toEqual({ events: [], blindSpots: [] });
  });
});

describe("secondsUntilNextUtcMidnight", () => {
  it("counts down to the next 00:00 UTC at midday", () => {
    expect(secondsUntilNextUtcMidnight(new Date("2026-12-01T12:00:00Z"))).toBe(12 * 3600);
  });

  it("returns a full day at exactly midnight", () => {
    expect(secondsUntilNextUtcMidnight(new Date("2026-12-01T00:00:00Z"))).toBe(86_400);
  });

  it("returns the 60 second minimum just before midnight", () => {
    expect(secondsUntilNextUtcMidnight(new Date("2026-12-01T23:59:59Z"))).toBe(60);
    expect(secondsUntilNextUtcMidnight(new Date("2026-12-01T23:59:59.999Z"))).toBe(60);
    expect(secondsUntilNextUtcMidnight(new Date("2026-12-01T23:59:00Z"))).toBe(60);
  });

  it("rounds a partial second up and crosses month and year ends", () => {
    expect(secondsUntilNextUtcMidnight(new Date("2026-12-01T23:00:00.500Z"))).toBe(3600);
    expect(secondsUntilNextUtcMidnight(new Date("2026-12-31T23:00:00Z"))).toBe(3600);
    expect(secondsUntilNextUtcMidnight(new Date("2028-02-28T18:00:00Z"))).toBe(6 * 3600);
  });

  it("always lands within [60, 86400] and on or after the next midnight (property)", () => {
    fc.assert(
      fc.property(fc.date({ min: new Date("2020-01-01"), max: new Date("2040-01-01"), noInvalidDate: true }), (now) => {
        const s = secondsUntilNextUtcMidnight(now);
        expect(s).toBeGreaterThanOrEqual(60);
        expect(s).toBeLessThanOrEqual(86_400);
        const expiry = new Date(now.getTime() + s * 1000);
        const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
        expect(expiry.getTime()).toBeGreaterThanOrEqual(nextMidnight);
        expect(expiry.getTime()).toBeLessThan(nextMidnight + 60_000 + 1000);
      }),
    );
  });
});

describe("toEvents", () => {
  it("lists outlets in a fixed order and sorts articles by outlet then newest", () => {
    const list = [art("fox", 5), art("nyt", 9), art("nyt", 2)];
    const [e] = toEvents([{ label: "x", ids: [0, 1, 2] }], list);
    expect(e?.outlets).toEqual(["nyt", "fox"]);
    expect(e?.articles.map((a) => a.link)).toEqual(["https://x/nyt/2", "https://x/nyt/9", "https://x/fox/5"]);
  });
});
