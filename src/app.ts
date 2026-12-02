import { EMPTY_EDITION, eventKey, isValidOrder, LETTERS, outletsOf, shuffle, versionsFor, type Edition, type Outlet } from "./edition";
import type { FunctionKey } from "./keys";
import { getOrder, resultFor, totals, withOrder, withResult, type Progress } from "./progress";
import { blindPages, readPages } from "./screens";

export type View =
  | { kind: "welcome" }
  | { kind: "index" }
  | { kind: "help" }
  | { kind: "blind"; page: number }
  | { kind: "read"; event: number; page: number }
  | { kind: "guess"; event: number }
  | { kind: "reveal"; event: number };

export interface State {
  phase: "offline" | "dialing" | "online";
  failed: boolean; // the last connection attempt failed
  edition: Edition;
  progress: Progress;
  view: View;
  input: string; // digits typed on the index
  guess: Outlet[]; // outlets typed on the guess page
}

export type Action =
  | { type: "key"; key: FunctionKey }
  | { type: "char"; ch: string }
  | { type: "online"; edition: Edition; progress: Progress }
  | { type: "failed" };

export const initialState = (progress: Progress): State => ({
  phase: "offline",
  failed: false,
  edition: EMPTY_EDITION,
  progress,
  view: { kind: "welcome" },
  input: "",
  guess: [],
});

const GUESS_KEYS: Record<string, Outlet> = { N: "nyt", H: "hill", F: "fox" };

const clear = (s: State): State => ({ ...s, input: "", guess: [] });
const go = (s: State, view: View): State => ({ ...clear(s), view });

/** Opens an event: its answers if already guessed, else its first masked page (fixing A, B, C once). */
function openEvent(s: State, index: number, rnd: () => number): State {
  const event = s.edition.events[index];
  if (!event) return clear(s);
  if (resultFor(s.progress, event)) return go(s, { kind: "reveal", event: index });
  let progress = s.progress;
  const stored = getOrder(progress, eventKey(event));
  if (!stored || !isValidOrder(event, stored)) {
    progress = withOrder(progress, eventKey(event), shuffle(outletsOf(event), rnd));
  }
  return go({ ...s, progress }, { kind: "read", event: index, page: 0 });
}

function readPageCount(s: State, index: number): number {
  const event = s.edition.events[index];
  const order = event && getOrder(s.progress, eventKey(event));
  return event && order ? readPages(event, order).length : 0;
}

function turn(s: State, step: 1 | -1): State {
  const v = s.view;
  switch (v.kind) {
    case "welcome":
      return step === 1 ? go(s, { kind: "index" }) : s;
    case "help":
      return step === -1 ? go(s, { kind: "index" }) : s;
    case "blind": {
      const last = blindPages(s.edition.blindSpots).length - 1;
      if (step === 1) return v.page >= last ? go(s, { kind: "index" }) : { ...s, view: { ...v, page: v.page + 1 } };
      return { ...s, view: { ...v, page: Math.max(0, v.page - 1) } };
    }
    case "read": {
      const count = readPageCount(s, v.event);
      if (step === 1) {
        return v.page + 1 >= count ? go(s, { kind: "guess", event: v.event }) : { ...s, view: { ...v, page: v.page + 1 } };
      }
      return { ...s, view: { ...v, page: Math.max(0, v.page - 1) } };
    }
    case "guess":
      return step === -1 ? go(s, { kind: "read", event: v.event, page: Math.max(0, readPageCount(s, v.event) - 1) }) : s;
    case "reveal":
      return step === 1 ? go(s, { kind: "index" }) : s;
    case "index":
      return s;
  }
}

function confirm(s: State, rnd: () => number): State {
  const v = s.view;
  switch (v.kind) {
    case "welcome":
    case "help":
    case "blind":
    case "reveal":
      return go(s, { kind: "index" });
    case "read":
      return turn(s, 1);
    case "index": {
      const n = Number(s.input);
      if (s.input === "0" && s.edition.blindSpots.length > 0) return go(s, { kind: "blind", page: 0 });
      return s.input !== "" && n >= 1 ? openEvent(s, n - 1, rnd) : clear(s);
    }
    case "guess": {
      const event = s.edition.events[v.event];
      const order = event && getOrder(s.progress, eventKey(event));
      if (!event || !order || s.guess.length !== order.length) return s;
      const progress = withResult(s.progress, eventKey(event), s.guess);
      return go({ ...s, progress }, { kind: "reveal", event: v.event });
    }
  }
}

function onKey(s: State, key: FunctionKey, rnd: () => number): State {
  if (key === "CONNEXION") {
    if (s.phase === "offline") return { ...s, phase: "dialing", failed: false };
    return { ...go(s, { kind: "welcome" }), phase: "offline" }; // hang up, while online or while dialing
  }
  if (s.phase !== "online") return s;
  switch (key) {
    case "SOMMAIRE":
      return go(s, { kind: "index" });
    case "GUIDE":
      return go(s, { kind: "help" });
    case "ENVOI":
      return confirm(s, rnd);
    case "SUITE":
      return turn(s, 1);
    case "RETOUR":
      return turn(s, -1);
    case "CORRECTION":
      return { ...s, input: s.input.slice(0, -1), guess: s.guess.slice(0, -1) };
    case "ANNULATION":
      return clear(s);
  }
}

function onChar(s: State, raw: string): State {
  if (s.phase !== "online") return s;
  const ch = raw.toUpperCase();
  if (s.view.kind === "index" && /^[0-9]$/.test(ch) && s.input.length < 2) return { ...s, input: s.input + ch };
  if (s.view.kind === "guess") {
    const event = s.edition.events[s.view.event];
    const order = event && getOrder(s.progress, eventKey(event));
    const outlet = Object.hasOwn(GUESS_KEYS, ch) ? GUESS_KEYS[ch] : undefined;
    if (order && outlet && s.guess.length < order.length && !s.guess.includes(outlet)) {
      return { ...s, guess: [...s.guess, outlet] };
    }
  }
  return s;
}

/** Pure navigation. `rnd` (returns [0, 1)) decides the order of A, B, C when an event is first opened. */
export function reduce(s: State, a: Action, rnd: () => number = Math.random): State {
  switch (a.type) {
    case "key":
      return onKey(s, a.key, rnd);
    case "char":
      return onChar(s, a.ch);
    case "online":
      if (s.phase !== "dialing") return s; // late answer after hanging up
      return { ...go(s, { kind: "welcome" }), phase: "online", failed: false, edition: a.edition, progress: a.progress };
    case "failed":
      if (s.phase !== "dialing") return s;
      return { ...go(s, { kind: "welcome" }), phase: "offline", failed: true };
  }
}

/** The link to open when the reader presses A, B or C on an answers page, else null. */
export function articleToOpen(s: State, ch: string): string | null {
  if (s.phase !== "online" || s.view.kind !== "reveal") return null;
  const event = s.edition.events[s.view.event];
  const r = event && resultFor(s.progress, event);
  const i = LETTERS.indexOf(ch.toUpperCase() as (typeof LETTERS)[number]);
  if (!event || !r || i < 0) return null;
  return versionsFor(event, r.order)[i]?.article.link ?? null;
}

/** Keys offered on the touch input bar for the current view. */
export function inputChoices(s: State): { label: string; ch: string }[] {
  if (s.phase !== "online") return [];
  const v = s.view;
  if (v.kind === "index") {
    const nums = s.edition.events.map((_, i) => ({ label: String(i + 1), ch: String(i + 1) }));
    return s.edition.blindSpots.length > 0 ? [...nums, { label: "0", ch: "0" }] : nums;
  }
  if (v.kind === "guess") {
    return [
      { label: "N ▸ NYT", ch: "N" },
      { label: "H ▸ HILL", ch: "H" },
      { label: "F ▸ FOX", ch: "F" },
    ];
  }
  if (v.kind === "reveal") return LETTERS.map((l) => ({ label: `${l} ▸ open`, ch: l }));
  return [];
}

export const scoreOf = (s: State): number => totals(s.progress, s.edition.events).score;
