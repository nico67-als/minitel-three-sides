import "./style.css";
import { initialState, reduce, type State } from "./app";
import { KEY_LABELS, mapKey, type FunctionKey } from "./keys";
import { paginate, wrap } from "./paginate";
import { revealedCount, takeChars, totalChars } from "./reveal";
import { BASE_H, draw, fit, scaleFor, statusLine, type Row } from "./screen";

// Placeholder content until the news pages are wired in (no network code in this spec).
const SAMPLE =
  "This is a sample page. The screen is 40 columns wide and 24 rows tall below " +
  "the status line. Text is wrapped on word boundaries and split into pages. " +
  "Use SUITE and RETOUR to move between pages. ".repeat(12);
const pages = paginate(SAMPLE);

const HELP = wrap(
  "ENVOI (Enter) confirms. SUITE (Right) and RETOUR (Left) turn pages. " +
    "SOMMAIRE (Esc) goes back to the index. GUIDE (F1 or ?) shows this help. " +
    "CONNEXION/FIN (F9) connects or hangs up. " +
    "Press any key while text is printing to show it at once.",
);
const WELCOME = ["", "", "   MINITEL: THREE SIDES", "", "   Press CONNEXION/FIN (F9) to connect."];
const CONNECTED_WELCOME = [
  "",
  "   Welcome. Keys:",
  "",
  "   ENVOI (Enter)      start, confirm",
  "   SUITE (Right)      next page",
  "   RETOUR (Left)      previous page",
  "   SOMMAIRE (Esc)     index",
  "   GUIDE (F1 or ?)    help",
  "   CONNEXION/FIN (F9) hang up",
];
const INDEX = ["", "   SOMMAIRE", "", "   1  Sample story", "", "   ENVOI to read."];

const canvas = document.querySelector<HTMLCanvasElement>("#screen")!;
const keybar = document.querySelector<HTMLElement>("#keybar")!;

let state: State = initialState(pages.length);
let lines: string[] = [];
let startedAt = 0;
let skipped = false;
let raf = 0;

function contentFor(s: State): string[] {
  if (!s.connected) return WELCOME;
  switch (s.view) {
    case "welcome":
      return CONNECTED_WELCOME;
    case "index":
      return INDEX;
    case "help":
      return HELP;
    case "page":
      return pages[s.page] ?? [];
  }
}

function render(shown: string[]): void {
  const pageLabel = state.connected && state.view === "page" ? `P ${state.page + 1}/${pages.length}` : "";
  const rows: Row[] = [{ text: statusLine(state.connected, pageLabel, 0) }];
  for (let r = 0; r < 24; r++) rows.push({ text: fit(shown[r] ?? "") });
  const dpr = window.devicePixelRatio || 1;
  const reserved = keybar.offsetHeight ? keybar.offsetHeight + 16 : 0;
  const availH = Math.max(BASE_H / dpr, window.innerHeight - reserved);
  const scale = scaleFor(window.innerWidth * dpr, availH * dpr);
  draw(canvas, rows, scale, dpr);
}

function tick(now: number): void {
  const total = totalChars(lines);
  const count = skipped ? total : revealedCount(now - startedAt, total);
  render(takeChars(lines, count));
  if (count < total) raf = requestAnimationFrame(tick);
}

function show(): void {
  cancelAnimationFrame(raf);
  lines = contentFor(state);
  skipped = false;
  startedAt = performance.now();
  raf = requestAnimationFrame(tick);
}

function revealing(): boolean {
  return !skipped && revealedCount(performance.now() - startedAt, totalChars(lines)) < totalChars(lines);
}

/** Any key skips an ongoing reveal; otherwise it acts as a function key. */
function press(key: FunctionKey | null): void {
  if (revealing()) {
    skipped = true;
    return;
  }
  if (!key) return;
  state = reduce(state, key);
  show();
}

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const key = mapKey(e.key);
  if (key || revealing()) e.preventDefault();
  press(key);
});
canvas.addEventListener("pointerdown", () => press(null));
window.addEventListener("resize", () => render(takeChars(lines, skipped ? totalChars(lines) : revealedCount(performance.now() - startedAt, totalChars(lines)))));

for (const key of Object.keys(KEY_LABELS) as FunctionKey[]) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = KEY_LABELS[key];
  b.addEventListener("click", () => press(key));
  keybar.append(b);
}

void document.fonts.load("10px Minitel").finally(show);
