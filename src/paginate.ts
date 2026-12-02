export const COLS = 40;
export const CONTENT_ROWS = 24;

export type Page = string[];

/** Split a word into chunks of at most `width` characters. */
function splitWord(word: string, width: number): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < word.length; i += width) chunks.push(word.slice(i, i + width));
  return chunks;
}

/** Wrap text on word boundaries into lines of at most `width` characters. */
export function wrap(text: string, width = COLS): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    for (const part of splitWord(word, width)) {
      if (current === "") current = part;
      else if (current.length + 1 + part.length <= width) current += " " + part;
      else {
        lines.push(current);
        current = part;
      }
    }
  }
  if (current !== "") lines.push(current);
  return lines;
}

/** Wrap text and split it into pages of at most `height` lines. Empty text gives one empty page. */
export function paginate(text: string, width = COLS, height = CONTENT_ROWS): Page[] {
  const lines = wrap(text, width);
  if (lines.length === 0) return [[]];
  const pages: Page[] = [];
  for (let i = 0; i < lines.length; i += height) pages.push(lines.slice(i, i + height));
  return pages;
}

/** Split already-wrapped lines into pages of at most `height` lines. Empty input gives one empty page. */
export function paginateLines(lines: string[], height = CONTENT_ROWS): Page[] {
  if (lines.length === 0) return [[]];
  const pages: Page[] = [];
  for (let i = 0; i < lines.length; i += height) pages.push(lines.slice(i, i + height));
  return pages;
}
