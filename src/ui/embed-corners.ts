/**
 * Embed view: the Box tab's Corners row (Layer 3 — ui, v6.0, TASK
 * 3.2, D11, D22).
 *
 * Left, a fixed 120 × 140 frame with the box drawn in it (the note's
 * shape within limits, its corners as they are) and nine picks: a
 * corner each at the corners, the two corners of a side on each side,
 * all four in the middle. A pick picks its corners alone; the middle,
 * or the lone pick pressed again, picks all four.
 * Right, the Horizontal and Vertical sliders and the link toggle.
 * Every corner is picked when a note opens, and the link is on unless
 * a corner of the note is an oval. After that the picks and the link
 * are separate: only its own button changes the link, and it changes
 * no pick.
 *
 * While a slider moves only the image changes (`setPreviewPatch`);
 * on release the text is written once, through the popover's `write`
 * (one ↶ step). Sliders carry no numbers: see `utils/corner-radius`
 * for what they mean and the units they write. A radius the controls
 * can't read (`calc()` and the like) turns the row off and is kept.
 */

import {Note} from '../types';
import {getActiveNoteId, notes} from '../state/notes-store';
import {
  CORNERS,
  Corner,
  RadiusMetrics,
  SliderPair,
  cornerFromSliders,
  cornersPx,
  drawingRadius,
  isRound,
  setCorners,
  sliderPositions,
} from '../utils/corner-radius';
import {
  CornerRadii,
  formatBorderRadius,
  parseBorderRadius,
  patchBoxAttrs,
  readBoxSettings,
} from '../utils/note-box-attrs';
import {readRadiusMetrics} from './embed-layer';
import {setPreviewPatch} from './embed-preview';
import {getEmbedRow} from './popover-tabs';
import {SlideTracker, listenForSlide} from './slider-row';

type Pick = 'tl' | 't' | 'tr' | 'r' | 'br' | 'b' | 'bl' | 'l' | 'all';

/** The picks, in reading order, and the corners each one stands for. */
const PICKS: readonly {pick: Pick; corners: Corner[]; label: string}[] = [
  {pick: 'tl', corners: [0], label: 'Top left corner'},
  {pick: 't', corners: [0, 1], label: 'Top corners'},
  {pick: 'tr', corners: [1], label: 'Top right corner'},
  {pick: 'l', corners: [3, 0], label: 'Left corners'},
  {pick: 'all', corners: [0, 1, 2, 3], label: 'All corners'},
  {pick: 'r', corners: [1, 2], label: 'Right corners'},
  {pick: 'bl', corners: [3], label: 'Bottom left corner'},
  {pick: 'b', corners: [2, 3], label: 'Bottom corners'},
  {pick: 'br', corners: [2], label: 'Bottom right corner'},
];

/** The drawing's largest size and its shortest side (px). */
const DRAW_MAX_W = 76;
const DRAW_MAX_H = 96;
const DRAW_MIN = 52;
/** The middle pick's reach past its drawing: up to the side picks'. */
const ALL_REACH_MAX = 12;
const ALL_REACH_MIN = 4;
const ALL_REACH_CLEAR = 20;

const SVG_NS = 'http://www.w3.org/2000/svg';

interface RowElements {
  pane: HTMLElement;
  shape: HTMLElement;
  picks: Map<Pick, HTMLButtonElement>;
  h: HTMLInputElement;
  v: HTMLInputElement;
  link: HTMLButtonElement;
  custom: HTMLElement;
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;
let selected = new Set<Corner>(CORNERS);
let linked = true;
/** A note just opened: its corners set the link at the next draw. */
let linkFromNote = true;
/** The note a slider is moving for (its preview shows the override). */
const slide = new SlideTracker(id => setPreviewPatch(id, null));

/**
 * Builds the row in `pane`. `write` replaces the active note's text as
 * one undo step and returns whether it did.
 */
export function createCornersRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
): void {
  writeText = write;

  const frame = document.createElement('div');
  frame.className = 'dmna-corner-frame';
  const shape = document.createElement('div');
  shape.className = 'dmna-corner-shape';
  shape.setAttribute('aria-hidden', 'true');
  frame.appendChild(shape);
  const picks = new Map<Pick, HTMLButtonElement>();
  for (const {pick, label} of PICKS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dmna-corner-pick';
    b.dataset.pick = pick;
    b.setAttribute('aria-label', label);
    b.title = label;
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      onPick(pick);
    });
    frame.appendChild(b);
    picks.set(pick, b);
  }
  pane.appendChild(frame);

  const controls = document.createElement('div');
  controls.className = 'dmna-corner-controls';
  const h = slider('h', 'Horizontal');
  const v = slider('v', 'Vertical');
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'dmna-corner-link';
  link.setAttribute('aria-label', 'Link horizontal and vertical');
  link.title = 'Linked: round corners. Unlinked: oval corners';
  link.appendChild(createLinkIcon());
  link.addEventListener('mousedown', e => e.preventDefault());
  link.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    linked = !linked;
    linkFromNote = false;
    render();
  });
  const custom = document.createElement('div');
  custom.className = 'dmna-corner-custom';
  custom.textContent = 'Custom corners — edit them in the text';
  custom.hidden = true;
  controls.append(h.label, h.input, v.label, v.input, link, custom);
  pane.appendChild(controls);

  els = {pane, shape, picks, h: h.input, v: v.input, link, custom};
}

function slider(
  axis: 'h' | 'v',
  name: string,
): {label: HTMLElement; input: HTMLInputElement} {
  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'dmna-corner-slider';
  input.dataset.axis = axis;
  input.min = '0';
  input.max = '100';
  input.step = '1';
  input.setAttribute('aria-label', `${name} radius`);
  // A thumb let go where it started gets no `change`: without the
  // release the preview kept the slider's corners over what came next.
  listenForSlide(input, {onSlide: () => onSlide(axis), onRelease});
  const label = document.createElement('span');
  label.className = 'dmna-corner-label';
  label.dataset.axis = axis;
  label.textContent = name;
  return {label, input};
}

/**
 * Shows the active note's corners. `noteChanged` picks every corner
 * again. The row reads the preview box's layout, so it draws only
 * while it is the open row (the popover refreshes on a row change).
 */
export function refreshCornersRow(noteChanged: boolean): void {
  if (noteChanged) {
    slide.cancel();
    selected = new Set(CORNERS);
    linkFromNote = true;
  }
  render();
}

function render(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || !id || getEmbedRow() !== 'corners') {
    return;
  }
  const {declared, radii} = readRadii(note);
  const custom = declared !== null && radii === null;
  const m = readRadiusMetrics(id);
  const off = note.isDeleted || custom || !m;

  for (const {pick, corners} of PICKS) {
    const b = els.picks.get(pick)!;
    const on = corners.every(c => selected.has(c));
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    b.disabled = off;
  }
  els.link.disabled = off;
  els.h.disabled = els.v.disabled = off;
  els.custom.hidden = !custom;

  if (!m) {
    return;
  }
  const px = cornersPx(radii, m);
  const picked = CORNERS.filter(c => selected.has(c));
  if (linkFromNote) {
    linked = CORNERS.every(c => isRound(px[c]));
    linkFromNote = false;
  }
  els.link.classList.toggle('is-on', linked);
  els.link.setAttribute('aria-pressed', String(linked));
  const positions = picked.map(c => sliderPositions(px[c], linked, m));
  const first = positions[0] ?? {h: 0, v: 0};
  const mixed = positions.some(p => p.h !== first.h || p.v !== first.v);
  els.h.value = String(first.h);
  els.v.value = String(first.v);
  els.h.classList.toggle('is-mixed', mixed);
  els.v.classList.toggle('is-mixed', mixed);
  drawShape(px, m);
}

/** The radius the note declares, and its eight values if readable. */
function readRadii(note: Note): {
  declared: string | null;
  radii: CornerRadii | null;
} {
  const declared =
    readBoxSettings(note.current.text).values['border-radius'] ?? null;
  return {declared, radii: declared ? parseBorderRadius(declared) : null};
}

function drawShape(px: ReturnType<typeof cornersPx>, m: RadiusMetrics): void {
  if (!els) {
    return;
  }
  const aspect = m.width / m.height;
  const w =
    aspect >= DRAW_MAX_W / DRAW_MAX_H
      ? DRAW_MAX_W
      : Math.max(DRAW_MIN, DRAW_MAX_H * aspect);
  const h =
    aspect >= DRAW_MAX_W / DRAW_MAX_H
      ? Math.max(DRAW_MIN, DRAW_MAX_W / aspect)
      : DRAW_MAX_H;
  els.shape.style.width = `${w}px`;
  els.shape.style.height = `${h}px`;
  // The picks stand around the box as drawn (STYLES).
  const frame = els.shape.parentElement!.style;
  frame.setProperty('--dmna-corner-hw', `${w / 2}px`);
  frame.setProperty('--dmna-corner-hh', `${h / 2}px`);
  const reach = Math.min(w, h) / 2 - ALL_REACH_CLEAR;
  frame.setProperty(
    '--dmna-corner-reach',
    `${Math.max(ALL_REACH_MIN, Math.min(ALL_REACH_MAX, reach))}px`,
  );
  els.shape.style.setProperty('border-radius', drawingRadius(px, m, w, h));
}

/**
 * Picking corners (Task 7.13). With every corner picked, a pick picks
 * its corners alone. Otherwise picks add up: a pick whose corners are
 * all picked takes them out, any other adds them, and four picked is
 * every corner again. A pick that would leave none, and the middle,
 * pick every corner, so the sliders always have a corner to act on.
 */
function onPick(pick: Pick): void {
  const corners = PICKS.find(p => p.pick === pick)!.corners;
  let next: Set<Corner>;
  if (pick === 'all') {
    next = new Set(CORNERS);
  } else if (selected.size === CORNERS.length) {
    next = new Set(corners);
  } else if (corners.every(c => selected.has(c))) {
    next = new Set([...selected].filter(c => !corners.includes(c)));
  } else {
    next = new Set([...selected, ...corners]);
  }
  selected = next.size === 0 ? new Set(CORNERS) : next;
  render();
}

/**
 * The radius the sliders stand for, applied to the picked corners of
 * the note's current one; `null` when every corner ends up square. A
 * corner already at the sliders' position keeps its value as written:
 * the sliders move in whole steps, so rewriting it would round it.
 */
function slidRadius(note: Note, m: RadiusMetrics): CornerRadii | null {
  const pair: SliderPair = {h: Number(els!.h.value), v: Number(els!.v.value)};
  const radii = readRadii(note).radii;
  const px = cornersPx(radii, m);
  const moved = new Set(
    [...selected].filter(c => {
      const at = sliderPositions(px[c], linked, m);
      return at.h !== pair.h || at.v !== pair.v;
    }),
  );
  return setCorners(radii, moved, cornerFromSliders(pair, linked, m));
}

function onSlide(axis: 'h' | 'v'): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  const m = id ? readRadiusMetrics(id) : null;
  if (!els || !id || !note || !m) {
    return;
  }
  if (linked) {
    (axis === 'h' ? els.v : els.h).value = (axis === 'h' ? els.h : els.v).value;
  }
  els.h.classList.remove('is-mixed');
  els.v.classList.remove('is-mixed');
  const radii = slidRadius(note, m);
  slide.moved(id);
  setPreviewPatch(id, {borderRadius: radii ? formatBorderRadius(radii) : null});
  drawShape(cornersPx(radii, m), m);
}

function onRelease(cancelled = false): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  const m = id ? readRadiusMetrics(id) : null;
  // A release with no move of its own (the popover closed or moved on
  // mid-drag) writes nothing; nor does a drag the browser took over.
  const slid = slide.end() === true && !cancelled;
  if (!slid || !els || !id || !note || note.isDeleted || !m || !writeText) {
    render();
    return;
  }
  const radii = slidRadius(note, m);
  const text = note.current.text;
  const next = patchBoxAttrs(text, {
    borderRadius: radii ? formatBorderRadius(radii) : null,
  });
  if (next === text || !writeText(next)) {
    render();
  }
}

/** The popover closed mid-drag: the image goes back to the text. */
export function cancelCornersMove(): void {
  slide.cancel();
}

/** Two chain links, slanted. */
function createLinkIcon(): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({
    class: 'dmna-corner-link-icon',
    viewBox: '0 0 24 24',
    width: '20',
    height: '20',
    'aria-hidden': 'true',
    focusable: 'false',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
  })) {
    svg.setAttribute(k, v);
  }
  for (const d of [
    'M10 14 L14 10',
    'M8.5 11.5 L6.4 13.6 A3 3 0 0 0 10.4 17.6 L12.5 15.5',
    'M15.5 12.5 L17.6 10.4 A3 3 0 0 0 13.6 6.4 L11.5 8.5',
  ]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}
