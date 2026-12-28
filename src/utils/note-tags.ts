/**
 * Closing the tags a note leaves open (Layer 1 — utils; Task 7.67).
 *
 * Danbooru refuses a new or edited body with a tag that is not closed
 * or closed in the wrong order (`NoteSanitizer.tag_errors`, Danbooru
 * `edad6ab2`): `<b>text`, `<b><i>text</b></i>`, and since `f357e90f`
 * a block element in a `<p>` that breaks the tags around it. The
 * preview does not check, so such a note looks fine until it is sent.
 */

import {MarkupTag, scanTags} from './note-markup';

/** Elements that may be left open: the parser ends them by itself. */
const MAY_STAY_OPEN = new Set(['p', 'li', 'rb', 'rt', 'rp', 'rtc']);

/** More than this and Danbooru refuses the body whatever is closed. */
const MAX_TAGS = 250;

const RUBY_PARTS = new Set(['rb', 'rt', 'rp', 'rtc']);

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

/** Start tags that end an open `<p>`. */
const ENDS_P = new Set([
  ...['blockquote', 'center', 'div', 'hr', 'li', 'ol', 'p', 'pre', 'ul'],
  ...HEADINGS,
]);

/** Closing one of these with anything left open in it is out of order. */
const FORMATTING = new Set(
  'a b big code em font i s small strong u'.split(' '),
);

interface OpenTags {
  /** Still open where the text ends, outermost first. */
  open: string[];
  /** Some tag ends out of order, before that point. */
  misplaced: boolean;
}

/**
 * Follows the tags the way the HTML parser does, as far as telling a
 * well-formed body needs. Stricter than the server in rare cases
 * (`<p><b>a<hr>b</b></p>`): what is reported is only closed anew.
 */
function readOpenTags(tags: readonly MarkupTag[]): OpenTags {
  const open: string[] = [];
  let misplaced = false;
  const popTo = (at: number): void => {
    if (open.slice(at + 1).some(name => !MAY_STAY_OPEN.has(name))) {
      misplaced = true;
    }
    open.length = at;
  };
  for (const {name, kind} of tags) {
    if (kind === 'close') {
      const at = open.lastIndexOf(name);
      if (at !== -1) {
        misplaced ||= FORMATTING.has(name) && at < open.length - 1;
        popTo(at);
      }
      continue;
    }
    if (name === 'li') {
      const at = open.lastIndexOf('li');
      if (at > Math.max(open.lastIndexOf('ul'), open.lastIndexOf('ol'))) {
        popTo(at);
      }
    }
    if (ENDS_P.has(name)) {
      const at = open.lastIndexOf('p');
      if (at !== -1) {
        popTo(at);
      }
    }
    if (RUBY_PARTS.has(name) && open.includes('ruby')) {
      const keepsRtc = name === 'rt' || name === 'rp';
      for (;;) {
        const top = open[open.length - 1];
        if (!MAY_STAY_OPEN.has(top) || (keepsRtc && top === 'rtc')) {
          break;
        }
        open.pop();
      }
    }
    if (
      (HEADINGS.has(name) && HEADINGS.has(open[open.length - 1])) ||
      (name === 'a' && open.includes('a'))
    ) {
      // The parser ends the open one here, and its own tag is stray.
      misplaced = true;
    }
    if (kind === 'open') {
      open.push(name);
    }
  }
  return {open, misplaced};
}

/**
 * `text` with every tag closed in order, or `text` itself when it
 * already is. Tags only left open are closed at the end, where the
 * parser closes them; anything else is written out from what the
 * browser's parser makes of it. A result that would not render the
 * same (headings nested through other tags) is not used.
 */
export function closeNoteTags(text: string): string {
  const tags = scanTags(text);
  if (tags.filter(t => t.kind === 'open').length > MAX_TAGS) {
    return text;
  }
  const {open, misplaced} = readOpenTags(tags);
  if (!misplaced && open.every(name => MAY_STAY_OPEN.has(name))) {
    return text;
  }
  const last = tags[tags.length - 1];
  // A tag or a comment the text ends in would swallow what is added.
  const endsInTag = last.name === '' && last.end === text.length;
  const parsed = parseAndWrite(text);
  const closed =
    misplaced || endsInTag
      ? parsed
      : text +
        open
          .reverse()
          .map(name => `</${name}>`)
          .join('');
  return parseAndWrite(closed) === parsed ? closed : text;
}

/**
 * `html` as the parser reads it, written out again. The document is
 * never shown, runs no script and loads nothing.
 */
function parseAndWrite(html: string): string {
  const body = document.implementation.createHTMLDocument('').body;
  body.innerHTML = html;
  return body.innerHTML;
}
