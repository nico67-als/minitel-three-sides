import type { Outlet } from "../api/_lib/config";
import type { Article } from "../api/_lib/feeds";
import type { Edition, Event } from "../api/_lib/edition";

export type { Article, Edition, Event, Outlet };

export const OUTLETS: readonly Outlet[] = ["nyt", "hill", "fox"];
export const OUTLET_NAME: Record<Outlet, string> = { nyt: "NYT", hill: "HILL", fox: "FOX" };
export const LETTERS = ["A", "B", "C"] as const;

export const EMPTY_EDITION: Edition = { events: [], blindSpots: [] };

export interface Version {
  letter: string;
  article: Article;
}

/** One article per outlet: the first one listed (the API sorts newest first within an outlet). */
export function articlePerOutlet(event: Event): Article[] {
  const seen = new Set<Outlet>();
  const out: Article[] = [];
  for (const a of event.articles) {
    if (seen.has(a.outlet)) continue;
    seen.add(a.outlet);
    out.push(a);
  }
  return out;
}

/** Stable identity of an event: the sorted links of its articles. It does not change when the label does. */
export function eventKey(event: Event): string {
  return articlePerOutlet(event)
    .map((a) => a.link)
    .sort()
    .join("|");
}

export const outletsOf = (event: Event): Outlet[] => articlePerOutlet(event).map((a) => a.outlet);

/** Fisher-Yates shuffle. `rnd` returns a number in [0, 1). */
export function shuffle<T>(items: readonly T[], rnd: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** True when `order` lists each outlet of the event exactly once. */
export function isValidOrder(event: Event, order: readonly Outlet[]): boolean {
  const outlets = outletsOf(event);
  return order.length === outlets.length && outlets.every((o) => order.includes(o));
}

/** The masked versions in reading order: letter A is the first outlet of `order`. */
export function versionsFor(event: Event, order: readonly Outlet[]): Version[] {
  const articles = articlePerOutlet(event);
  const versions: Version[] = [];
  order.forEach((outlet, i) => {
    const article = articles.find((a) => a.outlet === outlet);
    const letter = LETTERS[i];
    if (article && letter) versions.push({ letter, article });
  });
  return versions;
}

/** Number of guesses that name the true outlet of their version. */
export function scoreGuesses(order: readonly Outlet[], guesses: readonly Outlet[]): number {
  return order.filter((o, i) => guesses[i] === o).length;
}

/** Display form of a link: host without "www." plus the path, cut to `max` characters. */
export function shortLink(url: string, max: number): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "";
  }
  const text = u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "");
  return text.length <= max ? text : text.slice(0, Math.max(0, max - 3)) + "...";
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isOutlet = (v: unknown): v is Outlet => typeof v === "string" && (OUTLETS as readonly string[]).includes(v);
const isWebUrl = (v: string): boolean => {
  try {
    return /^https?:$/.test(new URL(v).protocol);
  } catch {
    return false;
  }
};

function parseArticle(v: unknown): Article | null {
  if (!isRecord(v)) return null;
  const { outlet, title, summary, date, link } = v;
  if (!isOutlet(outlet)) return null;
  if (typeof title !== "string" || typeof summary !== "string" || typeof date !== "string") return null;
  if (typeof link !== "string" || !isWebUrl(link)) return null;
  return { outlet, title, summary, date, link };
}

function parseEvent(v: unknown): Event | null {
  if (!isRecord(v) || typeof v.label !== "string" || v.label.trim() === "" || !Array.isArray(v.articles)) return null;
  const articles = v.articles.map(parseArticle).filter((a): a is Article => a !== null);
  if (articles.length === 0) return null;
  const outlets = OUTLETS.filter((o) => articles.some((a) => a.outlet === o));
  return { label: v.label, outlets, articles };
}

/**
 * Checks the /api/edition response. Throws if the top-level shape is wrong.
 * Drops invalid articles and events (a link must be http or https). Events need two outlets or more.
 */
export function parseEdition(raw: unknown): Edition {
  if (!isRecord(raw) || !Array.isArray(raw.events) || !Array.isArray(raw.blindSpots)) {
    throw new Error("Edition has the wrong shape");
  }
  const events = raw.events.map(parseEvent).filter((e): e is Event => e !== null && e.outlets.length >= 2);
  const blindSpots = raw.blindSpots.map(parseEvent).filter((e): e is Event => e !== null);
  return { events, blindSpots };
}
