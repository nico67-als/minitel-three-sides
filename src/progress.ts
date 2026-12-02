import { eventKey, isValidOrder, OUTLETS, scoreGuesses, type Event, type Outlet } from "./edition";

/** The day's progress. Orders and results are keyed by eventKey (the article links, so a new label does not matter). */
export interface Progress {
  day: string; // UTC date, "YYYY-MM-DD"
  orders: Record<string, Outlet[]>; // outlet behind A, B, C
  results: Record<string, Outlet[]>; // the reader's guesses for A, B, C
}

export const STORAGE_KEY = "minitel-three-sides:progress:v2";

export const emptyProgress = (day: string): Progress => ({ day, orders: {}, results: {} });

export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

const own = <T>(rec: Record<string, T>, key: string): T | undefined => (Object.hasOwn(rec, key) ? rec[key] : undefined);

export const getOrder = (p: Progress, key: string): Outlet[] | undefined => own(p.orders, key);
export const withOrder = (p: Progress, key: string, order: Outlet[]): Progress => ({
  ...p,
  orders: { ...p.orders, [key]: order },
});
export const withResult = (p: Progress, key: string, guesses: Outlet[]): Progress => ({
  ...p,
  results: { ...p.results, [key]: guesses },
});

export interface EventResult {
  order: Outlet[];
  guesses: Outlet[];
  score: number;
}

/** The finished result of an event, or null if it is not finished (or stored data does not fit the event). */
export function resultFor(p: Progress, event: Event): EventResult | null {
  const order = own(p.orders, eventKey(event));
  const guesses = own(p.results, eventKey(event));
  if (!order || !guesses || !isValidOrder(event, order) || guesses.length !== order.length) return null;
  return { order, guesses, score: scoreGuesses(order, guesses) };
}

/** Points and maximum over the finished events of the edition. */
export function totals(p: Progress, events: Event[]): { score: number; max: number } {
  let score = 0;
  let max = 0;
  for (const e of events) {
    const r = resultFor(p, e);
    if (!r) continue;
    score += r.score;
    max += r.order.length;
  }
  return { score, max };
}

const isOutletList = (v: unknown): v is Outlet[] =>
  Array.isArray(v) && v.length <= OUTLETS.length && v.every((o) => (OUTLETS as readonly unknown[]).includes(o));

function parseRecord(v: unknown): Record<string, Outlet[]> {
  const out: Record<string, Outlet[]> = {};
  if (typeof v !== "object" || v === null) return out;
  for (const [k, list] of Object.entries(v)) {
    if (isOutletList(list)) Object.defineProperty(out, k, { value: list, enumerable: true, writable: true, configurable: true });
  }
  return out;
}

/** Reads stored progress. Anything unreadable, or from another day, gives an empty progress. */
export function parseProgress(text: string | null, day: string): Progress {
  if (!text) return emptyProgress(day);
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== "object" || raw === null) return emptyProgress(day);
    const r = raw as Record<string, unknown>;
    if (r.day !== day) return emptyProgress(day);
    return { day, orders: parseRecord(r.orders), results: parseRecord(r.results) };
  } catch {
    return emptyProgress(day);
  }
}

type Store = Pick<Storage, "getItem" | "setItem">;

export function loadProgress(day: string, store?: Store): Progress {
  try {
    return parseProgress((store ?? localStorage).getItem(STORAGE_KEY), day);
  } catch {
    return emptyProgress(day);
  }
}

export function saveProgress(p: Progress, store?: Store): void {
  try {
    (store ?? localStorage).setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Storage full or blocked: the session still works, it just will not persist.
  }
}
