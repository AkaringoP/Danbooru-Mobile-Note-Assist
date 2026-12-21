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

export interface MarkupTag extends TextRange {
  /** Lowercased. Empty for a tag the text ends in. */
  name: string;
  /** Where the name ends in the text: attributes start here. */
  nameEnd: number;
  kind: 'open' | 'close' | 'void';
}

export interface TagAttribute {
  /** Lowercased. */
  name: string;
  /** The whole `name="value"`, as written. */
  start: number;
  end: number;
  /** With character references decoded, as the HTML parser reads it. */
  value: string;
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
// no part in the pairing, hence 'void'. So does a comment, anywhere.
export function scanTags(text: string): MarkupTag[] {
  const tags: MarkupTag[] = [];
  let from = 0;
  for (;;) {
    const start = text.indexOf('<', from);
    if (start === -1) {
      return tags;
    }
    if (text.startsWith('<!--', start)) {
      // A comment shows nothing and holds no tags: a commented-out box
      // settings element is not one. `<!-->` and `<!--->` are whole
      // comments; one never closed runs to the end.
      let end: number;
      if (text.startsWith('>', start + 4)) {
        end = start + 5;
      } else if (text.startsWith('->', start + 4)) {
        end = start + 6;
      } else {
        const close = text.indexOf('-->', start + 4);
        end = close === -1 ? text.length : close + 3;
      }
      tags.push({start, end, name: '', nameEnd: start + 4, kind: 'void'});
      from = end;
      continue;
    }
    TAG_NAME_AT.lastIndex = start;
    const m = TAG_NAME_AT.exec(text);
    if (!m) {
      from = start + 1;
      continue;
    }
    const end = tagEnd(text, start + m[0].length);
    if (end === -1) {
      tags.push({
        start,
        end: text.length,
        name: '',
        nameEnd: start + m[0].length,
        kind: 'void',
      });
      return tags;
    }
    const name = m[2].toLowerCase();
    const kind = m[1] ? 'close' : VOID_TAGS.has(name) ? 'void' : 'open';
    tags.push({start, end, name, nameEnd: start + m[0].length, kind});
    from = end;
  }
}

const CHAR_REF =
  /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(quot|amp|apos|lt|gt|nbsp));/g;
const NAMED_REFS: Record<string, string> = {
  quot: '"',
  amp: '&',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: '\u00a0',
};

/** Decodes the character references an attribute value commonly holds. */
export function decodeCharRefs(value: string): string {
  return value.replace(CHAR_REF, (whole, dec, hex, name) => {
    if (name) {
      return NAMED_REFS[name];
    }
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
      ? String.fromCodePoint(code)
      : whole;
  });
}

/**
 * The attributes of an open tag from `scanTags`, read the way the
 * HTML tokenizer reads them (`tagEnd` above follows the same rules):
 * a name runs to a space, `/`, `>` or `=`; a value is quoted only by
 * a quote right after `=`; a name seen before keeps its first value.
 */
export function readTagAttributes(
  text: string,
  tag: MarkupTag,
): TagAttribute[] {
  const attrs: TagAttribute[] = [];
  const seen = new Set<string>();
  const last = tag.end - 1;
  let i = tag.nameEnd;
  const skipSpaces = () => {
    while (i < last && isSpace(text[i])) i++;
  };
  while (i < last) {
    if (isSpace(text[i]) || text[i] === '/') {
      i++;
      continue;
    }
    const start = i;
    i++;
    while (i < last && !isSpace(text[i]) && text[i] !== '/' && text[i] !== '=')
      i++;
    const name = text.slice(start, i).toLowerCase();
    let end = i;
    let value = '';
    skipSpaces();
    if (i < last && text[i] === '=') {
      i++;
      skipSpaces();
      const quote = text[i];
      if (quote === '"' || quote === "'") {
        const close = text.indexOf(quote, i + 1);
        const valueEnd = close === -1 || close > last ? last : close;
        value = text.slice(i + 1, valueEnd);
        i = valueEnd + 1;
      } else {
        const valueStart = i;
        while (i < last && !isSpace(text[i])) i++;
        value = text.slice(valueStart, i);
      }
      end = Math.min(i, last);
    } else {
      i = end;
    }
    if (!seen.has(name)) {
      seen.add(name);
      attrs.push({name, start, end, value: decodeCharRefs(value)});
    }
  }
  return attrs;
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
 * Where the text a body shows begins: the first character outside a
 * tag that is not white space. Null when the body shows no text.
 */
export function firstTextOffset(text: string): number | null {
  for (const range of renderedTextRanges(text)) {
    for (let i = range.start; i < range.end; i++) {
      if (!/\s/.test(text[i])) {
        return i;
      }
    }
  }
  return null;
}

/**
 * The text a body shows with its tags taken out and character
 * references decoded — what is left to draw while the sanitized HTML
 * is not known. Line breaks stay.
 */
export function plainNoteText(text: string): string {
  return renderedTextRanges(text)
    .map(r => decodeCharRefs(text.slice(r.start, r.end)))
    .join('');
}

/**
 * A note's text as one plain line: markup dropped, whitespace folded;
 * `empty` when nothing is left. Linear, like everything here: it runs
 * on other users' notes.
 */
export function noteSnippet(text: string, empty = '(empty)'): string {
  const plain = renderedTextRanges(text)
    .map(r => text.slice(r.start, r.end))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain || empty;
}

/** Whether anything but white space is left outside the tags. */
export function hasTextOutsideTags(text: string): boolean {
  return renderedTextRanges(text).some(
    r => text.slice(r.start, r.end).trim() !== '',
  );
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

/**
 * The selection a style button acts on (v6.0.1): `[start, end)` itself
 * when it is stylable, else the same selection with what hangs off its
 * ends taken away — a tag cut in half, a closing tag whose opening one
 * is before the selection (`know!?</b>`), an opening tag whose closing
 * one is after it (`<b>This`), and the white space between such tags.
 * Only what shows no text is taken: a tag that doesn't pair up in
 * between two pieces of text (`a</b> c`) still blocks. Null when
 * nothing stylable is left. One pass over the tags.
 */
export function stylableRange(
  text: string,
  start: number,
  end: number,
): {start: number; end: number} | null {
  if (start >= end) {
    return null;
  }
  if (isStylableSelection(text, start, end)) {
    return {start, end};
  }
  const tags = scanTags(text);
  for (const tag of tags) {
    if (tag.start < start && start < tag.end) {
      start = tag.end;
    }
    if (tag.start < end && end < tag.end) {
      end = tag.start;
    }
  }
  const inside = tags.filter(t => t.start >= start && t.end <= end);
  const shown = visibleTextSpan(text, inside, start, end);
  if (!shown) {
    return null;
  }
  for (const tag of unpairedTags(inside)) {
    if (tag.end <= shown.first) {
      start = Math.max(start, tag.end);
    } else if (tag.start >= shown.last) {
      end = Math.min(end, tag.start);
    } else {
      return null;
    }
  }
  return isStylableSelection(text, start, end) ? {start, end} : null;
}

/**
 * Closing tags with no opening one among `tags`, and opening ones
 * still open at the end (bar those HTML closes by itself).
 */
function unpairedTags(tags: MarkupTag[]): Set<MarkupTag> {
  const unpaired = new Set<MarkupTag>();
  const open: MarkupTag[] = [];
  for (const tag of tags) {
    if (tag.kind === 'open') {
      open.push(tag);
    } else if (tag.kind === 'close') {
      while (
        open.length > 0 &&
        open[open.length - 1].name !== tag.name &&
        OPTIONAL_END_TAGS.has(open[open.length - 1].name)
      ) {
        open.pop();
      }
      if (open.length > 0 && open[open.length - 1].name === tag.name) {
        open.pop();
      } else {
        unpaired.add(tag);
      }
    }
  }
  for (const tag of open) {
    if (!OPTIONAL_END_TAGS.has(tag.name)) {
      unpaired.add(tag);
    }
  }
  return unpaired;
}

/**
 * Where the visible text of `[start, end)` begins and ends: what lies
 * between `tags` (the tags inside it), white space aside. Null for none.
 */
function visibleTextSpan(
  text: string,
  tags: MarkupTag[],
  start: number,
  end: number,
): {first: number; last: number} | null {
  let first = -1;
  let last = -1;
  let at = start;
  const seeText = (from: number, to: number): void => {
    for (let i = from; i < to; i++) {
      if (!/\s/.test(text[i])) {
        if (first < 0) {
          first = i;
        }
        last = i + 1;
      }
    }
  };
  for (const tag of tags) {
    seeText(at, tag.start);
    at = tag.end;
  }
  seeText(at, end);
  return first < 0 ? null : {first, last};
}

/**
 * `value` as a quoted attribute value: `&` written as `&amp;`, and in
 * single quotes when it holds a `"` and no `'`, else in double quotes
 * with `"` written as `&quot;`. Read back with `readTagAttributes`, it
 * is `value` again.
 */
export function quoteAttr(value: string): string {
  const escaped = value.replace(/&/g, '&amp;');
  if (escaped.includes('"') && !escaped.includes("'")) {
    return `'${escaped}'`;
  }
  return `"${escaped.replace(/"/g, '&quot;')}"`;
}

/**
 * The open tag each close tag of `tags` (from `scanTags`) ends, as
 * indexes into `tags`: open → close. A close tag ends the nearest open
 * one of its name and leaves those opened after it unpaired; one with
 * no open tag of its name before it pairs with nothing. One pass.
 */
export function matchTagPairs(tags: readonly MarkupTag[]): Map<number, number> {
  const pairs = new Map<number, number>();
  const open: number[] = [];
  // Per name, how many of `open` carry it: a close tag of a name with
  // none open is skipped without a search, so the pass stays linear.
  const openCount = new Map<string, number>();
  tags.forEach((tag, i) => {
    if (tag.kind === 'open') {
      open.push(i);
      openCount.set(tag.name, (openCount.get(tag.name) ?? 0) + 1);
    } else if (tag.kind === 'close' && (openCount.get(tag.name) ?? 0) > 0) {
      for (;;) {
        const o = open.pop()!;
        const name = tags[o].name;
        openCount.set(name, openCount.get(name)! - 1);
        if (name === tag.name) {
          pairs.set(o, i);
          break;
        }
      }
    }
  });
  return pairs;
}
