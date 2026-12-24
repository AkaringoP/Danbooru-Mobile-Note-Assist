/**
 * Embed view: Mirror, the last line of the Text tab's Shape row (Layer
 * 3 — ui, v6.0, Task 6.32; in the Font row from v6.1 to v6.8).
 *
 * Three joined buttons that turn the note's letters over: left to
 * right, top to bottom, or both ways. This is the text's own mirror,
 * for writing that is mirrored in the picture; the Rotate row's flips
 * mirror the box's shape and leave the text readable. Danbooru takes
 * only a `rotate()` from the box settings, so a mirror can't go on the
 * box: it is a `transform` on the `div` that holds all of the text
 * (`patchWholeNoteStyle`), which NoteSanitizer keeps.
 *
 * The lit button is how the text is shown now; pressing it again takes
 * the mirror out, pressing another replaces it. Each press is one ↶
 * step through the popover's `write` and shows on the image at once
 * (`applyWholeNoteStyle`). A note without text has nothing to mirror
 * (the `div` would be empty), and a transform on that `div` that is no
 * plain mirror turns the row off and is kept. A shadow (the Shadow row)
 * keeps the side it shows on: the mirror would turn it too, so its
 * offset is turned back in the same step.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {hasNoteText} from '../utils/box-look';
import {
  TextFlip,
  patchTextShadow,
  patchWholeNoteStyle,
  readTextShadow,
  readWholeNoteStyle,
} from '../utils/note-box-attrs';
import {ShadowEntry} from '../utils/text-shadow';
import {getEmbedRow} from './popover-tabs';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The letter each button shows turned over, in a 24 × 24 box. */
const LETTER = 'M8 19 V5 H13 A3.5 3.5 0 0 1 13 12 H8 M12.5 12 L16.5 19';
const MIRRORS: ReadonlyArray<{
  flip: TextFlip;
  label: string;
  turn: string;
}> = [
  {
    flip: 'h',
    label: 'Mirror the text left to right',
    turn: 'translate(24 0) scale(-1 1)',
  },
  {
    flip: 'v',
    label: 'Mirror the text top to bottom',
    turn: 'translate(0 24) scale(1 -1)',
  },
  {
    flip: 'both',
    label: 'Mirror the text both ways',
    turn: 'translate(24 24) scale(-1 -1)',
  },
];

/** Each button's title ends so: the box is flipped in Box › Rotate. */
const BOX_HINT = ' (the box: Box › Rotate)';
const NOTE_NO_TEXT = 'no text';
const NOTE_CUSTOM = 'custom';
/** The whole hint, in the title of the one that has no room for it. */
const NOTE_CUSTOM_LONG = 'custom transform — edit in the text';

interface RowElements {
  buttons: Map<TextFlip, HTMLButtonElement>;
  note: HTMLElement;
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;

/**
 * Builds the row in `pane`. `write` replaces the active note's text as
 * one undo step and returns whether it did.
 */
export function createTextMirrorRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
): void {
  writeText = write;

  const line = document.createElement('div');
  line.className = 'dmna-measure-line';
  const title = document.createElement('div');
  title.className = 'dmna-measure-name';
  const name = document.createElement('span');
  name.textContent = 'Mirror';
  const note = document.createElement('span');
  note.className = 'dmna-measure-note dmna-mirror-note';
  title.append(name, note);
  const group = document.createElement('div');
  group.className = 'dmna-mirror-group';
  const buttons = new Map<TextFlip, HTMLButtonElement>();
  for (const mirror of MIRRORS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dmna-mirror-btn';
    b.dataset.flip = mirror.flip;
    b.title = mirror.label + BOX_HINT;
    b.setAttribute('aria-label', mirror.label);
    b.setAttribute('aria-pressed', 'false');
    const icon = document.createElementNS(SVG_NS, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('transform', mirror.turn);
    const letter = document.createElementNS(SVG_NS, 'path');
    letter.setAttribute('d', LETTER);
    g.appendChild(letter);
    icon.appendChild(g);
    b.appendChild(icon);
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      writeMirror(mirror.flip);
    });
    group.appendChild(b);
    buttons.set(mirror.flip, b);
  }
  line.append(title, group);
  pane.append(line);

  els = {buttons, note};
}

/** Shows how the active note's text is mirrored. */
export function refreshTextMirrorRow(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || getEmbedRow() !== 'shape') {
    return;
  }
  const text = note.current.text;
  const flip = readWholeNoteStyle(text).flip;
  const noText = !hasNoteText(text);
  const custom = flip === undefined;
  for (const [each, b] of els.buttons) {
    const on = each === flip;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    b.disabled = note.isDeleted || noText || custom;
  }
  els.note.textContent = noText ? NOTE_NO_TEXT : custom ? NOTE_CUSTOM : '';
  els.note.title = !noText && custom ? NOTE_CUSTOM_LONG : '';
  els.note.classList.toggle('is-warn', !noText && custom);
}

/** Shows the text mirrored as `flip`, or plain when it already is. */
function writeMirror(flip: TextFlip): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!note || note.isDeleted || !writeText) {
    return;
  }
  const text = note.current.text;
  const now = readWholeNoteStyle(text).flip;
  if (now === undefined || !hasNoteText(text)) {
    refreshTextMirrorRow();
    return;
  }
  const to = now === flip ? null : flip;
  let next = patchWholeNoteStyle(text, {flip: to});
  const {shadow, custom} = readTextShadow(text);
  if (shadow && !custom) {
    next = patchTextShadow(next, turnShadow(shadow, now, to));
  }
  if (next === text || !writeText(next)) {
    refreshTextMirrorRow();
  }
}

const flipsX = (f: TextFlip | null): boolean => f === 'h' || f === 'both';
const flipsY = (f: TextFlip | null): boolean => f === 'v' || f === 'both';

/** The shadow's offset for the text mirrored `to` instead of `from`, as seen. */
function turnShadow(
  shadow: ShadowEntry,
  from: TextFlip | null,
  to: TextFlip | null,
): ShadowEntry {
  const sx = flipsX(from) === flipsX(to) ? 1 : -1;
  const sy = flipsY(from) === flipsY(to) ? 1 : -1;
  return {
    ...shadow,
    x: {...shadow.x, value: shadow.x.value * sx || 0},
    y: {...shadow.y, value: shadow.y.value * sy || 0},
  };
}
