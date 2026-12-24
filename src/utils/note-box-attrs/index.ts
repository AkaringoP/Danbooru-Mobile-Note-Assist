/**
 * The box settings of an embedded note (Layer 1 — pure).
 *
 * On a post with embedded notes, Danbooru copies five properties of
 * the first `.note-box-attributes` element in a note body onto the
 * note's box, and its first `level-N` class (`notes.js`
 * `copy_style_attributes`). These helpers read and change that element
 * where the controls work — in the body text — and leave the rest of
 * the body as written. Tags are read with `scanTags`, one linear pass
 * per call.
 *
 * The parts (v6.1, Task 7.5-c): `element` finds the element and
 * rewrites an open tag, `border-radius` parses and writes corner radii,
 * `box-settings` reads and compares what Danbooru copies, `box-patch`
 * writes it, `whole-note-style` reads and writes the style of the `div`
 * that holds all of the text (`text-holders` finds it and adds up the
 * elements around the text, Task 7.47; `text-transform` is its mirror,
 * stretch and slant, `text-spacing` writes its letter spacing and line
 * height, `text-wrapper` writes on it, Task 7.63), `note-text-shadow`
 * the shadow part of its `text-shadow`, `feather` the box's soft edge
 * (v6.3) and `gradient` its gradient (v6.4). Import from here, not from
 * a part.
 */

export type {BoxProperty, BoxAttrsElement} from './element';
export {
  BOX_ATTRS_CLASS,
  MAX_BOX_LEVEL,
  BOX_PROPERTIES,
  findBoxAttrs,
  isBoxAddedOnly,
} from './element';
export type {RadiusUnit, RadiusLength, CornerRadii} from './border-radius';
export {parseBorderRadius, formatBorderRadius} from './border-radius';
export type {
  BoxSettings,
  Rotation,
  BoxPlace,
  BoxPosition,
} from './box-settings';
export {
  PAGE_BACKGROUND,
  isPageBackground,
  readBoxSettings,
  readRotation,
  readBoxPosition,
  hasBoxSettings,
  boxSettingsDiffer,
} from './box-settings';
export type {BoxPatch, MirrorAxis} from './box-patch';
export {boxPositionPatch, mirrorBoxPatch, patchBoxAttrs} from './box-patch';
export type {TextFlip, TextStretch, TextTransform} from './text-transform';
export {readTextTransform, textTransform} from './text-transform';
export type {WholeNoteStyle, WholeNotePatch} from './whole-note-style';
export {
  THEME_TEXT_COLOR,
  isThemeTextColor,
  addThemeTextColor,
  removeThemeTextColor,
  blankNoteCaret,
  readWholeNoteStyle,
  patchWholeNoteStyle,
} from './whole-note-style';
export {fontSizePercent} from './text-holders';
export type {FeatherBlock} from './feather';
export {featherBlock, patchFeather, readFeather} from './feather';
export type {
  BoxGradient,
  GradientBlock,
  GradientStep,
  GradientToward,
} from './gradient';
export {
  gradientBlock,
  gradientImage,
  patchGradient,
  readGradient,
  sameGradient,
} from './gradient';
export type {NoteTextShadow} from './note-text-shadow';
export {
  readTextShadow,
  textShadowFitsNote,
  textShadowHidden,
  patchTextShadow,
  textShadowAt,
} from './note-text-shadow';
