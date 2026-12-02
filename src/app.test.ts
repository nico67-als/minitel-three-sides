import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { articleToOpen, initialState, inputChoices, reduce, scoreOf, type Action, type State } from "./app";
import { eventKey, versionsFor, type Event, type Outlet } from "./edition";
import { EDITION } from "./fixtures";
import type { FunctionKey } from "./keys";
import { emptyProgress, getOrder } from "./progress";
import { readPages } from "./screens";

const rnd = () => 0; // deterministic shuffle
const key = (k: FunctionKey): Action => ({ type: "key", key: k });
const chars = (s: string): Action[] => [...s].map((ch) => ({ type: "char", ch }));
const run = (s: State, ...actions: Action[]): State => actions.reduce((st, a) => reduce(st, a, rnd), s);

const offline = initialState(emptyProgress("2026-11-01"));
const online = run(offline, key("CONNEXION"), { type: "online", edition: EDITION, progress: emptyProgress("2026-11-01") });
const atIndex = run(online, key("ENVOI"));

/** Read event 1 up to the guess page. */
function atGuess(): State {
  let s = run(atIndex, ...chars("1"), key("ENVOI"));
  for (let i = 0; i < 50 && s.view.kind === "read"; i++) s = run(s, key("SUITE"));
  return s;
}

const keys: FunctionKey[] = ["ENVOI", "SUITE", "RETOUR", "SOMMAIRE", "GUIDE", "CONNEXION", "CORRECTION", "ANNULATION"];

describe("connection", () => {
  it("ignores everything but CONNEXION while offline", () => {
    for (const k of keys.filter((k) => k !== "CONNEXION")) expect(reduce(offline, key(k))).toEqual(offline);
    expect(reduce(offline, { type: "char", ch: "1" })).toEqual(offline);
  });

  it("dials, goes online with the edition, and hangs up", () => {
    const dialing = reduce(offline, key("CONNEXION"));
    expect(dialing.phase).toBe("dialing");
    expect(reduce(dialing, key("ENVOI"))).toEqual(dialing);
    expect(online.phase).toBe("online");
    expect(online.view.kind).toBe("welcome");
    expect(reduce(online, key("CONNEXION")).phase).toBe("offline");
  });

  it("hangs up while dialing, ignores a late answer, and can dial again", () => {
    const dialing = reduce(offline, key("CONNEXION"));
    const hungUp = reduce(dialing, key("CONNEXION"));
    expect(hungUp.phase).toBe("offline");
    expect(hungUp.view.kind).toBe("welcome");
    const late = reduce(hungUp, { type: "online", edition: EDITION, progress: emptyProgress("2026-11-01") });
    expect(late).toEqual(hungUp);
    expect(reduce(hungUp, { type: "failed" })).toEqual(hungUp);
    expect(reduce(hungUp, key("CONNEXION")).phase).toBe("dialing");
  });

  it("goes back offline with an error when the download fails", () => {
    const s = run(offline, key("CONNEXION"), { type: "failed" });
    expect(s.phase).toBe("offline");
    expect(s.failed).toBe(true);
    expect(reduce(s, key("CONNEXION")).failed).toBe(false);
  });
});

describe("index", () => {
  it("ENVOI on the welcome page opens the index, SOMMAIRE and GUIDE work", () => {
    expect(atIndex.view.kind).toBe("index");
    expect(reduce(online, key("GUIDE")).view.kind).toBe("help");
    expect(run(online, key("GUIDE"), key("ENVOI")).view.kind).toBe("index");
    expect(run(atGuess(), key("SOMMAIRE")).view.kind).toBe("index");
  });

  it("types a number, edits it, and opens the event", () => {
    expect(run(atIndex, ...chars("1")).input).toBe("1");
    expect(run(atIndex, ...chars("12"), key("CORRECTION")).input).toBe("1");
    expect(run(atIndex, ...chars("12"), key("ANNULATION")).input).toBe("");
    expect(run(atIndex, ...chars("2"), key("ENVOI")).view).toEqual({ kind: "read", event: 1, page: 0 });
  });

  it("ignores a number with no event and letters on the index", () => {
    expect(run(atIndex, ...chars("9"), key("ENVOI")).view.kind).toBe("index");
    expect(run(atIndex, ...chars("9"), key("ENVOI")).input).toBe("");
    expect(run(atIndex, ...chars("N")).input).toBe("");
  });

  it("0 opens the blind spots", () => {
    expect(run(atIndex, ...chars("0"), key("ENVOI")).view).toEqual({ kind: "blind", page: 0 });
    expect(run(atIndex, ...chars("0"), key("ENVOI"), key("SUITE")).view.kind).toBe("index");
  });
});

describe("reading and guessing", () => {
  it("fixes the order of A, B, C when the event is opened and keeps it", () => {
    const s = run(atIndex, ...chars("1"), key("ENVOI"));
    const order = getOrder(s.progress, eventKey(EDITION.events[0]!))!;
    expect([...order].sort()).toEqual(["fox", "hill", "nyt"]);
    const again = run(s, key("SOMMAIRE"), ...chars("1"), key("ENVOI"));
    expect(getOrder(again.progress, eventKey(EDITION.events[0]!))).toEqual(order);
  });

  it("pages through A, B, C then reaches the guess page; RETOUR goes back", () => {
    const g = atGuess();
    expect(g.view.kind).toBe("guess");
    const back = reduce(g, key("RETOUR"));
    const order = getOrder(g.progress, eventKey(EDITION.events[0]!))!;
    const count = readPages(EDITION.events[0]!, order).length;
    expect(back.view).toEqual({ kind: "read", event: 0, page: count - 1 });
  });

  it("masks every page: no outlet name appears in the read pages", () => {
    const order = getOrder(atGuess().progress, eventKey(EDITION.events[0]!))!;
    const text = readPages(EDITION.events[0]!, order).map((p) => p.lines.join("\n")).join("\n");
    expect(text).not.toMatch(/\b(nyt|hill|fox)\b/i);
  });

  it("collects each outlet once, and only sends when complete", () => {
    const g = atGuess();
    const s1 = run(g, ...chars("nn"));
    expect(s1.guess).toEqual(["nyt"]);
    expect(run(g, ...chars("xyz1")).guess).toEqual([]);
    expect(run(g, ...chars("nh"), key("ENVOI")).view.kind).toBe("guess");
    expect(run(g, ...chars("nhf"), key("CORRECTION")).guess).toEqual(["nyt", "hill"]);
    expect(run(g, ...chars("nhf"), key("ANNULATION")).guess).toEqual([]);
    expect(run(g, ...chars("nhff")).guess).toEqual(["nyt", "hill", "fox"]);
  });

  it("scores the reveal and keeps the result", () => {
    const g = atGuess();
    const order = getOrder(g.progress, eventKey(EDITION.events[0]!))!;
    const done = run(g, ...order.map((o): Action => ({ type: "char", ch: { nyt: "N", hill: "H", fox: "F" }[o] })), key("ENVOI"));
    expect(done.view).toEqual({ kind: "reveal", event: 0 });
    expect(scoreOf(done)).toBe(3);
    // Opening it again goes straight to the answers.
    expect(run(done, key("SOMMAIRE"), ...chars("1"), key("ENVOI")).view.kind).toBe("reveal");
  });

  it("counts only right guesses", () => {
    const g = atGuess();
    const order = getOrder(g.progress, eventKey(EDITION.events[0]!))!;
    const wrong: Outlet[] = [order[1]!, order[0]!, order[2]!];
    const done = run(g, ...wrong.map((o): Action => ({ type: "char", ch: { nyt: "N", hill: "H", fox: "F" }[o] })), key("ENVOI"));
    expect(scoreOf(done)).toBe(1);
  });

  it("opens the original article of A, B or C on the reveal page, and nowhere else", () => {
    const g = atGuess();
    const order = getOrder(g.progress, eventKey(EDITION.events[0]!))!;
    expect(articleToOpen(g, "A")).toBeNull();
    const done = run(g, ...order.map((o): Action => ({ type: "char", ch: { nyt: "N", hill: "H", fox: "F" }[o] })), key("ENVOI"));
    const versions = versionsFor(EDITION.events[0]!, order);
    expect(articleToOpen(done, "b")).toBe(versions[1]!.article.link);
    expect(articleToOpen(done, "D")).toBeNull();
  });

  it("offers touch keys that match the view", () => {
    expect(inputChoices(atIndex).map((c) => c.ch)).toEqual(["1", "2", "0"]);
    expect(inputChoices(atGuess()).map((c) => c.ch)).toEqual(["N", "H", "F"]);
    expect(inputChoices(offline)).toEqual([]);
  });
});

describe("event identity", () => {
  const guessAll = (s: State, index: number): State => {
    let st = run(s, ...chars(String(index + 1)), key("ENVOI"));
    while (st.view.kind === "read") st = run(st, key("SUITE"));
    const order = getOrder(st.progress, eventKey(st.edition.events[index]!))!;
    return run(st, ...order.map((o): Action => ({ type: "char", ch: { nyt: "N", hill: "H", fox: "F" }[o] })), key("ENVOI"), key("SUITE"));
  };

  it("keeps an answered event answered, with the same score, when only its label changes", () => {
    const done = guessAll(atIndex, 0);
    expect(scoreOf(done)).toBe(3);
    const relabelled = { ...EDITION, events: EDITION.events.map((e, i) => (i === 0 ? { ...e, label: "Fed leaves rates alone" } : e)) };
    const again = run(done, key("CONNEXION"), key("CONNEXION"), { type: "online", edition: relabelled, progress: done.progress });
    expect(scoreOf(again)).toBe(3);
    const opened = run(again, key("ENVOI"), ...chars("1"), key("ENVOI"));
    expect(opened.view.kind).toBe("reveal");
  });

  it("keeps separate results for two events with the same label", () => {
    const [first, second] = EDITION.events as [Event, Event];
    const twin = { ...second, label: first.label };
    const edition = { ...EDITION, events: [first, twin] };
    const start = run(offline, key("CONNEXION"), { type: "online", edition, progress: emptyProgress("2026-11-01") }, key("ENVOI"));
    const afterFirst = guessAll(start, 0);
    expect(eventKey(first)).not.toBe(eventKey(twin));
    expect(run(afterFirst, ...chars("2"), key("ENVOI")).view.kind).toBe("read");
    expect(scoreOf(afterFirst)).toBe(3);
  });
});

describe("any key sequence", () => {
  it("never breaks the state", () => {
    const action = fc.oneof(
      fc.constantFrom(...keys).map(key),
      fc.constantFrom(..."0123456789NHFABCx").map((ch): Action => ({ type: "char", ch })),
    );
    fc.assert(
      fc.property(fc.array(action, { maxLength: 80 }), (seq) => {
        const s = seq.reduce((st, a) => reduce(st, a, Math.random), online);
        expect(s.guess.length).toBeLessThanOrEqual(3);
        expect(new Set(s.guess).size).toBe(s.guess.length);
        if (s.view.kind === "read") expect(s.view.page).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});
