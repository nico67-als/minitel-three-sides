import { describe, expect, it } from "vitest";
import { initialState, reduce, type Action, type State } from "./app";
import { eventKey } from "./edition";
import { EDITION } from "./fixtures";
import { emptyProgress, getOrder } from "./progress";
import { screenFor } from "./screens";

const NAMES = { nyt: "N", hill: "H", fox: "F" } as const;
const run = (s: State, ...a: Action[]) => a.reduce((st, x) => reduce(st, x, () => 0), s);
const key = (k: "ENVOI" | "SUITE" | "CONNEXION"): Action => ({ type: "key", key: k });

const online = run(
  initialState(emptyProgress("d")),
  key("CONNEXION"),
  { type: "online", edition: EDITION, progress: emptyProgress("d") },
  key("ENVOI"),
);

function finishAll(s: State): State {
  for (let i = 0; i < EDITION.events.length; i++) {
    s = run(s, { type: "char", ch: String(i + 1) }, key("ENVOI"));
    while (s.view.kind === "read") s = run(s, key("SUITE"));
    const order = getOrder(s.progress, eventKey(EDITION.events[i]!))!;
    s = run(s, ...order.map((o): Action => ({ type: "char", ch: NAMES[o] })), key("ENVOI"), key("SUITE"));
  }
  return s;
}

describe("screenFor", () => {
  it("always gives 24 lines of at most 40 columns once online", () => {
    let s = online;
    const seen: State[] = [s];
    s = run(s, { type: "char", ch: "1" }, key("ENVOI"));
    for (let i = 0; i < 8; i++) {
      seen.push(s);
      s = run(s, key("SUITE"));
    }
    seen.push(finishAll(online), run(online, { type: "char", ch: "0" }, key("ENVOI")));
    for (const st of seen) {
      const { lines } = screenFor(st);
      expect(lines).toHaveLength(24);
      expect(lines.every((l) => l.length <= 40)).toBe(true);
    }
  });

  it("lists the events by number", () => {
    const text = screenFor(online).lines.join("\n");
    expect(text).toContain("1. Fed holds rates");
    expect(text).toContain("2. Storm closes airports");
    expect(text).toContain("0. BLIND SPOTS");
    expect(text).not.toContain("SEE YOU TOMORROW");
  });

  it("shows the closing message once every event is read", () => {
    const text = screenFor(finishAll(online)).lines.join("\n");
    expect(text).toContain("YOU'VE READ IT ALL. SEE YOU TOMORROW.");
    expect(text).toContain("TODAY:");
  });

  it("names the outlet on the blind spots page", () => {
    const text = screenFor(run(online, { type: "char", ch: "0" }, key("ENVOI"))).lines.join("\n");
    expect(text).toContain("ONLY HILL:");
  });

  it("shows the true sources and short links on the reveal page", () => {
    let s = run(online, { type: "char", ch: "2" }, key("ENVOI"));
    while (s.view.kind === "read") s = run(s, key("SUITE"));
    s = run(s, { type: "char", ch: "N" }, { type: "char", ch: "F" }, key("ENVOI"));
    const text = screenFor(s).lines.join("\n");
    expect(text).toMatch(/A {2}(NYT|FOX)/);
    expect(text).toContain("example.com/news/");
    expect(text).toMatch(/SCORE \d\/2/);
  });

  it("never shows left or right labels", () => {
    const text = finishAll(online).edition.events.length ? screenFor(finishAll(online)).lines.join(" ") : "";
    expect(text).not.toMatch(/\b(left|right-wing|conservative|liberal)\b/i);
  });
});
