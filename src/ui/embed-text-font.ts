/**
 * Embed view: the font half of the Text tab's Font row (Layer 3 — ui,
 * v6.1, Task 7.3). The Mirror buttons under it are `embed-text-mirror`.
 *
 * A strip of the note fonts Danbooru serves (`utils/note-fonts`), each
 * button drawn in its font, scrolled sideways (with a mouse too:
 * `utils/strip-scroll`). It writes like the Size
 * & align row's size: a selection that can be styled gets a span
 * (`style-edits.applySpanStyle`), otherwise the `div` that holds all
 * of the text gets `font-family` (`patchWholeNoteStyle`, which takes
 * the fonts set on elements inside that hold all of it, so they don't
 * win). Default takes the font out. One ↶ step; the image shows a font
 * once the server answers, so a press asks at once.
 *
 * The lit button is the font the target shows now, however it is
 * quoted or under a name `fonts.css` serves the same font as. A font
 * that is none of these turns the strip off and is kept (`Custom font`),
 * like the other rows' values they can't show.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {hasNoteText} from '../utils/box-look';
import {patchWholeNoteStyle, readWholeNoteStyle} from '../utils/note-box-attrs';
import {NOTE_FONTS, NoteFont, noteFontOf} from '../utils/note-fonts';
import {stylableRange} from '../utils/note-markup';
import {listenForStripScroll} from '../utils/strip-scroll';
import {getEmbedRow} from './popover-tabs';
import {
  applySpanStyle,
  getActiveStyleSnapshot,
  removeSpanStyle,
} from './style-edits';
import {snapToStylableSelection} from './style-popover';

const TARGET_WHOLE = 'whole note';
const TARGET_SELECTION = 'selection';
const TARGET_NO_TEXT = 'no text';
const TARGET_CUSTOM = 'custom font — edit in the text';

interface RowElements {
  strip: HTMLElement;
  buttons: Map<string, HTMLButtonElement>;
  target: HTMLElement;
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;
let readInput: (() => HTMLTextAreaElement | null) | null = null;
/** The note the strip was last scrolled for. */
let scrolledFor: string | null = null;

/**
 * Builds the font strip in `pane`. `write` replaces the active note's
 * text as one undo step (and asks the server for it) and returns
 * whether it did; `input` is the popover's textarea, whose selection
 * the font may act on.
 */
export function createTextFontRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
  input: () => HTMLTextAreaElement | null,
): void {
  writeText = write;
  readInput = input;

  const head = document.createElement('div');
  head.className = 'dmna-font-row-title';
  const title = document.createElement('span');
  title.textContent = 'Font';
  const target = document.createElement('span');
  target.className = 'dmna-font-row-target';
  head.append(title, target);

  const strip = document.createElement('div');
  strip.className = 'dmna-font-strip';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Font');
  const buttons = new Map<string, HTMLButtonElement>();
  for (const font of NOTE_FONTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dmna-font-pick';
    b.dataset.value = font.value;
    b.textContent = font.label;
    b.title = font.value ? `Font: ${font.label}` : 'Default font';
    b.setAttribute('aria-pressed', 'false');
    if (font.value) {
      b.style.fontFamily = font.value;
    }
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      writeFont(font);
    });
    strip.appendChild(b);
    buttons.set(font.value, b);
  }
  listenForStripScroll(strip);
  pane.append(head, strip);

  els = {strip, buttons, target};
}

/** Whether the font goes on a selection (else on the whole note). */
function selectionIsTarget(): boolean {
  const ta = readInput?.();
  return (
    !!ta &&
    ta.selectionStart !== ta.selectionEnd &&
    stylableRange(ta.value, ta.selectionStart, ta.selectionEnd) !== null
  );
}

/** The font the target shows now, as written; `null` none. */
function currentFont(text: string, selection: boolean): string | null {
  const whole = readWholeNoteStyle(text).fontFamily;
  return selection
    ? (getActiveStyleSnapshot().spanProps.get('font-family') ?? whole)
    : whole;
}

/** Shows the target's font. */
export function refreshTextFontRow(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !id || !note || getEmbedRow() !== 'font') {
    return;
  }
  const text = note.current.text;
  const selection = !note.isDeleted && selectionIsTarget();
  const noText = !selection && !hasNoteText(text);
  const font = noteFontOf(currentFont(text, selection));
  const lit = syncFontButtons(
    els,
    font,
    note.isDeleted || noText || font === null,
  );
  els.target.textContent = noText
    ? TARGET_NO_TEXT
    : font === null
      ? TARGET_CUSTOM
      : selection
        ? TARGET_SELECTION
        : TARGET_WHOLE;
  els.target.classList.toggle('is-warn', font === null && !noText);
  // A note just opened: its font in view, never scrolling the page.
  if (scrolledFor !== id && lit) {
    scrolledFor = id;
    scrollIntoStrip(els.strip, lit);
  }
}

/** Marks `font`'s button and returns it (none for a font not listed). */
function syncFontButtons(
  row: RowElements,
  font: NoteFont | null,
  off: boolean,
): HTMLButtonElement | undefined {
  let lit: HTMLButtonElement | undefined;
  for (const [value, b] of row.buttons) {
    const on = font !== null && value === font.value;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    b.disabled = off;
    if (on) {
      lit = b;
    }
  }
  return lit;
}

/** Scrolls the strip, not the page, so `b` is in view. */
function scrollIntoStrip(strip: HTMLElement, b: HTMLElement): void {
  const left = b.offsetLeft - strip.offsetLeft;
  if (
    left < strip.scrollLeft ||
    left + b.offsetWidth > strip.scrollLeft + strip.clientWidth
  ) {
    strip.scrollLeft = Math.max(0, left - 8);
  }
}

function writeFont(font: NoteFont): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!note || note.isDeleted || !writeText) {
    return;
  }
  const text = note.current.text;
  const selection = selectionIsTarget();
  if (noteFontOf(currentFont(text, selection))?.value === font.value) {
    refreshTextFontRow();
    return;
  }
  if (selection) {
    snapToStylableSelection();
    if (font.value) {
      applySpanStyle('font-family', font.value);
    } else {
      removeSpanStyle('font-family');
    }
    refreshTextFontRow();
    return;
  }
  const next = hasNoteText(text)
    ? patchWholeNoteStyle(text, {fontFamily: font.value || null})
    : text;
  if (next === text || !writeText(next)) {
    refreshTextFontRow();
  }
}
