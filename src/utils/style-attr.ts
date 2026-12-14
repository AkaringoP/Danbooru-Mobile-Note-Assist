/**
 * Parser + serializer for inline CSS `style="..."` attribute strings.
 *
 * Used by the style sub-popover's markup integration (Phase 5) to
 * detect, mutate, and serialize the property bag carried by inline
 * `<span style="...">` / `<div style="...">` wrappers. The model is a
 * `Map<string, string>` keyed by lowercased property name so callers
 * can do `set` / `get` / `delete` without re-parsing the source.
 *
 * Constraints from Danbooru `NoteSanitizer` (verified 2026-05-14):
 *  - property names are CSS-standard (lowercase, kebab-case)
 *  - values may contain colons, commas, quotes, parens (e.g.
 *    `font-family: "slab sans"`, `transform: scale(1, 2)`) — the parser
 *    must NOT split on `:` or `;` that sit inside quotes or parens
 *  - serialize output uses `key: value; key: value` (colon+space, no
 *    trailing semicolon) for consistency with the wiki's example markup
 */

/**
 * Parse an inline CSS style string into a Map keyed by lowercased
 * property name. Values are kept as-is so case (hex, `slab sans`) and
 * units (`%`, `px`) survive a parse-then-serialize round-trip.
 *
 * Tolerates trailing semicolons, multiple spaces around `:` / `;`,
 * quoted values with internal `;` or `:`, and parenthesized values
 * with internal `,`. Drops malformed declarations (no `:`, empty name,
 * empty value) silently — caller's UI gets a best-effort property bag
 * instead of a parse error.
 *
 * A property declared more than once keeps every declaration (v6.0):
 * the last is under its name — what `get` / `set` work on — and the
 * earlier ones stay in their places under keys no name matches, so a
 * rewrite puts them back. The browser uses the last one it can parse,
 * which this module can't tell: `background: red; background:
 * linear-gradient(…) 75%)` shows red, and a rewrite that kept only the
 * last one lost it. `delete` takes all of them, and so does a `set`
 * that changes the value: what a control writes is valid, so it wins.
 */
export function parseStyleAttr(s: string): Map<string, string> {
  const result = new StyleMap();
  if (!s) return result;

  const decls: Array<[string, string]> = [];
  const lastAt = new Map<string, number>();
  for (const decl of splitDeclarations(stripComments(s))) {
    const colonIdx = findFirstUnquoted(decl, ':');
    if (colonIdx === -1) continue;
    const name = decl.slice(0, colonIdx).trim().toLowerCase();
    const value = decl.slice(colonIdx + 1).trim();
    if (!name || !value) continue;
    lastAt.set(name, decls.length);
    decls.push([name, value]);
  }
  decls.forEach(([name, value], i) => {
    result.set(lastAt.get(name) === i ? name : `${name}${EARLIER}${i}`, value);
  });
  return result;
}

/** Between a property's name and a number, in the key of a declaration
 *  a later one of the same property follows. Never part of a name. */
const EARLIER = '\u0000';

/**
 * A parsed style. Copy one with `new StyleMap(style)`: a plain `Map`
 * copy would delete only the last declaration of a property.
 */
export class StyleMap extends Map<string, string> {
  /** A new value for a property replaces every declaration of it. */
  override set(name: string, value: string): this {
    if (this.has(name) && this.get(name) !== value) {
      this.dropEarlier(name);
    }
    return super.set(name, value);
  }

  override delete(name: string): boolean {
    const had = super.delete(name);
    if (had) {
      this.dropEarlier(name);
    }
    return had;
  }

  private dropEarlier(name: string): void {
    const prefix = name + EARLIER;
    for (const key of [...this.keys()]) {
      if (key.startsWith(prefix)) {
        super.delete(key);
      }
    }
  }
}

/**
 * Serialize a property Map back into a normalized style string.
 * Iteration order matches Map insertion order, so callers control the
 * output sequence by mutating in their preferred order. Empty-value
 * entries are skipped — mid-mutate callers can stage a removal by
 * setting `''` without producing `key: ; key2: value`.
 *
 * A value that leaves a `(` or a quote open goes last (v6.0): the
 * browser reads everything after it as part of that value, so a
 * declaration added behind it did nothing — and was added again at the
 * next press, since reading it back found nothing either.
 */
export function serializeStyleAttr(m: Map<string, string>): string {
  const parts: string[] = [];
  const open: string[] = [];
  for (const [k, v] of m) {
    if (!k || !v) continue;
    const at = k.indexOf(EARLIER);
    const name = at === -1 ? k : k.slice(0, at);
    if (at !== -1 && !m.has(name)) continue;
    (leavesOpen(v) ? open : parts).push(`${name}: ${v}`);
  }
  return [...parts, ...open].join('; ');
}

/** Whether `value` ends inside a `(…)` or a quoted string. */
function leavesOpen(value: string): boolean {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quote) {
      if (c === quote && value[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '(') {
      depth++;
    } else if (c === ')') {
      depth = Math.max(0, depth - 1);
    }
  }
  return depth > 0 || quote !== null;
}

/**
 * CSS comments (`/* … *\/`) out of quotes become a space, as the CSS
 * tokenizer drops them; NoteSanitizer strips them from what it serves.
 * An unterminated comment runs to the end.
 */
function stripComments(s: string): string {
  if (!s.includes('/*')) return s;
  let out = '';
  let quote: string | null = null;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '/' && s[i + 1] === '*') {
      const close = s.indexOf('*/', i + 2);
      out += s.slice(from, i) + ' ';
      if (close === -1) return out;
      from = close + 2;
      i = close + 1;
    }
  }
  return out + s.slice(from);
}

function splitDeclarations(s: string): string[] {
  const result: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '(') {
      depth++;
    } else if (c === ')') {
      // A `)` with no `(` is a stray token in CSS, not a block end.
      depth = Math.max(0, depth - 1);
    } else if (c === ';' && depth === 0) {
      const seg = s.slice(start, i).trim();
      if (seg) result.push(seg);
      start = i + 1;
    }
  }
  const last = s.slice(start).trim();
  if (last) result.push(last);
  return result;
}

function findFirstUnquoted(s: string, target: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '(') {
      depth++;
    } else if (c === ')') {
      depth = Math.max(0, depth - 1);
    } else if (c === target && depth === 0) {
      return i;
    }
  }
  return -1;
}
