/**
 * Stroke picker modal — inline modal mounted as a child of the note
 * popover that collects a CSS color (and optional thickness / sides)
 * for the style sub-popover's Stroke control. Mirrors the
 * color-picker pattern (DOM child of `#dmna-popover`, dim overlay,
 * keyboard mitigation) and adds an Advanced toggle that expands a
 * thickness + sides configuration panel.
 *
 * Layer 3 (ui). The caller's `onConfirm` callback receives the picked
 * color, a fully-formed stroke (`text-shadow` multi-shadow CSV) and
 * whether the thickness or sides were changed in this opening; `null`
 * when the user picks "Remove stroke". The caller merges it with the
 * value already there (Task 6.32): a shadow behind the stroke is kept,
 * and an existing stroke only takes the new color unless its shape was
 * changed here.
 *
 * Default action (color only, advanced un-touched): thickness 1px,
 * all four cardinal sides (top, right, bottom, left). Markup form
 * chosen per D19 (2026-05-14) — `text-shadow` over
 * `-webkit-text-stroke` for cross-browser support + direction control.
 *
 * Live (v6.1 Task 7.12): with an `onPreview`, a thickness or side
 * changed while the HEX field holds a color is written at once, so the
 * note shows it; no side left takes the stroke out. Closing the picker
 * any way but a swatch — the Strk button again, a tap outside it or on
 * its dim overlay (`closeStrokePicker`) — keeps what is written, and a
 * color typed but not applied, or a shape not written yet for want of a
 * color, is applied as ✔ would. The caller makes the whole opening one
 * ↶ step.
 *
 * It opens on the stroke the selection already has (Task 6.32,
 * `utils/text-shadow.readStrokeShape`): its color in the HEX field,
 * and its thickness and sides — with Advanced open when they aren't
 * the default — when it is a shape this picker writes. Any other shape
 * shows no thickness and a note: a new color keeps it, and only a
 * thickness or side changed here replaces it.
 *
 * Eyedropper (v6.6, Task 7.28) left of the HEX field, as in the color
 * picker (`createPickerEyedrop` / `startPickerEyedrop`): the color read
 * goes in the HEX field, and ✔ or closing the picker applies it.
 */

import {
  createPickerEyedrop,
  hideColorPicker,
  startPickerEyedrop,
} from './color-picker';
import {
  canEyedropImage,
  endImageEyedrop,
  isEyedropTarget,
} from './image-eyedrop';
import {hideLinkPopover} from './link-popover';
import {getPopoverInputElement} from './popover';
import {hideRubyPopover} from './ruby-popover';
import {normalizeHex} from '../utils/color';
import {StrokeShape} from '../utils/text-shadow';
import {listenDocumentTap} from '../utils/pointer-tap';

const SWATCHES: ReadonlyArray<string> = [
  '#000000',
  '#FFFFFF',
  '#E53935',
  '#EC407A',
  '#AB47BC',
  '#5C6BC0',
  '#1E88E5',
  '#00ACC1',
  '#43A047',
  '#9CCC65',
  '#FDD835',
  '#FB8C00',
  '#8D6E63',
  '#757575',
];

const THICKNESS_OPTIONS = [1, 2, 3] as const;
type Thickness = (typeof THICKNESS_OPTIONS)[number];

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];

let modalElement: HTMLElement | null = null;
let overlayElement: HTMLElement | null = null;
let hexInput: HTMLInputElement | null = null;
let applyButton: HTMLButtonElement | null = null;
let eyedropButton: HTMLButtonElement | null = null;
/** The eyedropper this picker started is waiting for a tap. */
let eyedropWaiting = false;
let advancedSection: HTMLElement | null = null;
let advancedToggle: HTMLButtonElement | null = null;
let customNote: HTMLElement | null = null;
const thicknessButtons = new Map<Thickness, HTMLButtonElement>();
const sideCheckboxes = new Map<Side, HTMLInputElement>();
export interface StrokePick {
  color: string;
  /** The stroke as a `text-shadow` value, from the color and the shape. */
  textShadow: string;
  /** Thickness or sides were changed in this opening. */
  shapeChanged: boolean;
}

let onConfirmCallback: ((pick: StrokePick | null) => void) | null = null;
let onPreviewCallback: ((pick: StrokePick | null) => void) | null = null;
let shapeChanged = false;
/**
 * What the note has from this opening: the color last written (or the
 * stroke's own at the start) and whether a shape change waits for one.
 */
let writtenColor: string | null = null;
let shapePending = false;
let isShown = false;
let isAdvancedOpen = false;
let selectedThickness: Thickness = 1;
// Paired with onOutsideClick — see color-picker.ts for the rationale.
let suppressNextClick = false;

/**
 * Build a `text-shadow` value string from a color and the active
 * thickness + sides selection. Returns empty string when no side is
 * checked (caller should treat this as a no-op — equivalent to not
 * confirming).
 */
function buildTextShadow(color: string): string {
  const t = selectedThickness;
  const activeSides: Side[] = [];
  for (const s of SIDES) {
    if (sideCheckboxes.get(s)?.checked) activeSides.push(s);
  }
  if (activeSides.length === 0) return '';
  const shadows = activeSides.map(side => {
    switch (side) {
      case 'top':
        return `0 -${t}px 0 ${color}`;
      case 'right':
        return `${t}px 0 0 ${color}`;
      case 'bottom':
        return `0 ${t}px 0 ${color}`;
      case 'left':
        return `-${t}px 0 0 ${color}`;
    }
  });
  return shadows.join(', ');
}

function refreshApplyState(): void {
  if (!applyButton || !hexInput) return;
  const valid = normalizeHex(hexInput.value) !== null;
  applyButton.disabled = !valid;
  hexInput.classList.toggle('is-invalid', !valid && hexInput.value !== '');
}

function setAdvancedOpen(open: boolean): void {
  isAdvancedOpen = open;
  if (advancedSection) {
    advancedSection.classList.toggle('is-open', open);
  }
  if (advancedToggle) {
    advancedToggle.textContent = open ? 'Advanced ▴' : 'Advanced ▾';
  }
}

/** `shown` false: picked for writing, but no button lit (custom shape). */
function setThickness(t: Thickness, shown = true): void {
  selectedThickness = t;
  for (const [thickness, btn] of thicknessButtons) {
    btn.classList.toggle('is-active', shown && thickness === t);
  }
  if (shown && customNote) {
    customNote.hidden = true;
  }
}

function resetState(): void {
  if (!hexInput || !applyButton) return;
  hexInput.value = '';
  hexInput.classList.remove('is-invalid');
  applyButton.disabled = true;
  setAdvancedOpen(false);
  setThickness(1);
  for (const cb of sideCheckboxes.values()) {
    cb.checked = true;
  }
  shapeChanged = false;
  writtenColor = null;
  shapePending = false;
}

/**
 * A thickness or side changed: write it now when a color is known, so
 * the note shows it; else it waits for one (✔, or the picker closing).
 */
function onShapeChanged(): void {
  shapeChanged = true;
  const color = hexInput ? normalizeHex(hexInput.value) : null;
  if (!onPreviewCallback || !color) {
    shapePending = true;
    return;
  }
  const shadow = buildTextShadow(color);
  onPreviewCallback(
    shadow ? {color, textShadow: shadow, shapeChanged: true} : null,
  );
  writtenColor = color;
  shapePending = false;
}

/** Shows the selection's stroke: its color, thickness and sides. */
function fillFrom(current: StrokeShape): void {
  if (!hexInput) return;
  if (current.color) {
    hexInput.value = current.color.toUpperCase();
    writtenColor = normalizeHex(hexInput.value);
    refreshApplyState();
  }
  if (!current.shape) {
    setThickness(1, false);
    if (customNote) {
      customNote.hidden = false;
    }
    setAdvancedOpen(true);
    return;
  }
  const {thickness, sides} = current.shape;
  setThickness(thickness);
  for (const [side, cb] of sideCheckboxes) {
    cb.checked = sides.includes(side);
  }
  setAdvancedOpen(thickness !== 1 || sides.length !== SIDES.length);
}

export function hideStrokePicker(): void {
  if (!modalElement || !overlayElement) return;
  if (eyedropWaiting) {
    endImageEyedrop();
  }
  modalElement.classList.remove('show');
  overlayElement.classList.remove('show');
  isShown = false;
  onConfirmCallback = null;
  onPreviewCallback = null;
}

/**
 * Closes the picker keeping what it did (Task 7.12): a color typed but
 * not applied, or a shape still waiting for a color, is applied as ✔
 * would; otherwise the note keeps what the live writes put there.
 */
export function closeStrokePicker(): void {
  if (!isShown) return;
  const color = hexInput ? normalizeHex(hexInput.value) : null;
  if (
    color &&
    (shapePending || color.toLowerCase() !== writtenColor?.toLowerCase())
  ) {
    commitStroke(color);
    return;
  }
  hideStrokePicker();
  restoreTextareaSelection();
}

function commitStroke(color: string): void {
  const shadow = buildTextShadow(color);
  const callback = onConfirmCallback;
  hideStrokePicker();
  if (callback && shadow) {
    callback({color, textShadow: shadow, shapeChanged});
  } else {
    // Empty shadow (no sides checked) or no callback — restore the
    // textarea selection so the highlight reappears.
    restoreTextareaSelection();
  }
}

function commitRemove(): void {
  const callback = onConfirmCallback;
  hideStrokePicker();
  if (callback) {
    callback(null);
  } else {
    restoreTextareaSelection();
  }
}

function restoreTextareaSelection(): void {
  const ta = getPopoverInputElement();
  if (!ta) return;
  ta.focus();
  ta.setSelectionRange(ta.selectionStart, ta.selectionEnd);
}

/**
 * Document-level pointerdown handler — closes the stroke picker
 * when the tap lands outside its modal. Taps that fall outside both
 * the note popover and the style popover have their propagation
 * suppressed so the page-level "dismiss active note" path can't
 * piggy-back on the same tap and close the note popover too.
 */
function onOutsideTap(e: PointerEvent): void {
  if (!isShown || !modalElement) return;
  const target = e.target as Element | null;
  if (!target) return;
  if (modalElement.contains(target)) return;
  // The eyedropper's tap on the image.
  if (isEyedropTarget(target)) return;
  if (
    target.closest(
      '.dmna-style-color-text, .dmna-style-color-stroke, .dmna-style-color-bg',
    )
  ) {
    return;
  }
  closeStrokePicker();
  const notePop = document.getElementById('dmna-popover');
  const stylePop = document.getElementById('dmna-style-popover');
  const inNote = !!notePop?.contains(target);
  const inStyle = !!stylePop?.contains(target);
  if (!inNote && !inStyle) {
    e.preventDefault();
    e.stopPropagation();
    suppressNextClick = true;
    // TTL safety net — see color-picker.ts onOutsideTap for details
    // (Phase 5-h Task 5.27).
    window.setTimeout(() => {
      suppressNextClick = false;
    }, 500);
  }
}

function onOutsideClick(e: MouseEvent): void {
  if (!suppressNextClick) return;
  suppressNextClick = false;
  e.preventDefault();
  e.stopPropagation();
}

function handleHexApply(): void {
  if (!hexInput) return;
  const color = normalizeHex(hexInput.value);
  if (!color) return;
  commitStroke(color);
}

export function createStrokePicker(): void {
  if (modalElement && overlayElement) return;
  const host = document.getElementById('dmna-popover');
  if (!host) return;

  const overlay = document.createElement('div');
  overlay.id = 'dmna-stroke-overlay';
  overlay.addEventListener('mousedown', e => {
    // Stop bubbling past #dmna-popover so an outside-tap listener
    // higher up doesn't read the overlay tap as a tap outside the
    // note popover and close it.
    e.preventDefault();
    e.stopPropagation();
  });
  overlay.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    closeStrokePicker();
  });

  const modal = document.createElement('div');
  modal.id = 'dmna-stroke-modal';

  // Swatch grid: the 14-color palette (D14). The transparent tile
  // (= Remove stroke, as in the BG picker) is made here and goes in
  // the HEX row below.
  const grid = document.createElement('div');
  grid.id = 'dmna-stroke-swatches';

  const transparent = document.createElement('button');
  transparent.type = 'button';
  transparent.className = 'dmna-color-swatch dmna-color-swatch-transparent';
  transparent.dataset.color = 'transparent';
  transparent.setAttribute('aria-label', 'Remove stroke');
  transparent.addEventListener('mousedown', e => e.preventDefault());
  transparent.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    commitRemove();
  });

  for (const hex of SWATCHES) {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'dmna-color-swatch';
    sw.style.background = hex;
    sw.dataset.color = hex;
    sw.setAttribute('aria-label', `Pick ${hex} stroke`);
    sw.addEventListener('mousedown', e => e.preventDefault());
    sw.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      commitStroke(hex);
    });
    grid.appendChild(sw);
  }
  modal.appendChild(grid);

  // HEX input + Apply (✔).
  const inputRow = document.createElement('div');
  inputRow.id = 'dmna-stroke-input-row';
  // Beside the HEX field: as a fifteenth cell of the grid it left one
  // swatch alone on a third line (v6.3).
  inputRow.appendChild(transparent);
  const eye = createPickerEyedrop('dmna-stroke-eyedrop', toggleEyedrop);
  inputRow.appendChild(eye);
  eyedropButton = eye;
  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'dmna-stroke-hex';
  input.placeholder = '#RRGGBB';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.maxLength = 7;
  input.addEventListener('input', refreshApplyState);
  input.addEventListener('keydown', e => {
    // e.isComposing: see ruby-popover.ts for the IME-leak rationale.
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      e.stopPropagation();
      handleHexApply();
    }
  });
  inputRow.appendChild(input);

  const apply = document.createElement('button');
  apply.type = 'button';
  apply.id = 'dmna-stroke-apply';
  apply.textContent = '✔';
  apply.setAttribute('aria-label', 'Apply HEX stroke color');
  apply.disabled = true;
  apply.addEventListener('mousedown', e => e.preventDefault());
  apply.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    handleHexApply();
  });
  inputRow.appendChild(apply);
  modal.appendChild(inputRow);

  // Advanced toggle (text link) + collapsible advanced section.
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'dmna-stroke-advanced-toggle';
  toggle.addEventListener('mousedown', e => e.preventDefault());
  toggle.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    setAdvancedOpen(!isAdvancedOpen);
  });
  modal.appendChild(toggle);

  const advanced = document.createElement('div');
  advanced.id = 'dmna-stroke-advanced';

  // Thickness row.
  const thicknessRow = document.createElement('div');
  thicknessRow.className = 'dmna-stroke-advanced-row';
  const thicknessLabel = document.createElement('span');
  thicknessLabel.className = 'dmna-stroke-advanced-label';
  thicknessLabel.textContent = 'Thickness';
  thicknessRow.appendChild(thicknessLabel);
  const thicknessGroup = document.createElement('div');
  thicknessGroup.className = 'dmna-stroke-thickness-group';
  for (const t of THICKNESS_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dmna-stroke-thickness-btn';
    btn.textContent = `${t}px`;
    btn.dataset.thickness = String(t);
    btn.addEventListener('mousedown', e => e.preventDefault());
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      setThickness(t);
      onShapeChanged();
    });
    thicknessButtons.set(t, btn);
    thicknessGroup.appendChild(btn);
  }
  thicknessRow.appendChild(thicknessGroup);
  advanced.appendChild(thicknessRow);

  // Sides row (top / right / bottom / left checkboxes).
  const sidesRow = document.createElement('div');
  sidesRow.className = 'dmna-stroke-advanced-row';
  const sidesLabel = document.createElement('span');
  sidesLabel.className = 'dmna-stroke-advanced-label';
  sidesLabel.textContent = 'Sides';
  sidesRow.appendChild(sidesLabel);
  const sidesGroup = document.createElement('div');
  sidesGroup.className = 'dmna-stroke-sides-group';
  for (const side of SIDES) {
    const lbl = document.createElement('label');
    lbl.className = 'dmna-stroke-side-label';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.dataset.side = side;
    cb.addEventListener('mousedown', e => e.preventDefault());
    cb.addEventListener('change', () => {
      setThickness(selectedThickness);
      onShapeChanged();
    });
    sideCheckboxes.set(side, cb);
    lbl.appendChild(cb);
    const txt = document.createElement('span');
    txt.textContent = side;
    lbl.appendChild(txt);
    sidesGroup.appendChild(lbl);
  }
  sidesRow.appendChild(sidesGroup);
  advanced.appendChild(sidesRow);
  const custom = document.createElement('div');
  custom.className = 'dmna-stroke-custom';
  custom.textContent = 'Custom stroke — kept unless you change it here';
  custom.hidden = true;
  advanced.appendChild(custom);
  customNote = custom;

  modal.appendChild(advanced);

  host.appendChild(overlay);
  host.appendChild(modal);

  overlayElement = overlay;
  modalElement = modal;
  hexInput = input;
  applyButton = apply;
  advancedSection = advanced;
  advancedToggle = toggle;

  setThickness(1);
  setAdvancedOpen(false);

  // See color-picker.ts for the listenDocumentTap rationale.
  listenDocumentTap(onOutsideTap);
  document.addEventListener('click', onOutsideClick, true);
}

/**
 * Open the stroke picker on `current`, the selection's stroke (`null`
 * for none). `onConfirm` receives the pick (`null` on Remove), and
 * `onPreview` the live writes of a thickness or side (`null`: no side
 * left), the picker staying open. The synchronous
 * `hexInput.focus()` keeps the iOS Safari keyboard up across the
 * triggering click handler.
 */
export function showStrokePicker(
  onConfirm: (pick: StrokePick | null) => void,
  current: StrokeShape | null = null,
  onPreview: ((pick: StrokePick | null) => void) | null = null,
): void {
  hideColorPicker();
  hideLinkPopover();
  hideRubyPopover();
  createStrokePicker();
  if (!modalElement || !overlayElement || !hexInput) return;
  resetState();
  if (customNote) {
    customNote.hidden = true;
  }
  if (current) {
    fillFrom(current);
  }
  if (eyedropButton) {
    eyedropButton.disabled = !canEyedropImage();
  }
  onConfirmCallback = onConfirm;
  onPreviewCallback = onPreview;
  overlayElement.classList.add('show');
  modalElement.classList.add('show');
  isShown = true;
  // Opened on a stroke Advanced shows: its thickness and sides are what
  // was filled in, and in a short popover they sit below the fold.
  modalElement.scrollTop = isAdvancedOpen ? modalElement.scrollHeight : 0;
  hexInput.focus({preventScroll: true});
  // A typed color replaces the one filled in.
  hexInput.select();
}

export function isStrokePickerShown(): boolean {
  return isShown;
}

function toggleEyedrop(): void {
  if (eyedropWaiting) {
    endImageEyedrop();
    return;
  }
  if (!eyedropButton || !hexInput) return;
  eyedropWaiting = startPickerEyedrop({
    button: eyedropButton,
    hex: hexInput,
    isOpen: () => isShown,
    onFilled: refreshApplyState,
    onEnd: () => {
      eyedropWaiting = false;
    },
  });
}
