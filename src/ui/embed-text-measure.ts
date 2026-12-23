/**
 * What the Size & align row's stepper and slider set (Layer 3 — ui,
 * v6.8, Task 7.61): the font size, how far the letters are stretched up
 * and down, the space between them and the height of a line. All four
 * are shown in percent of the letters' size.
 *
 * Only the size can act on a selection; the other three belong to the
 * note as a whole, like the alignment. `normal` takes the declaration
 * out: it is what Danbooru draws without one.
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
  SPACING_INPUT_MAX,
  SPACING_INPUT_MIN,
  SPACING_SLIDER_MAX,
  SPACING_SLIDER_MIN,
  SPACING_SLIDER_STEP,
  SPACING_SNAP_POINTS,
  SPACING_SNAP_REACH,
} from '../config';
import {WholeNotePatch, WholeNoteStyle} from '../utils/note-box-attrs';

export type MeasureId = 'size' | 'height' | 'spacing' | 'line';

export interface Measure {
  id: MeasureId;
  /** On its button. */
  label: string;
  /** In titles and for screen readers. */
  name: string;
  slider: {min: number; max: number; step: number};
  field: {min: number; max: number};
  snap: {points: readonly number[]; reach: number};
  /** What the slider shows for a value that can't be told, and writes as none. */
  normal: number;
  /** In percent; `null` when it can't be worked out from the text. */
  read: (whole: WholeNoteStyle) => number | null;
  /** The change that sets it for the whole note. */
  patch: (percent: number) => WholeNotePatch;
}

const inPercent = (factor: number): number => Math.round(factor * 1000) / 10;

export const MEASURES: readonly Measure[] = [
  {
    id: 'size',
    label: 'Size',
    name: 'Font size',
    slider: {
      min: FONT_SLIDER_MIN,
      max: FONT_SLIDER_MAX,
      step: FONT_SLIDER_STEP,
    },
    field: {min: FONT_INPUT_MIN, max: FONT_INPUT_MAX},
    snap: {points: FONT_SNAP_POINTS, reach: FONT_SNAP_REACH},
    normal: 100,
    read: whole => whole.fontPercent,
    patch: percent => ({fontSize: percent === 100 ? null : `${percent}%`}),
  },
  {
    id: 'height',
    label: 'Height',
    name: 'Letter height',
    slider: {
      min: FONT_SLIDER_MIN,
      max: FONT_SLIDER_MAX,
      step: FONT_SLIDER_STEP,
    },
    field: {min: FONT_INPUT_MIN, max: FONT_INPUT_MAX},
    snap: {points: FONT_SNAP_POINTS, reach: FONT_SNAP_REACH},
    normal: 100,
    read: whole =>
      whole.flip === undefined || whole.innerTransform
        ? null
        : inPercent(whole.stretch.y),
    patch: percent => ({stretchY: percent / 100}),
  },
  {
    id: 'spacing',
    label: 'Spacing',
    name: 'Letter spacing',
    slider: {
      min: SPACING_SLIDER_MIN,
      max: SPACING_SLIDER_MAX,
      step: SPACING_SLIDER_STEP,
    },
    field: {min: SPACING_INPUT_MIN, max: SPACING_INPUT_MAX},
    snap: {points: SPACING_SNAP_POINTS, reach: SPACING_SNAP_REACH},
    normal: 0,
    read: whole =>
      whole.letterSpacing === undefined ? null : inPercent(whole.letterSpacing),
    patch: percent => ({letterSpacing: percent / 100}),
  },
  {
    id: 'line',
    label: 'Line',
    name: 'Line height',
    slider: {
      min: LINE_HEIGHT_SLIDER_MIN,
      max: LINE_HEIGHT_SLIDER_MAX,
      step: LINE_HEIGHT_SLIDER_STEP,
    },
    field: {min: LINE_HEIGHT_INPUT_MIN, max: LINE_HEIGHT_INPUT_MAX},
    snap: {points: LINE_HEIGHT_SNAP_POINTS, reach: LINE_HEIGHT_SNAP_REACH},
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
];
