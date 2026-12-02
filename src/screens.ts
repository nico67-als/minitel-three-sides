import type { State } from "./app";
import { eventKey, LETTERS, OUTLET_NAME, shortLink, versionsFor, type Event, type Outlet } from "./edition";
import { COLS, paginateLines, wrap } from "./paginate";
import { getOrder, resultFor, totals, type Progress } from "./progress";

/** Lines 0-22 hold the page, line 23 holds the key hints. */
export const PAGE_LINES = 23;
/** Body lines under a two-line header (title + blank), keeping one blank line above the key hints. */
const BODY_LINES = 20;

export interface Screen {
  lines: string[]; // 24 lines
  page: string; // label for the status line
}

export interface ReadPage {
  lines: string[];
  label: string;
}

const HELP = wrap(
  "ENVOI (Enter) confirms. SUITE (Right) and RETOUR (Left) turn pages. " +
    "SOMMAIRE (Esc) goes back to the index. GUIDE (F1 or ?) shows this help. " +
    "CORRECTION (Backspace) deletes the last character. ANNULATION (Delete) cancels the input. " +
    "CONNEXION/FIN (F9) connects or hangs up. " +
    "Press any key while text is printing to show it at once.",
);

const OFFLINE = ["", "", "   MINITEL: THREE SIDES", "", "   Press CONNEXION/FIN (F9) to connect."];
const DIALING = ["", "", "   Dialling 3615 ...", "", "   Please wait for the modem.", "", "   CONNEXION/FIN (F9) hangs up."];
const FAILED = [
  "",
  "",
  "   MINITEL: THREE SIDES",
  "",
  "   SERVICE UNAVAILABLE.",
  "   Press CONNEXION/FIN (F9) to retry.",
];

export const PREV = "RETOUR ◂ prev";

/** Key hints on the last line: `left` at the left edge, `right` at the right edge. */
export function footer(left: string, right: string): string {
  return left + " ".repeat(Math.max(1, COLS - left.length - right.length)) + right;
}

/** Pad the page to 23 lines and add the footer line. */
export function withFooter(lines: string[], foot: string): string[] {
  const out = lines.slice(0, PAGE_LINES);
  while (out.length < PAGE_LINES) out.push("");
  out.push(foot);
  return out;
}

/** Pages with a repeated header: `title` on line 0, `body` below, `count` appended when there are several pages. */
function framed(title: string, body: string[]): { lines: string[]; n: number; total: number }[] {
  const chunks = paginateLines(body, BODY_LINES);
  return chunks.map((chunk, i) => ({
    lines: [chunks.length > 1 ? `${title}  ${i + 1}/${chunks.length}` : title, "", ...chunk],
    n: i + 1,
    total: chunks.length,
  }));
}

/** All masked pages of an event: A's pages, then B's, then C's. */
export function readPages(event: Event, order: readonly Outlet[]): ReadPage[] {
  return versionsFor(event, order).flatMap(({ letter, article }) => {
    const body = [...wrap(article.title)];
    const summary = wrap(article.summary);
    if (summary.length > 0) body.push("", ...summary);
    return framed(`VERSION ${letter}`, body).map((p) => ({ lines: p.lines, label: `${letter} ${p.n}/${p.total}` }));
  });
}

/** The pages of the BLIND SPOTS list. */
export function blindPages(blindSpots: Event[]): string[][] {
  const body: string[] = [];
  for (const e of blindSpots) {
    const a = e.articles[0];
    if (!a) continue;
    body.push(`ONLY ${OUTLET_NAME[a.outlet]}:`, ...wrap(a.title), shortLink(a.link, COLS), "");
  }
  if (body.length === 0) body.push("No blind spots today.");
  return framed("BLIND SPOTS", body).map((p) => p.lines);
}

function indexLines(s: State): string[] {
  const { events, blindSpots } = s.edition;
  const out = ["SOMMAIRE", ""];
  if (events.length === 0) out.push("NO STORIES TODAY.", "");
  events.forEach((e, i) => {
    const r = resultFor(s.progress, e);
    out.push(`${i + 1}. ${e.label}`, r ? `   ${r.score}/${r.order.length} right` : "   not read yet", "");
  });
  if (blindSpots.length > 0) out.push("0. BLIND SPOTS", "");
  const { score, max } = totals(s.progress, events);
  const allRead = events.length > 0 && events.every((e) => resultFor(s.progress, e));
  if (allRead) out.push("YOU'VE READ IT ALL. SEE YOU TOMORROW.", `TODAY: ${score}/${max} RIGHT`, "");
  out.push(`NUMBER, THEN ENVOI: ${s.input}_`);
  return out;
}

function guessLines(order: readonly Outlet[], guess: readonly Outlet[]): string[] {
  const out = ["WHO WROTE WHAT?", ""];
  order.forEach((_, i) => {
    const g = guess[i];
    out.push(`${LETTERS[i]}  ${g ? OUTLET_NAME[g] : i === guess.length ? "_" : ""}`);
  });
  out.push("", "Type N for NYT, H for HILL, F for FOX.", "Each outlet once. ENVOI sends.");
  return out;
}

function revealLines(event: Event, p: Progress): string[] {
  const r = resultFor(p, event);
  if (!r) return ["No answers yet."];
  const out = ["THE ANSWERS", event.label, ""];
  versionsFor(event, r.order).forEach(({ letter, article }, i) => {
    const guess = r.guesses[i];
    const right = guess === article.outlet;
    out.push(
      `${letter}  ${OUTLET_NAME[article.outlet].padEnd(5)} you: ${(guess ? OUTLET_NAME[guess] : "-").padEnd(5)} ${right ? "RIGHT" : "WRONG"}`,
      `   ${shortLink(article.link, COLS - 3)}`,
      "",
    );
  });
  out.push(`SCORE ${r.score}/${r.order.length}`, "", "Press A, B or C to open an article.");
  return out;
}

/** What the screen shows for a state. Pure. */
export function screenFor(s: State): Screen {
  if (s.phase === "dialing") return { lines: DIALING, page: "" };
  if (s.phase === "offline") return { lines: s.failed ? FAILED : OFFLINE, page: "" };

  const v = s.view;
  switch (v.kind) {
    case "welcome":
      return {
        page: "",
        lines: withFooter(
          [
            "",
            "   WELCOME TO MINITEL: THREE SIDES",
            "",
            `   Today: ${s.edition.events.length} stories.`,
            "   Each one told by three newspapers,",
            "   with the names hidden.",
            "   Guess who wrote what.",
          ],
          footer("GUIDE ▸ help", "ENVOI ▸ start"),
        ),
      };
    case "help":
      return { page: "", lines: withFooter(["GUIDE", "", ...HELP], footer("", "ENVOI ▸ back")) };
    case "index":
      return { page: "", lines: withFooter(indexLines(s), "") };
    case "blind": {
      const pages = blindPages(s.edition.blindSpots);
      const page = Math.min(v.page, pages.length - 1);
      return {
        page: `BLIND ${page + 1}/${pages.length}`,
        lines: withFooter(
          pages[page] ?? [],
          footer(page > 0 ? PREV : "", page + 1 < pages.length ? "SUITE ▸ next" : "SUITE ▸ index"),
        ),
      };
    }
    case "read": {
      const event = s.edition.events[v.event];
      const order = event && getOrder(s.progress, eventKey(event));
      if (!event || !order) return { page: "", lines: withFooter(["Story unavailable."], "") };
      const pages = readPages(event, order);
      const page = Math.min(v.page, pages.length - 1);
      return {
        page: `${v.event + 1}${pages[page]?.label ?? ""}`,
        lines: withFooter(
          pages[page]?.lines ?? [],
          footer(page > 0 ? PREV : "", page + 1 < pages.length ? "SUITE ▸ next" : "SUITE ▸ guess"),
        ),
      };
    }
    case "guess": {
      const event = s.edition.events[v.event];
      const order = event && getOrder(s.progress, eventKey(event));
      if (!event || !order) return { page: "", lines: withFooter(["Story unavailable."], "") };
      return {
        page: `${v.event + 1} GUESS`,
        lines: withFooter(guessLines(order, s.guess), footer(PREV, "ENVOI ▸ send")),
      };
    }
    case "reveal": {
      const event = s.edition.events[v.event];
      if (!event) return { page: "", lines: withFooter(["Story unavailable."], "") };
      return {
        page: `${v.event + 1} ANSWERS`,
        lines: withFooter(revealLines(event, s.progress), footer("", "SUITE ▸ index")),
      };
    }
  }
}
