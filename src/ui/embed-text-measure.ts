/**
 * What the lines of the Text tab's Size and Shape rows set (Layer 3 —
 * ui, v6.8, Task 7.61): the font size, how far the letters are stretched up
 * and down, the space between them and the height of a line, all in
 * percent of the letters' size, and the angle the lines are slanted by
 * (v6.9, Task 7.62), in degrees.
 *
 * Only the size can act on a selection; the others belong to the note
 * as a whole, like the alignment. `normal` takes the declaration out:
 * it is what Danbooru draws without one.
 */

import {
  FONT_INPUT_MAX,
  FONT_INPUT_MIN,
  FONT_SLIDER_MAX,
  FONT_SLIDER_MIN,
  FONT_SLIDER_STEP,
  FONT_SNAP_POINTS,
  FONT_SNAP_REACH,
  LINE_HEIGHT_INPUT_MAX,
  LINE_HEIGHT_INPUT_MIN,
  LINE_HEIGHT_NORMAL,
  LINE_HEIGHT_SLIDER_MAX,
  LINE_HEIGHT_SLIDER_MIN,
  LINE_HEIGHT_SLIDER_STEP,
  LINE_HEIGHT_SNAP_POINTS,
  LINE_HEIGHT_SNAP_REACH,
  SLANT_INPUT_MAX,
  SLANT_SLIDER_MAX,
  SLANT_SLIDER_STEP,
  SLANT_SNAP_POINTS,
  SLANT_SNAP_REACH,
  SPACING_INPUT_MAX,
  SPACING_INPUT_MIN,
  SPACING_SLIDER_MAX,
  SPACING_SLIDER_MIN,
  SPACING_SLIDER_STEP,
  SPACING_SNAP_POINTS,
  SPACING_SNAP_REACH,
} from '../config';
import {WholeNotePatch, WholeNoteStyle} from '../utils/note-box-attrs';

export type MeasureId = 'size' | 'height' | 'spacing' | 'line' | 'slant';

export type MeasureRow = 'size' | 'shape';

export interface Measure {
  id: MeasureId;
  /** The Text tab row its line is in. */
  row: MeasureRow;
  /** Before its slider. */
  label: string;
  /** In titles and for screen readers. */
  name: string;
  slider: {min: number; max: number; step: number};
  field: {min: number; max: number};
  snap: {points: readonly number[]; reach: number};
  /** After the number, and its name for screen readers. */
  unit: {sign: string; name: string};
  /** What the slider shows for a value that can't be told, and writes as none. */
  normal: number;
  /** In `unit`; `null` when it can't be worked out from the text. */
  read: (whole: WholeNoteStyle) => number | null;
  /** The change that sets it for the whole note. */
  patch: (value: number) => WholeNotePatch;
}

const PERCENT = {sign: '%', name: 'percent'};

const inPercent = (factor: number): number => Math.round(factor * 1000) / 10;

export const MEASURES: readonly Measure[] = [
  {
    id: 'size',
    row: 'size',
    label: 'Size',
    name: 'Font size',
    slider: {
      min: FONT_SLIDER_MIN,
      max: FONT_SLIDER_MAX,
      step: FONT_SLIDER_STEP,
    },
    field: {min: FONT_INPUT_MIN, max: FONT_INPUT_MAX},
    snap: {points: FONT_SNAP_POINTS, reach: FONT_SNAP_REACH},
    unit: PERCENT,
    normal: 100,
    read: whole => whole.fontPercent,
    patch: percent => ({fontSize: percent === 100 ? null : `${percent}%`}),
  },
  {
    id: 'height',
    row: 'shape',
    label: 'Height',
    name: 'Letter height',
    slider: {
      min: FONT_SLIDER_MIN,
      max: FONT_SLIDER_MAX,
      step: FONT_SLIDER_STEP,
    },
    field: {min: FONT_INPUT_MIN, max: FONT_INPUT_MAX},
    snap: {points: FONT_SNAP_POINTS, reach: FONT_SNAP_REACH},
    unit: PERCENT,
    normal: 100,
    read: whole =>
      whole.flip === undefined || whole.innerTransform
        ? null
        : inPercent(whole.stretch.y),
    patch: percent => ({stretchY: percent / 100}),
  },
  {
    id: 'spacing',
    row: 'size',
    label: 'Spacing',
    name: 'Letter spacing',
    slider: {
      min: SPACING_SLIDER_MIN,
      max: SPACING_SLIDER_MAX,
      step: SPACING_SLIDER_STEP,
    },
    field: {min: SPACING_INPUT_MIN, max: SPACING_INPUT_MAX},
    snap: {points: SPACING_SNAP_POINTS, reach: SPACING_SNAP_REACH},
    unit: PERCENT,
    normal: 0,
    read: whole =>
      whole.letterSpacing === undefined ? null : inPercent(whole.letterSpacing),
    patch: percent => ({letterSpacing: percent / 100}),
  },
  {
    id: 'line',
    row: 'size',
    label: 'Line',
    name: 'Line height',
    slider: {
      min: LINE_HEIGHT_SLIDER_MIN,
      max: LINE_HEIGHT_SLIDER_MAX,
      step: LINE_HEIGHT_SLIDER_STEP,
    },
    field: {min: LINE_HEIGHT_INPUT_MIN, max: LINE_HEIGHT_INPUT_MAX},
    snap: {points: LINE_HEIGHT_SNAP_POINTS, reach: LINE_HEIGHT_SNAP_REACH},
    unit: PERCENT,
    normal: LINE_HEIGHT_NORMAL,
    read: whole =>
      whole.lineHeight === undefined
        ? null
        : whole.lineHeight === null
          ? LINE_HEIGHT_NORMAL
          : inPercent(whole.lineHeight),
    patch: percent => ({
      lineHeight: percent === LINE_HEIGHT_NORMAL ? null : percent / 100,
    }),
  },
  {
    id: 'slant',
    row: 'shape',
    label: 'Slant',
    name: 'Slant',
    slider: {
      min: -SLANT_SLIDER_MAX,
      max: SLANT_SLIDER_MAX,
      step: SLANT_SLIDER_STEP,
    },
    field: {min: -SLANT_INPUT_MAX, max: SLANT_INPUT_MAX},
    snap: {points: SLANT_SNAP_POINTS, reach: SLANT_SNAP_REACH},
    unit: {sign: '°', name: 'degrees'},
    normal: 0,
    read: whole =>
      whole.flip === undefined || whole.innerTransform ? null : whole.slant,
    patch: degrees => ({slant: degrees}),
  },
];
