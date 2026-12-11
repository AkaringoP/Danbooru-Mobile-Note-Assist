/**
 * Note markup helpers (Layer 1 — utils).
 *
 * A note body is HTML. These helpers tell the rendered text apart
 * from the tags around it, so the style buttons only act on a
 * selection that wrapping in `<tag>…</tag>` leaves well formed.
 */

export interface TextRange {
  start: number;
  end: number;
}

interface MarkupTag extends TextRange {
  name: string;
  kind: 'open' | 'close' | 'void';
}

const VOID_TAGS = new Set(['br', 'hr', 'img', 'wbr']);

// Elements HTML lets end without a close tag (those a note may hold).
const OPTIONAL_END_TAGS = new Set(['p', 'li', 'rb', 'rt', 'rp', 'rtc']);

// Sticky, tried only at a `<`. A `<` that opens no tag ("a < b",
// "<3") is text, as the HTML parser reads it.
const TAG_NAME_AT = /<(\/?)([a-zA-Z][^\s/>]*)/y;

const isSpace = (ch: string): boolean =>
  ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f';

/**
 * The index just past the `>` that ends a tag whose name ends at
 * `from`, or -1 when the text ends first. Reads attributes the way
 * the HTML tokenizer does: a value in quotes (a quote right after
 * `=`) may hold `>`, as in `href="/posts?tags=score:>10"`; any other
 * quote is an ordinary character.
 */
function tagEnd(text: string, from: number): number {
  let state: 'name' | 'beforeValue' | 'unquoted' | '"' | "'" = 'name';
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (state === '"' || state === "'") {
      if (ch === state) {
        state = 'name';
      }
    } else if (ch === '>') {
      return i + 1;
    } else if (state === 'name') {
      if (ch === '=') {
        state = 'beforeValue';
      }
    } else if (state === 'unquoted') {
      if (isSpace(ch)) {
        state = 'name';
      }
    } else if (ch === '"' || ch === "'") {
      state = ch;
    } else if (!isSpace(ch)) {
      state = 'unquoted';
    }
  }
  return -1;
}

// One pass, like the HTML tokenizer: once a tag has opened, nothing
// is retried from inside it, so the scan is linear whatever the text.
// A tag the text ends in swallows the rest and shows nothing; it has
// no part in the pairing, hence 'void'.
function scanTags(text: string): MarkupTag[] {
  const tags: MarkupTag[] = [];
  let from = 0;
  for (;;) {
    const start = text.indexOf('<', from);
    if (start === -1) {
      return tags;
    }
    TAG_NAME_AT.lastIndex = start;
    const m = TAG_NAME_AT.exec(text);
    if (!m) {
      from = start + 1;
      continue;
    }
    const end = tagEnd(text, start + m[0].length);
    if (end === -1) {
      tags.push({start, end: text.length, name: '', kind: 'void'});
      return tags;
    }
    const name = m[2].toLowerCase();
    const kind = m[1] ? 'close' : VOID_TAGS.has(name) ? 'void' : 'open';
    tags.push({start, end, name, kind});
    from = end;
  }
}

/** The runs of text between tags, in order, empty runs left out. */
export function renderedTextRanges(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  let from = 0;
  for (const tag of scanTags(text)) {
    if (tag.start > from) {
      ranges.push({start: from, end: tag.start});
    }
    from = tag.end;
  }
  if (text.length > from) {
    ranges.push({start: from, end: text.length});
  }
  return ranges;
}

/**
 * Whether `[start, end)` can be wrapped in a tag and stay well
 * formed: neither end sits inside a tag, every tag pair in between is
 * whole, and there is some text to style. `a <b>bold</b> c` selected
 * whole is fine; so is the `base<rt>reading</rt>` the ruby button
 * leaves selected. `bold</b> c` is not. An element HTML closes by
 * itself (`<li>one<li>two`, `<p>` left open) counts as whole.
 */
export function isStylableSelection(
  text: string,
  start: number,
  end: number,
): boolean {
  if (start >= end) {
    return false;
  }
  const open: string[] = [];
  let tagChars = 0;
  for (const tag of scanTags(text)) {
    if (tag.end <= start || tag.start >= end) {
      continue;
    }
    if (tag.start < start || tag.end > end) {
      return false;
    }
    tagChars += tag.end - tag.start;
    if (tag.kind === 'open') {
      open.push(tag.name);
    } else if (tag.kind === 'close') {
      while (
        open.length > 0 &&
        open[open.length - 1] !== tag.name &&
        OPTIONAL_END_TAGS.has(open[open.length - 1])
      ) {
        open.pop();
      }
      if (open.pop() !== tag.name) {
        return false;
      }
    }
  }
  return (
    open.every(name => OPTIONAL_END_TAGS.has(name)) && tagChars < end - start
  );
}
