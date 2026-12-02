import "./style.css";
import { articleToOpen, initialState, inputChoices, reduce, scoreOf, type Action, type State } from "./app";
import { parseEdition } from "./edition";
import { KEY_LABELS, mapKey, type FunctionKey } from "./keys";
import { playHandshake } from "./modem";
import { loadProgress, saveProgress, todayUtc } from "./progress";
import { revealedCount, takeChars, totalChars } from "./reveal";
import { BASE_H, draw, fit, scaleFor, statusLine, type Row } from "./screen";
import { screenFor } from "./screens";

const canvas = document.querySelector<HTMLCanvasElement>("#screen")!;
const keybar = document.querySelector<HTMLElement>("#keybar")!;
const inputbar = document.querySelector<HTMLElement>("#inputbar")!;

let state: State = initialState(loadProgress(todayUtc()));
let lines: string[] = [];
let startedAt = 0;
let skipped = false;
let raf = 0;
let blinkOff = false;
let dial: AbortController | null = null; // the connection attempt in progress

/** Two states with the same key show the same page, so typing does not replay the print-out. */
const pageKey = (s: State): string => `${s.phase}|${s.failed}|${JSON.stringify(s.view)}`;

function shownLines(): string[] {
  const total = totalChars(lines);
  return takeChars(lines, skipped ? total : revealedCount(performance.now() - startedAt, total));
}

function render(): void {
  const screen = screenFor(state);
  const indicator = state.phase === "dialing" ? (blinkOff ? " ".repeat(12) : "● CONNECTING") : undefined;
  const connected = state.phase === "online";
  const rows: Row[] = [{ text: statusLine(connected, connected ? screen.page : "", scoreOf(state), indicator) }];
  const shown = shownLines();
  for (let r = 0; r < 24; r++) rows.push({ text: fit(shown[r] ?? "") });
  const dpr = window.devicePixelRatio || 1;
  const reserved = [keybar, inputbar].reduce((h, bar) => h + (bar.offsetHeight ? bar.offsetHeight + 8 : 0), 8);
  const availH = Math.max(BASE_H / dpr, window.innerHeight - reserved);
  draw(canvas, rows, scaleFor(window.innerWidth * dpr, availH * dpr), dpr);
}

function tick(): void {
  render();
  if (!skipped && revealedCount(performance.now() - startedAt, totalChars(lines)) < totalChars(lines)) {
    raf = requestAnimationFrame(tick);
  }
}

/** Show the current page, printing it at 120 characters per second. */
function show(): void {
  cancelAnimationFrame(raf);
  lines = screenFor(state).lines;
  skipped = false;
  startedAt = performance.now();
  raf = requestAnimationFrame(tick);
  renderInputBar();
}

function revealing(): boolean {
  return !skipped && revealedCount(performance.now() - startedAt, totalChars(lines)) < totalChars(lines);
}

function dispatch(action: Action): void {
  const before = state;
  state = reduce(state, action);
  if (state.progress !== before.progress) saveProgress(state.progress);
  if (pageKey(state) !== pageKey(before)) {
    show();
  } else {
    lines = screenFor(state).lines;
    skipped = true;
    render();
  }
}

async function connect(): Promise<void> {
  dispatch({ type: "key", key: "CONNEXION" });
  if (state.phase !== "dialing") return;
  const attempt = new AbortController();
  dial = attempt;
  // The sound and the download run together; the welcome page waits for both.
  const [, edition] = await Promise.allSettled([playHandshake(), fetchEdition(attempt.signal)]);
  // Drop the answer if the reader hung up, even if they dialled again since.
  if (dial !== attempt || state.phase !== "dialing") return;
  dial = null;
  if (edition.status === "fulfilled") {
    dispatch({ type: "online", edition: edition.value, progress: loadProgress(todayUtc()) });
  } else {
    dispatch({ type: "failed" });
  }
}

async function fetchEdition(signal: AbortSignal) {
  const res = await fetch("/api/edition", { signal });
  if (!res.ok) throw new Error(`edition: HTTP ${res.status}`);
  return parseEdition(await res.json());
}

/** Any key skips an ongoing reveal; otherwise it acts as a function key or a typed character. */
function press(key: FunctionKey | null, ch?: string): void {
  if (state.phase === "dialing") {
    if (key === "CONNEXION") {
      dial?.abort();
      dial = null;
      dispatch({ type: "key", key });
    }
    return;
  }
  if (revealing()) {
    skipped = true;
    render();
    return;
  }
  if (key === "CONNEXION" && state.phase === "offline") {
    void connect();
    return;
  }
  if (key) {
    dispatch({ type: "key", key });
    return;
  }
  if (!ch) return;
  const url = articleToOpen(state, ch);
  if (url) window.open(url, "_blank", "noopener,noreferrer");
  else dispatch({ type: "char", ch });
}

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const key = mapKey(e.key);
  const ch = e.key.length === 1 ? e.key : undefined;
  if (key || revealing() || state.phase === "dialing" || (ch && inputChoices(state).some((c) => c.ch === ch.toUpperCase()))) {
    e.preventDefault();
  }
  press(key, ch);
});
canvas.addEventListener("pointerdown", () => press(null));
window.addEventListener("resize", render);

function addButton(bar: HTMLElement, label: string, onClick: () => void): void {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", onClick);
  bar.append(b);
}

for (const key of Object.keys(KEY_LABELS) as FunctionKey[]) addButton(keybar, KEY_LABELS[key], () => press(key));

function renderInputBar(): void {
  inputbar.replaceChildren();
  for (const c of inputChoices(state)) addButton(inputbar, c.label, () => press(null, c.ch));
}

// The "connecting" indicator is the only blinking element.
setInterval(() => {
  if (state.phase !== "dialing") return;
  blinkOff = !blinkOff;
  render();
}, 500);

void document.fonts.load("10px Minitel").finally(show);
