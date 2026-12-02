import { COLS } from "./paginate";

export const ROWS = 25;
export const CELL_W = 8;
export const CELL_H = 10;
export const BASE_W = COLS * CELL_W; // 320
export const BASE_H = ROWS * CELL_H; // 250

export interface Row {
  text: string;
  inverse?: boolean;
}

const FG = "#d8d8d8";
const BG = "#000";

/** Largest whole-number scale that fits the space (at least 1). */
export function scaleFor(availW: number, availH: number): number {
  return Math.max(1, Math.floor(Math.min(availW / BASE_W, availH / BASE_H)));
}

/** Pad or cut a string to exactly `width` characters. */
export function fit(text: string, width = COLS): string {
  return text.length >= width ? text.slice(0, width) : text.padEnd(width);
}

/**
 * Build the status line (row 0): connection indicator, page number, score.
 * `indicator` replaces the default indicator (used for the blinking "connecting" text).
 */
export function statusLine(connected: boolean, page: string, score: number, indicator?: string): string {
  const left = indicator ?? (connected ? "● ONLINE" : "○ OFFLINE");
  const right = `SCORE ${score}`;
  const middle = page;
  const gap1 = Math.max(1, Math.floor((COLS - left.length - middle.length) / 2) - 1);
  const head = left + " ".repeat(gap1) + middle;
  return fit(head.padEnd(COLS - right.length) + right);
}

/**
 * Draw the 40×25 grid on the canvas. `scale` is a whole number of DEVICE pixels per
 * reference pixel; the CSS size is divided by `dpr` so one canvas pixel is one device pixel.
 */
export function draw(canvas: HTMLCanvasElement, rows: Row[], scale: number, dpr = 1): void {
  canvas.width = BASE_W * scale;
  canvas.height = BASE_H * scale;
  canvas.style.width = `${(BASE_W * scale) / dpr}px`;
  canvas.style.height = `${(BASE_H * scale) / dpr}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Minitel.ttf: 1 em = cell width (8 px); ascent 1 em, descent 0.25 em = 8 + 2 = 10 px cell height.
  ctx.font = `${CELL_W * scale}px Minitel, monospace`;
  ctx.textBaseline = "alphabetic";
  for (let r = 0; r < ROWS; r++) {
    const row = rows[r];
    if (!row) continue;
    const y = r * CELL_H * scale;
    if (row.inverse) {
      ctx.fillStyle = FG;
      ctx.fillRect(0, y, BASE_W * scale, CELL_H * scale);
    }
    ctx.fillStyle = row.inverse ? BG : FG;
    const text = row.text.slice(0, COLS);
    for (let c = 0; c < text.length; c++) {
      const ch = text[c];
      if (ch && ch !== " ") ctx.fillText(ch, c * CELL_W * scale, y + CELL_W * scale);
    }
  }
}
