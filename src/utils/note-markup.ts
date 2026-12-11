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

// Sticky, tried only at a `<`. The name and the attribute run are
// separated by a character neither can contain, and the run cannot
// cross another `<`, so a long unterminated tag stays linear (see
// `detectOuterLayers`). A `<` that opens no tag ("a < b", "<3") is
// text, as the HTML parser reads it.
const TAG_AT = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(?:[\s/][^<>]*)?>/y;

function scanTags(text: string): MarkupTag[] {
  const tags: MarkupTag[] = [];
  let from = 0;
  for (;;) {
    const start = text.indexOf('<', from);
    if (start === -1) {
      return tags;
    }
    TAG_AT.lastIndex = start;
    const m = TAG_AT.exec(text);
    if (!m) {
      from = start + 1;
      continue;
    }
    const name = m[2].toLowerCase();
    const kind = m[1] ? 'close' : VOID_TAGS.has(name) ? 'void' : 'open';
    tags.push({start, end: start + m[0].length, name, kind});
    from = start + m[0].length;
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
 * leaves selected. `bold</b> c` is not.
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
    } else if (tag.kind === 'close' && open.pop() !== tag.name) {
      return false;
    }
  }
  return open.length === 0 && tagChars < end - start;
}
