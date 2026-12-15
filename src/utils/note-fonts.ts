/**
 * The note fonts Danbooru serves (Layer 1 — pure, v6.1, Task 7.3): the
 * style panel's Font list and the Embed view's Font row offer these.
 *
 * Danbooru's `fonts.css` loads each under its logical name, and a few
 * under a common font's name too (`Comic Sans MS` is comic), so a note
 * written with either shows the same face. Only these may be used in
 * notes (forum topic #16435); Google Fonts and the like can't be
 * loaded from a note.
 */

export interface NoteFont {
  /** As the lists show it: the logical name. */
  label: string;
  /**
   * As written in `font-family`: two words in single quotes, since the
   * attribute is in double ones. Empty: no font set (Default).
   */
  value: string;
}

export const NOTE_FONTS: readonly NoteFont[] = [
  {label: 'Default', value: ''},
  {label: 'comic', value: 'comic'},
  {label: 'narrow', value: 'narrow'},
  {label: 'mono', value: 'mono'},
  {label: 'slab sans', value: "'slab sans'"},
  {label: 'slab serif', value: "'slab serif'"},
  {label: 'formal serif', value: "'formal serif'"},
  {label: 'formal cursive', value: "'formal cursive'"},
  {label: 'print', value: 'print'},
  {label: 'hand', value: 'hand'},
  {label: 'childlike', value: 'childlike'},
  {label: 'blackletter', value: 'blackletter'},
  {label: 'scary', value: 'scary'},
];

/** The other names `fonts.css` serves a note font under. */
const ALIASES: Record<string, string> = {
  'comic sans ms': 'comic',
  'arial narrow': 'narrow',
  rockwell: 'slab serif',
  impact: 'slab sans',
};

/** A font name without its quotes, case or extra spaces. */
const nameKey = (name: string): string =>
  name.replace(/["']/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The note font a `font-family` value shows: its first name, however
 * it is quoted, or a name `fonts.css` serves that font under. `null`
 * for any other font; Default for none.
 */
export function noteFontOf(value: string | null | undefined): NoteFont | null {
  if (!value?.trim()) {
    return NOTE_FONTS[0];
  }
  const first = nameKey(value.split(',')[0]);
  const key = ALIASES[first] ?? first;
  return NOTE_FONTS.find(f => f.value && nameKey(f.value) === key) ?? null;
}
