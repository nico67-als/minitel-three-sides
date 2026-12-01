import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { FEEDS } from "./config.js";
import { fetchAllFeeds, parseFeed, recentUnique, toPlainText, type Article } from "./feeds.js";

const NOW = new Date("2026-12-01T17:00:00Z");
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.xml`, import.meta.url), "utf8");

const FIXTURE_BY_URL: Record<string, string> = {
  "https://rss.nytimes.com/services/xml/rss/nyt/US.xml": "nyt-us",
  "https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml": "nyt-politics",
  "https://rss.nytimes.com/services/xml/rss/nyt/World.xml": "nyt-world",
  "https://thehill.com/feed/": "hill",
  "https://moxie.foxnews.com/google-publisher/politics.xml": "fox-politics",
  "https://moxie.foxnews.com/google-publisher/us.xml": "fox-us",
  "https://moxie.foxnews.com/google-publisher/world.xml": "fox-world",
};

const fromFixtures = async (url: string) => new Response(fixture(FIXTURE_BY_URL[url]!));

describe("config", () => {
  it("lists exactly the 7 expected feeds, all https", () => {
    const urls = Object.values(FEEDS).flat();
    expect(urls.sort()).toEqual(Object.keys(FIXTURE_BY_URL).sort());
  });
});

describe("toPlainText", () => {
  it("strips tags and decodes entities", () => {
    expect(toPlainText("<p>Tom &amp; <a href='x'>Jerry</a></p>")).toBe("Tom & Jerry");
    expect(toPlainText("Van Hollen&apos;s &quot;bid&quot;")).toBe('Van Hollen\'s "bid"');
  });

  it("never leaves a tag in the output", () => {
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom("a", " ", "b", "x") }), fc.constantFrom("p", "b", "em", "div"), (s, tag) => {
        expect(toPlainText(`<${tag}>${s}</${tag}>`)).not.toMatch(/<\/?(p|b|em|div)>/);
      }),
    );
  });
});

describe.each(Object.entries(FIXTURE_BY_URL).map(([url, name]) => ({ url, name })))("parseFeed $name", ({ name }) => {
  it("returns well-formed plain-text articles", async () => {
    const articles = await parseFeed(fixture(name), "nyt");
    expect(articles.length).toBeGreaterThan(0);
    for (const a of articles) {
      expect(a.link).toMatch(/^https:\/\//);
      expect(a.title).not.toBe("");
      expect(a.date).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
      expect(a.title + a.summary).not.toMatch(/<[a-z/][^>]*>|&(amp|apos|quot|lt|gt|#\d+);/i);
    }
  });
});

describe("parseFeed content", () => {
  it("uses the short description as summary (Fox: not the full article)", async () => {
    const [first] = await parseFeed(fixture("fox-politics"), "fox");
    expect(first).toEqual({
      outlet: "fox",
      title: "Battle lines form among Senate Democrats after rare contested leadership vote",
      summary: "Chuck Schumer fended off Chris Van Hollen's long shot challenge in a secret ballot, but Senate Democrats now want bills rammed onto Trump's desk.",
      date: expect.stringMatching(/^2026-12-01T/),
      link: "https://www.foxnews.com/politics/battle-lines-form-among-senate-democrats-after-rare-contested-leadership-vote",
    });
  });

  it("normalizes dates with a time zone offset to UTC", async () => {
    const [first] = await parseFeed(fixture("fox-us"), "fox");
    expect(first?.date).toBe("2026-12-01T13:22:40.000Z");
  });
});

describe("recentUnique", () => {
  const art = (link: string, date: string): Article => ({ outlet: "nyt", title: "t", summary: "", date, link });

  it("drops articles older than 24 hours and keeps the boundary", () => {
    const out = recentUnique(
      [art("old", "2026-11-30T16:59:59.000Z"), art("edge", "2026-11-30T17:00:00.000Z"), art("new", "2026-12-01T16:00:00.000Z")],
      NOW,
    );
    expect(out.map((a) => a.link)).toEqual(["new", "edge"]);
  });

  it("dedupes by link and sorts newest first (property)", () => {
    const arb = fc.array(
      fc.record({ n: fc.integer({ min: 0, max: 5 }), h: fc.integer({ min: 0, max: 30 }) }),
      { maxLength: 30 },
    );
    fc.assert(
      fc.property(arb, (items) => {
        const input = items.map(({ n, h }) => art(`https://x/${n}`, new Date(NOW.getTime() - h * 3600_000).toISOString()));
        const out = recentUnique(input, NOW);
        const links = out.map((a) => a.link);
        expect(new Set(links).size).toBe(links.length);
        expect(out.every((a) => Date.parse(a.date) >= NOW.getTime() - 24 * 3600_000)).toBe(true);
        for (let i = 1; i < out.length; i++) expect(Date.parse(out[i - 1]!.date)).toBeGreaterThanOrEqual(Date.parse(out[i]!.date));
      }),
    );
  });
});

describe("fetchAllFeeds", () => {
  it("returns recent, deduplicated articles per outlet from the fixtures", async () => {
    const { articles, errors } = await fetchAllFeeds(NOW, fromFixtures);
    expect(errors).toEqual([]);
    for (const outlet of ["nyt", "hill", "fox"] as const) {
      const list = articles[outlet];
      expect(list.length).toBeGreaterThan(0);
      expect(list.every((a) => a.outlet === outlet)).toBe(true);
      expect(new Set(list.map((a) => a.link)).size).toBe(list.length);
      expect(list.every((a) => Date.parse(a.date) >= NOW.getTime() - 24 * 3600_000)).toBe(true);
    }
  });

  it("reports a failing feed and keeps the others", async () => {
    const failing = "https://thehill.com/feed/";
    const { articles, errors } = await fetchAllFeeds(NOW, async (url) => {
      if (url === failing) throw new Error("boom");
      return fromFixtures(url);
    });
    expect(errors).toEqual([{ outlet: "hill", url: failing, error: "boom" }]);
    expect(articles.hill).toEqual([]);
    expect(articles.nyt.length).toBeGreaterThan(0);
    expect(articles.fox.length).toBeGreaterThan(0);
  });

  it("reports HTTP errors and unparsable bodies", async () => {
    const { errors } = await fetchAllFeeds(NOW, async (url) => {
      if (url.includes("US.xml") && url.includes("nytimes")) return new Response("nope", { status: 503 });
      if (url.includes("foxnews") && url.endsWith("us.xml")) return new Response("not xml at all");
      return fromFixtures(url);
    });
    expect(errors).toHaveLength(2);
    expect(errors.find((e) => e.outlet === "nyt")?.error).toBe("HTTP 503");
    expect(errors.find((e) => e.outlet === "fox")?.error).toEqual(expect.any(String));
  });

  it("aborts a feed that takes longer than the timeout", async () => {
    const hang = (_: string, init: { signal: AbortSignal }) =>
      new Promise<Response>((_res, rej) => init.signal.addEventListener("abort", () => rej(init.signal.reason)));
    const t0 = Date.now();
    const { errors } = await fetchAllFeeds(NOW, (url, init) => (url === "https://thehill.com/feed/" ? hang(url, init) : fromFixtures(url)));
    expect(Date.now() - t0).toBeGreaterThanOrEqual(4900);
    expect(Date.now() - t0).toBeLessThan(6500);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.outlet).toBe("hill");
  }, 10_000);
});
