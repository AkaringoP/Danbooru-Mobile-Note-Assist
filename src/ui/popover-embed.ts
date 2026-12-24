/**
 * The note popover's Embed rows (Layer 3 — ui, v6.0): the controls of
 * each Box and Text row built into its pane and brought up to the active
 * note, the write every Box-tab control goes through (`writeBoxEdit`:
 * one ↶ step, other notes' rewrites and a move riding on it), the
 * original-view side button, and what a closing popover ends in the
 * rows.
 *
 * `ui/popover` owns the popover and its textarea and hands both in
 * (`createEmbedRows`), with what to do when a Box edit moves the note;
 * this module doesn't import it. The textarea's input handler is
 * `ui/popover`'s: an edit here writes the textarea and dispatches an
 * `input` event, and `isWritingBoxEdit` tells the handler it came from
 * a Box control (the image shows it without the server, so the preview
 * request waits for the usual pause).
 */

import {NoteId} from '../types';
import {NOTE_BODY_MAX_LENGTH} from '../config';
import {hasNoteText, readBoxLook} from '../utils/box-look';
import {blankNoteCaret} from '../utils/note-box-attrs';
import {serverNoteBodyLength} from '../utils/note-body';
import {mapSelectionThroughEdit} from '../utils/selection-map';
import {setCoverRadius} from '../state/embed-presets';
import {getView} from '../state/post-embed';
import {
  getActiveNoteId,
  notes,
  pushTextAction,
  rewriteNoteTexts,
} from '../state/notes-store';
import {createColorRow, endColorPick, refreshColorRow} from './embed-color';
import {
  closeGradientPad,
  createBoxGradientRow,
  refreshBoxGradientRow,
} from './embed-box-gradient';
import {
  cancelBoxEdgeMove,
  createBoxEdgeRow,
  refreshBoxEdgeRow,
} from './embed-box-edge';
import {
  cancelCornersMove,
  createCornersRow,
  refreshCornersRow,
} from './embed-corners';
import {clearOrderPick, createOrderRow, refreshOrderRow} from './embed-order';
import {
  clearPresetModes,
  createPresetsRow,
  refreshPresetsRow,
  rememberRecentLook,
} from './embed-presets';
import {
  cancelRotateMove,
  createRotateRow,
  refreshRotateRow,
} from './embed-rotate';
import {createTextAlignRow, refreshTextAlignRow} from './embed-text-align';
import {createTextFontRow, refreshTextFontRow} from './embed-text-font';
import {createTextMirrorRow, refreshTextMirrorRow} from './embed-text-mirror';
import {
  cancelTextSoftenMove,
  createTextSoftenRow,
  refreshTextSoftenRow,
} from './embed-text-soften';
import {createTextShadowRow, refreshTextShadowRow} from './embed-text-shadow';
import {
  cancelMeasureMoves,
  createMeasureLines,
  refreshMeasureLines,
} from './embed-text-size';
import {flushPreviewRequest, setPreviewOriginal} from './embed-preview';
import {OriginalView} from './image-eyedrop';
import {renderNoteBox} from './note-box';
import {createOriginalIcon} from './popover-icons';
import {type EmbedRow, getEmbedPane} from './popover-tabs';
import {showToast} from './toast';

const MSG_BOX_EDIT_TOO_LONG = `⚠️ The note would pass ${NOTE_BODY_MAX_LENGTH} characters — not changed`;

let rootElement: HTMLElement | null = null;
let inputElement: HTMLTextAreaElement | null = null;
let originalToggleElement: HTMLButtonElement | null = null;
let onMoved: () => void = () => {};
/** Set while a Box-tab control's edit goes through the input handler. */
let writingBoxEdit = false;

/**
 * Builds each Embed row's controls into its pane. `root` is the note
 * popover (`.is-embed` in the Embed view), `input` its textarea;
 * `moved` runs after a Box edit moved the note (a rotation kept in
 * bounds), for the popover to follow it.
 */
export function createEmbedRows(
  root: HTMLElement,
  input: HTMLTextAreaElement,
  moved: () => void,
): void {
  rootElement = root;
  inputElement = input;
  onMoved = moved;
  buildEmbedRows();
}

/** Whether the popover has the Embed view's look. */
export function isEmbedLook(): boolean {
  return !!rootElement?.classList.contains('is-embed');
}

/** Whether the textarea's `input` event now comes from a Box control. */
export function isWritingBoxEdit(): boolean {
  return writingBoxEdit;
}

/**
 * Sends the textarea's handler an `input` event for a write of the
 * script's own; `boxEdit` marks it as a Box control's (↶ on the Box tab
 * too).
 */
export function dispatchTextInput(boxEdit: boolean): void {
  writingBoxEdit = boxEdit;
  try {
    inputElement?.dispatchEvent(new Event('input', {bubbles: true}));
  } finally {
    writingBoxEdit = false;
  }
}

/**
 * The popover closed: what a row has going on ends — a pick waiting
 * for a tap, an open pad, the original view, a slider's preview (one
 * let go after this writes nothing, since it checks the note it began
 * for).
 */
export function closeEmbedRows(): void {
  endColorPick();
  closeGradientPad();
  setOriginalShown(false);
  clearOrderPick();
  clearPresetModes();
  cancelCornersMove();
  cancelRotateMove();
  cancelMeasureMoves();
  cancelTextSoftenMove();
  cancelBoxEdgeMove();
}

/**
 * The original-view toggle, for an eyedropper that hides the note while
 * it waits; null outside the Embed view, where no note is drawn.
 */
export function getEyedropOriginalView(): OriginalView | null {
  return getView() === 'embed' ? originalView : null;
}

const originalView: OriginalView = {
  isOn: () => originalToggleElement?.getAttribute('aria-pressed') === 'true',
  set: on => setOriginalShown(on),
};

/**
 * The Embed rows with a pane of their own, in tab order: how each
 * builds its controls and catches up with the active note. The tab
 * header's names are `popover-tabs`'s; this is the one list of what the
 * rows do. A `Record`, so a row added to the header and missing here
 * doesn't compile; its key order is the order rows are built and
 * refreshed in.
 */
interface EmbedRowParts {
  create: (pane: HTMLElement) => void;
  /** `noteChanged`: another note was bound. */
  refresh: (noteChanged: boolean) => void;
}

const EMBED_ROW_PARTS: Record<Exclude<EmbedRow, 'text'>, EmbedRowParts> = {
  color: {
    // Under the swatches, one line: the Gradient switch, then the Edge
    // slider (Task 7.17) or the gradient's controls (Task 7.19).
    create: pane => {
      createColorRow(pane, writeBoxEdit, originalView);
      const bottom = document.createElement('div');
      bottom.className = 'dmna-color-bottom';
      pane.appendChild(bottom);
      createBoxEdgeRow(bottom, writeBoxEdit);
      createBoxGradientRow(pane, bottom, writeBoxEdit, () =>
        refreshColorRow(false),
      );
    },
    refresh: noteChanged => {
      refreshBoxGradientRow(noteChanged);
      refreshColorRow(noteChanged);
      refreshBoxEdgeRow(noteChanged);
    },
  },
  corners: {
    create: pane => createCornersRow(pane, writeBoxEdit),
    refresh: refreshCornersRow,
  },
  rotate: {
    create: pane =>
      createRotateRow(pane, (next, moveTo) =>
        writeBoxEdits(next, new Map(), moveTo),
      ),
    refresh: refreshRotateRow,
  },
  order: {
    create: pane => createOrderRow(pane, writeBoxEdits),
    refresh: refreshOrderRow,
  },
  presets: {
    create: pane => createPresetsRow(pane, writeBoxEdits),
    refresh: refreshPresetsRow,
  },
  size: {
    create: pane =>
      createMeasureLines(pane, 'size', writeBoxEdit, () => inputElement),
    refresh: noteChanged => refreshMeasureLines('size', noteChanged),
  },
  shape: {
    // Height and Slant over Mirror: the three share one `transform`.
    create: pane => {
      createMeasureLines(pane, 'shape', writeBoxEdit, () => inputElement);
      createTextMirrorRow(pane, writeBoxEdit);
    },
    refresh: noteChanged => {
      refreshMeasureLines('shape', noteChanged);
      refreshTextMirrorRow();
    },
  },
  align: {
    create: pane => createTextAlignRow(pane, writeBoxEdit),
    refresh: refreshTextAlignRow,
  },
  font: {
    // A font is HTML: the image shows it once the server answers.
    // Under the strip, Soften (Task 7.16), shown at once.
    create: pane => {
      createTextFontRow(pane, writeAndAsk, () => inputElement);
      const soften = document.createElement('div');
      soften.className = 'dmna-soften-col';
      pane.appendChild(soften);
      createTextSoftenRow(soften, writeBoxEdit);
    },
    refresh: noteChanged => {
      refreshTextFontRow();
      refreshTextSoftenRow(noteChanged);
    },
  },
  shadow: {
    // A shadow is HTML: the image shows it once the server answers.
    create: pane => createTextShadowRow(pane, writeAndAsk),
    refresh: () => refreshTextShadowRow(),
  },
};

/**
 * `writeBoxEdit`, then asks the server at once: for a value the image
 * shows only from the answered HTML (a font, a shadow).
 */
function writeAndAsk(next: string): boolean {
  const id = getActiveNoteId();
  if (!id || !writeBoxEdit(next)) {
    return false;
  }
  flushPreviewRequest(id);
  return true;
}

/** Builds each Embed row's controls into its pane. */
function buildEmbedRows(): void {
  for (const [row, {create}] of Object.entries(EMBED_ROW_PARTS)) {
    const pane = getEmbedPane(row as EmbedRow);
    if (pane) {
      create(pane);
    }
  }
}

/**
 * Embed view only (D17): shows the image under the selected note in
 * place of its preview, to read the text a cover hides. The opposite
 * of Edit's 👁 Preview, hence its own icon.
 */
export function createOriginalButton(): HTMLButtonElement {
  const origBtn = document.createElement('button');
  origBtn.type = 'button';
  origBtn.id = 'dmna-popover-orig';
  origBtn.className = 'dmna-popover-side-btn';
  origBtn.appendChild(createOriginalIcon());
  origBtn.setAttribute('aria-label', 'Show original');
  origBtn.setAttribute('aria-pressed', 'false');
  origBtn.title = 'Show the image under this note';
  // Like Aa: the textarea keeps its focus, so looking at the original
  // while typing doesn't drop the keyboard.
  origBtn.addEventListener('mousedown', e => e.preventDefault());
  origBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    setOriginalShown(origBtn.getAttribute('aria-pressed') !== 'true');
  });
  originalToggleElement = origBtn;
  return origBtn;
}

/**
 * After a drag or resize of the active note: the rows that read its
 * rectangle — whether the Order tab is on, the Order list, the Corners
 * drawing — catch up. Nothing else refreshes them, since the text
 * didn't change.
 */
export function refreshEmbedRowsAfterGesture(): void {
  if (inputElement && inputElement.dataset.boundNoteId === getActiveNoteId()) {
    refreshEmbedRows(false);
  }
}

/**
 * Brings the Box and Text rows' controls up to the active note's text
 * (Embed view only). `noteChanged`: another note was bound.
 */
export function refreshEmbedRows(noteChanged: boolean): void {
  if (isEmbedLook()) {
    for (const {refresh} of Object.values(EMBED_ROW_PARTS)) {
      refresh(noteChanged);
    }
  }
}

/**
 * A Box-tab control's edit: replaces the textarea's text as one ↶
 * step, the selection kept on the characters it was on. The image shows box settings
 * without the server (`embed-preview`), so the preview request waits
 * for the usual pause instead of going out at once. Returns whether
 * the text changed.
 */
function writeBoxEdit(next: string): boolean {
  return writeBoxEdits(next, new Map());
}

/**
 * `writeBoxEdit` that also rewrites other notes' texts (the Order
 * row's levels), in the same ↶ step. The textarea gets `next` even
 * when only other notes change, so the rows refresh. `moveTo` also
 * moves the note there in that step (a rotation kept in bounds).
 */
function writeBoxEdits(
  next: string,
  others: ReadonlyMap<NoteId, (text: string) => string>,
  moveTo?: {x: number; y: number},
): boolean {
  const input = inputElement;
  const id = getActiveNoteId();
  if (
    !input ||
    !id ||
    input.dataset.boundNoteId !== id ||
    input.disabled ||
    (next === input.value && others.size === 0)
  ) {
    return false;
  }
  // A control that would take the note past the limit is refused:
  // the server rejects such a note whole. One that shortens it, or
  // keeps it as long, still goes in (Clear on a note over the limit).
  const nextLength = serverNoteBodyLength(next);
  if (
    nextLength > NOTE_BODY_MAX_LENGTH &&
    nextLength > serverNoteBodyLength(input.value)
  ) {
    showToast(MSG_BOX_EDIT_TOO_LONG, 'warning');
    return false;
  }
  const changed = rewriteNoteTexts(others);
  if (next === input.value && changed.length === 0) {
    return false;
  }
  const {selectionStart, selectionEnd} = input;
  const note = notes.get(id);
  const moving =
    moveTo &&
    note &&
    (moveTo.x !== note.current.x || moveTo.y !== note.current.y)
      ? note
      : null;
  pushTextAction(
    id,
    {text: input.value, selectionStart, selectionEnd},
    changed,
    moving ? {x: moving.current.x, y: moving.current.y} : undefined,
  );
  if (moving && moveTo) {
    moving.current.x = moveTo.x;
    moving.current.y = moveTo.y;
    renderNoteBox(id);
    onMoved();
  }
  rememberCoverRadius(input.value, next);
  const textChanged = next !== input.value;
  const before = input.value;
  input.value = next;
  input.setSelectionRange(
    ...mapSelectionThroughEdit(before, next, selectionStart, selectionEnd),
  );
  dispatchTextInput(true);
  if (textChanged) {
    rememberRecentLook(next);
  }
  return true;
}

/**
 * In the Embed view the text of a note without any goes before its box
 * settings element (TASK 3.2: 79% of live notes with both have it in
 * that order), so a collapsed caret there moves to the start — inside
 * the empty `div` there that gives it the page's text color, when the
 * box has the page's background (v6.5, `blankNoteCaret`). A selection
 * is left alone: it is how the element is edited by hand.
 */
export function caretBeforeBoxSettings(input: HTMLTextAreaElement): void {
  if (
    !isEmbedLook() ||
    input.selectionStart !== input.selectionEnd ||
    hasNoteText(input.value)
  ) {
    return;
  }
  const at = blankNoteCaret(input.value) ?? 0;
  if (input.selectionStart !== at) {
    input.setSelectionRange(at, at);
  }
}

/**
 * A Box-tab edit that changed the corners sets those a new cover takes
 * (D6). One that left them as they were sets nothing.
 */
function rememberCoverRadius(before: string, after: string): void {
  const was = readBoxLook(before).borderRadius;
  const now = readBoxLook(after).borderRadius;
  if (now !== undefined && now !== was) {
    setCoverRadius(now);
  }
}

/**
 * The original-view toggle: on, the selected note's preview is not
 * drawn and the image shows through its outline.
 */
export function setOriginalShown(on: boolean): void {
  const btn = originalToggleElement;
  if (!btn) {
    return;
  }
  if (on === (btn.getAttribute('aria-pressed') === 'true')) {
    return;
  }
  btn.setAttribute('aria-pressed', String(on));
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-label', on ? 'Show the note' : 'Show original');
  btn.title = on ? 'Show the note again' : 'Show the image under this note';
  setPreviewOriginal(on ? getActiveNoteId() : null);
}
