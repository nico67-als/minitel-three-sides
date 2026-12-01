/** 1200 bit/s at 10 bits per character. */
export const CHARS_PER_SECOND = 120;

/** Number of characters printed after `elapsedMs`, capped at `total`. */
export function revealedCount(elapsedMs: number, total: number, cps = CHARS_PER_SECOND): number {
  if (elapsedMs <= 0) return 0;
  return Math.min(total, Math.floor((elapsedMs * cps) / 1000));
}

/** Cut a list of lines after `count` characters (line breaks are free). */
export function takeChars(lines: string[], count: number): string[] {
  const out: string[] = [];
  let left = count;
  for (const line of lines) {
    if (left <= 0) break;
    out.push(line.slice(0, left));
    left -= line.length;
  }
  return out;
}

export const totalChars = (lines: string[]): number => lines.reduce((n, l) => n + l.length, 0);
