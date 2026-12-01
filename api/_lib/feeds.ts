import Parser from "rss-parser";
import { convert } from "html-to-text";
import { FEEDS, FEED_TIMEOUT_MS, WINDOW_MS, type Outlet } from "./config.js";

export type Article = {
  outlet: Outlet;
  title: string;
  summary: string;
  date: string; // ISO 8601, UTC
  link: string;
};

export type FeedError = { outlet: Outlet; url: string; error: string };

export type FeedsResult = {
  articles: Record<Outlet, Article[]>;
  errors: FeedError[];
};

type Fetcher = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<Response>;

/** HTML to plain text: tags removed, entities decoded (also double-encoded ones), whitespace collapsed. */
export function toPlainText(html: string): string {
  const text = convert(html, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
    ],
  });
  return text.replace(/\s+/g, " ").trim();
}

/** Parses one RSS/Atom document into articles. Items without a link or a valid date are dropped. */
export async function parseFeed(xml: string, outlet: Outlet): Promise<Article[]> {
  const feed = await new Parser().parseString(xml);
  const articles: Article[] = [];
  for (const item of feed.items) {
    const link = item.link?.trim();
    const time = item.isoDate ? Date.parse(item.isoDate) : NaN;
    if (!link || Number.isNaN(time)) continue;
    articles.push({
      outlet,
      title: toPlainText(item.title ?? ""),
      summary: toPlainText(item.content ?? ""),
      date: new Date(time).toISOString(),
      link,
    });
  }
  return articles;
}

/** Keeps articles from the last 24 hours, one per link (first occurrence), newest first. */
export function recentUnique(articles: Article[], now: Date): Article[] {
  const cutoff = now.getTime() - WINDOW_MS;
  const seen = new Set<string>();
  const kept: Article[] = [];
  for (const a of articles) {
    if (Date.parse(a.date) < cutoff || seen.has(a.link)) continue;
    seen.add(a.link);
    kept.push(a);
  }
  return kept.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Fetches every configured feed. A failing feed is reported and does not stop the others. */
export async function fetchAllFeeds(
  now: Date = new Date(),
  fetcher: Fetcher = fetch,
): Promise<FeedsResult> {
  const articles: Record<Outlet, Article[]> = { nyt: [], hill: [], fox: [] };
  const errors: FeedError[] = [];

  const jobs = (Object.keys(FEEDS) as Outlet[]).flatMap((outlet) =>
    FEEDS[outlet].map(async (url) => {
      try {
        const res = await fetcher(url, {
          signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
          headers: { "User-Agent": "minitel-three-sides/1.0", Accept: "application/rss+xml, application/xml, text/xml" },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return { outlet, items: await parseFeed(await res.text(), outlet) };
      } catch (e) {
        errors.push({ outlet, url, error: e instanceof Error ? e.message : String(e) });
        return { outlet, items: [] as Article[] };
      }
    }),
  );

  for (const { outlet, items } of await Promise.all(jobs)) articles[outlet].push(...items);
  for (const outlet of Object.keys(articles) as Outlet[]) articles[outlet] = recentUnique(articles[outlet], now);
  return { articles, errors };
}
