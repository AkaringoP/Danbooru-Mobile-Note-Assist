/**
 * Embed view: the sliders of the Text tab's Size and Shape rows (Layer 3
 * — ui, v6.0, TASK 3.2, D20; one line for each since v6.9, Task 7.62).
 *
 * A line is a name, a slider and a number: Size, Spacing and Line in
 * the Size row, Height and Slant in the Shape row, over Mirror
 * (`embed-text-mirror`). `embed-text-measure` says what each one reads
 * and writes.
 *
 * The font size acts on the textarea's selection when one can be
 * styled (it says so under its name), through the style popover's span
 * path: that changes the HTML, so it shows once the server has
 * answered, and the slider writes only on release. Without one it is
 * the size of the whole note (`readWholeNoteStyle().fontPercent`, the
 * size the text is shown at), written to the `div` that holds all of
 * it: like Corners and Rotate, the slider shows on the image while it
 * moves (`setPreviewWholePatch`) and writes once on release. The others
 * are always the whole note's and work the same way. Each write is one
 * ↶ step through the popover's `write`; a measure's `normal` takes the
 * declaration out: it is Danbooru's default.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {
  fontSizePercent,
  patchWholeNoteStyle,
  readWholeNoteStyle,
} from '../utils/note-box-attrs';
import {hasNoteText} from '../utils/box-look';
import {stylableRange} from '../utils/note-markup';
import {setPreviewWholePatch} from './embed-preview';
import {MEASURES, Measure, MeasureRow} from './embed-text-measure';
import {getEmbedRow} from './popover-tabs';
import {SlideTracker, listenForFieldCommit, listenForSlide} from './slider-row';
import {
  applySpanStyle,
  getActiveStyleSnapshot,
  removeSpanStyle,
} from './style-edits';
import {snapToStylableSelection} from './style-popover';

const NOTE_NO_TEXT = 'no text';
const NOTE_CUSTOM = 'custom';
const NOTE_SELECTION = 'Selection';
const NOTE_WHOLE = 'whole note';
/** The tooltip: `custom` has no room for more. */
const NOTE_CUSTOM_LONG = 'Set in the text in a way this can’t change';

let lines: MeasureLine[] = [];
let writeText: ((next: string) => boolean) | null = null;
let readInput: (() => HTMLTextAreaElement | null) | null = null;

/**
 * Builds `row`'s lines in `pane`. `write` replaces the active note's
 * text as one undo step and returns whether it did; `input` is the
 * popover's textarea, whose selection the font size may act on.
 */
export function createMeasureLines(
  pane: HTMLElement,
  row: MeasureRow,
  write: (next: string) => boolean,
  input: () => HTMLTextAreaElement | null,
): void {
  writeText = write;
  readInput = input;
  const built = MEASURES.filter(m => m.row === row).map(
    m => new MeasureLine(m),
  );
  lines = [...lines.filter(l => l.measure.row !== row), ...built];
  pane.append(...built.map(l => l.element));
}

/**
 * Shows the active note's values in `row`'s lines. `noteChanged`:
 * another note was bound, so what a field holds is not for it.
 */
export function refreshMeasureLines(
  row: MeasureRow,
  noteChanged: boolean,
): void {
  for (const line of lines) {
    if (line.measure.row === row) {
      line.refresh(noteChanged);
    }
  }
}

/** The popover closed mid-drag: the image goes back to the text. */
export function cancelMeasureMoves(): void {
  for (const line of lines) {
    line.cancelMove();
  }
}

/** One measure's name, slider and field. */
class MeasureLine {
  readonly element = document.createElement('div');
  private readonly note = document.createElement('span');
  private readonly slider = document.createElement('input');
  private readonly field = document.createElement('input');
  /** The note the slider is moving for. A selection's size isn't previewed. */
  private readonly slide = new SlideTracker(id =>
    setPreviewWholePatch(id, null),
  );

  constructor(readonly measure: Measure) {
    const {id, label, name, unit} = measure;
    this.element.className = 'dmna-measure-line';
    this.element.dataset.measure = id;

    const title = document.createElement('div');
    title.className = 'dmna-measure-name';
    title.title = name;
    const text = document.createElement('span');
    text.textContent = label;
    // What the value is for, or why it is off.
    this.note.className = 'dmna-measure-note';
    title.append(text, this.note);

    const {slider, field} = this;
    slider.type = 'range';
    slider.className = 'dmna-measure-slider';
    slider.min = String(measure.slider.min);
    slider.max = String(measure.slider.max);
    slider.step = String(measure.slider.step);
    slider.setAttribute('aria-label', name);
    listenForSlide(slider, {
      snap: () => measure.snap,
      onSlide: () => this.onSlide(),
      onRelease: cancelled => this.onRelease(cancelled),
    });

    const value = document.createElement('label');
    value.className = 'dmna-measure-value';
    field.type = 'number';
    field.className = 'dmna-measure-field';
    field.min = String(measure.field.min);
    field.max = String(measure.field.max);
    field.step = '1';
    field.autocomplete = 'off';
    field.setAttribute('enterkeyhint', 'done');
    field.setAttribute('aria-label', `${name} in ${unit.name}`);
    listenForFieldCommit(field, () => this.commitField());
    const sign = document.createElement('span');
    sign.className = 'dmna-measure-unit';
    sign.textContent = unit.sign;
    value.append(field, sign);

    this.element.append(title, slider, value);
  }

  refresh(noteChanged: boolean): void {
    if (noteChanged) {
      this.slide.cancel();
    }
    const {measure} = this;
    const id = getActiveNoteId();
    const note = id ? notes.get(id) : undefined;
    if (!note || getEmbedRow() !== measure.row) {
      return;
    }
    const text = note.current.text;
    const off = note.isDeleted;
    const selection = !off && this.selectionIsTarget();
    // The whole-note settings go on a div around the text: a note with
    // none (a cover) would get an empty div, and the text written later
    // would land outside it.
    const wholeOff = off || !hasNoteText(text);
    const value = this.currentValue(text, selection);
    // A size that can't be told can still be replaced; the others are
    // written some other way, which stays as it is.
    const custom = value === null && measure.id !== 'size';
    this.showNote(
      off
        ? ''
        : selection
          ? NOTE_SELECTION
          : wholeOff
            ? NOTE_NO_TEXT
            : custom
              ? NOTE_CUSTOM
              : hasStylableSelection()
                ? NOTE_WHOLE
                : '',
    );
    this.showValue(value, selection ? off : wholeOff || custom, noteChanged);
  }

  cancelMove(): void {
    this.slide.cancel();
  }

  private showNote(text: string): void {
    this.note.textContent = text;
    this.note.classList.toggle('is-target', text === NOTE_SELECTION);
    this.note.classList.toggle('is-warn', text === NOTE_CUSTOM);
    this.note.title = text === NOTE_CUSTOM ? NOTE_CUSTOM_LONG : '';
  }

  /** The slider and the field on `value` (`null`: none can be told). */
  private showValue(
    value: number | null,
    off: boolean,
    noteChanged: boolean,
  ): void {
    const {slider, field, measure} = this;
    slider.disabled = field.disabled = off;
    slider.value = String(this.toSlider(value ?? measure.normal));
    slider.classList.toggle(
      'is-beyond',
      value !== null &&
        (value < measure.slider.min || value > measure.slider.max),
    );
    if (noteChanged || document.activeElement !== field) {
      field.value = value === null ? '' : String(Math.round(value));
    }
  }

  /** Whether the value acts on the selection: a size, and it can be styled. */
  private selectionIsTarget(): boolean {
    return this.measure.id === 'size' && hasStylableSelection();
  }

  /** The value in the measure's unit, `null` when it can't be worked out. */
  private currentValue(text: string, selection: boolean): number | null {
    if (!selection) {
      return this.measure.read(readWholeNoteStyle(text));
    }
    const declared = getActiveStyleSnapshot().spanProps.get('font-size');
    return declared === undefined ? 100 : fontSizePercent(declared);
  }

  /** The slider's nearest step to `value`, within its ends. */
  private toSlider(value: number): number {
    const {min, max, step} = this.measure.slider;
    const stepped = Math.round(value / step) * step;
    return Math.max(min, Math.min(max, stepped));
  }

  private onSlide(): void {
    const id = getActiveNoteId();
    if (!id) {
      return;
    }
    const value = Number(this.slider.value);
    this.slider.classList.remove('is-beyond');
    this.field.value = String(value);
    // A selection's size is HTML: it shows once written and answered.
    const preview = !this.selectionIsTarget();
    this.slide.moved(id, preview);
    if (preview) {
      setPreviewWholePatch(id, this.measure.patch(value));
    }
  }

  private onRelease(cancelled = false): void {
    // A release with no move of its own (the popover closed or moved on
    // mid-drag) writes nothing; nor does a drag the browser took over.
    const slid = this.slide.end() === true;
    const text = activeText();
    if (text === null) {
      return;
    }
    if (!slid || cancelled) {
      this.refresh(false);
      return;
    }
    const value = Number(this.slider.value);
    const now = this.currentValue(text, this.selectionIsTarget());
    // Back where it started: it keeps its exact value.
    if (now !== null && this.toSlider(now) === value) {
      this.refresh(false);
      return;
    }
    this.write(value);
  }

  /** Applies the typed value, kept within the field's range. */
  private commitField(): void {
    const {field, measure} = this;
    if (field.disabled) {
      return;
    }
    const typed = field.value.trim();
    const value = Number(typed);
    if (typed === '' || !Number.isFinite(value)) {
      this.refresh(false);
      return;
    }
    const {min, max} = measure.field;
    const wanted = Math.max(min, Math.min(max, Math.round(value)));
    const text = activeText();
    const current =
      text === null ? null : this.currentValue(text, this.selectionIsTarget());
    if (current === null || wanted !== Math.round(current)) {
      this.write(wanted);
    }
    this.refresh(false);
  }

  /** Sets the value, a whole number. */
  private write(value: number): void {
    const text = activeText();
    if (text === null) {
      return;
    }
    if (this.selectionIsTarget()) {
      snapToStylableSelection();
      if (value === 100) {
        removeSpanStyle('font-size');
      } else {
        applySpanStyle('font-size', `${value}%`);
      }
      this.refresh(false);
      return;
    }
    const next = patchWholeNoteStyle(text, this.measure.patch(value));
    if (next === text || !hasNoteText(text) || !writeText?.(next)) {
      this.refresh(false);
    }
  }
}

function hasStylableSelection(): boolean {
  const ta = readInput?.();
  return (
    !!ta &&
    ta.selectionStart !== ta.selectionEnd &&
    stylableRange(ta.value, ta.selectionStart, ta.selectionEnd) !== null
  );
}

function activeText(): string | null {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  return note && !note.isDeleted ? note.current.text : null;
}
