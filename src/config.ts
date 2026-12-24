import {APP_VERSION} from './version';

/** Display name shown in the popover footer credit line. */
export const SCRIPT_NAME = 'MobileNoteAssist';

/**
 * Version string shown in the popover footer. Re-exports APP_VERSION
 * from version.ts so vite-plugin-monkey's @version header and the
 * runtime credit line are single-sourced.
 */
export const SCRIPT_VERSION = APP_VERSION;

/**
 * Deadline (ms) for every Danbooru request, covering both the response
 * and the body read. Without it a stalled request kept the ⏳ send lock
 * up forever (v5.1).
 */
export const REQUEST_TIMEOUT_MS = 20_000;

/**
 * Danbooru's note body limit (`Note`: `validates :body, length:
 * {maximum: 5000}`), checked after its whitespace normalization — see
 * `utils/note-body.serverNoteBodyLength`.
 */
export const NOTE_BODY_MAX_LENGTH = 5000;

/**
 * Spacing (ms) between the starts of two Embed preview requests:
 * Danbooru refills the notes#preview bucket at 2 a second (burst 60),
 * so a queue that never goes faster never drains it (TASK 3.4, D4).
 */
export const PREVIEW_MIN_INTERVAL_MS = 500;

/**
 * How long Embed previews stop after a 429. Danbooru's answer is
 * "Wait a minute and try again", and a client that keeps asking only
 * drives its bucket further down.
 */
export const PREVIEW_RATE_LIMIT_PAUSE_MS = 60_000;

/**
 * Typing pause (ms) after which the Embed preview asks for the new
 * text (D4). Aa buttons and Commit ask at once.
 */
export const PREVIEW_DEBOUNCE_MS = 500;

/** Bodies whose `/notes/preview.json` answer is kept for reuse. */
export const PREVIEW_CACHE_MAX = 200;

/**
 * How long after a preview request failed without a refusal (network,
 * timeout, 5xx) the note's text is asked about once more. One retry a
 * text: a server that keeps failing is not asked in a loop.
 */
export const PREVIEW_RETRY_MS = 5000;

/** Key for local storage button vertical position. */
export const POS_KEY = 'dmna_btn_margin_y';

/** Key for local storage button horizontal position. */
export const POS_X_KEY = 'dmna_btn_margin_x';

/** Legacy v2.x localStorage key, removed once on upgrade. */
export const LEGACY_STATE_KEY = 'dmna_enabled';

/** Duration in ms to trigger long-press actions. (v3.1.1 was 1500ms.) */
export const LONG_PRESS_DURATION = 1000;

/** Max gap between two taps to be treated as a double-tap. */
export const DOUBLE_TAP_THRESHOLD_MS = 300;

/** Floating button size in pixels. */
export const BTN_SIZE = 40;

/** Default horizontal margin (from right edge) for the floating button. */
export const DEFAULT_BTN_MARGIN_X = 20;

/** Default vertical margin (from bottom edge) for the floating button. */
export const DEFAULT_BTN_MARGIN_Y = 80;

/**
 * Toast texts shown from more than one module. Wording rules for all
 * toasts: warnings and errors start with the warning sign, success
 * with a check mark, info with nothing; "what happened — what to do",
 * no final period, short enough for one line on a phone where it can be.
 */
export const MSG_IMAGE_INFO_FAILED = "⚠️ Couldn't load image info — try again";
export const MSG_NOTES_LOADING = 'Loading notes — tap again in a moment';
export const MSG_NATIVE_UI_ACTIVE =
  "Danbooru's native note UI is active — close it first";

/** Gap between the toast and the viewport edge it sits at. */
export const TOAST_MARGIN = 20;

/**
 * Default new-box size as a fraction of the shorter
 * rendered image dimension. v2.6 carry-over.
 */
export const INITIAL_SIZE_RATIO = 0.1;

/** Upper clamp for the default new-box display size (px). */
export const MAX_INITIAL_SIZE = 150;

/**
 * Minimum hypot distance (px) between mousedown and
 * mouseup on the image to count as a "drag-to-create" rather than a
 * click. Phase 3 Wave 3 (drag/resize) wires PC-only drag-to-create.
 */
export const DRAG_THRESHOLD_PX = 5;

/**
 * A mouse-like primary pointer (v6.1 Task 7.11): the selected box shows
 * eight small resize handles instead of the four touch zones. The CSS
 * in `styles/boxes` uses the same query.
 */
export const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';

/**
 * A touch tap on the image this close to a box (on-screen px, so it
 * shrinks in image terms as the user zooms in) selects that box
 * instead of creating a new one. Boxes can be ~10 px wide, far below
 * what a fingertip can hit. The create hint left at the tap point
 * keeps "I did mean a new box" one more tap away.
 */
export const NEAR_BOX_TAP_RADIUS = 24;

/**
 * When the two nearest boxes in that radius are within this many
 * on-screen px of each other in distance from the tap, the tap is
 * ambiguous: `ui/note-chooser` lists the nearby notes instead of the
 * nearest one being selected. A fingertip can't be trusted to tell
 * 9 px from 11 px.
 */
export const NEAR_BOX_AMBIGUITY_PX = 8;

/** Most notes the chooser lists (the nearest ones). */
export const NOTE_CHOOSER_MAX_ITEMS = 6;

/**
 * Note box border in page px, drawn outside the note's rectangle like
 * Danbooru's own `div.note-box` (content-box, 1px). Shared by the CSS
 * and by hit-testing, which measures from the visible box.
 */
export const NOTE_BOX_BORDER_PX = 1;

/**
 * Windows of other scripts that cover the page: while one is on the
 * page the floating button hides, as it does for Danbooru's own note
 * tool. `.pfp-overlay` is the backdrop of every window of Danbooru
 * Personal Favorite Pages (its quick panel and dialogs), a direct
 * child of <body> at z-index 10000 — below the button, which would
 * otherwise sit on top of the panel's own controls.
 */
export const PAGE_OVERLAY_SELECTOR = '.pfp-overlay';

/**
 * Stacking of everything that sits on the image, kept inside the range
 * of Danbooru's own notes (div.note-box 100, hovered 200, #note-preview
 * 250). Whatever covers native notes — a dialog, another script's
 * panel — then covers these too. At 9990 and up the boxes showed
 * through such panels. Boxes take BOX_Z_BASE to BOX_Z_BASE + BOX_Z_STEPS.
 */
export const CREATE_HINT_Z = 99;
/**
 * The Embed preview layer (`ui/embed-layer`) sits inside Danbooru's
 * `.note-container`, whose ancestors make no stacking context, so it
 * competes with the boxes on <body> directly and must stay under all
 * of them, the hint included (TASK 1.6).
 */
export const EMBED_LAYER_Z = 98;
export const BOX_Z_BASE = 100;
export const BOX_Z_STEPS = 98;
export const PICKED_BOX_Z = 199;
export const ACTIVE_BOX_Z = 200;
/**
 * While the eyedropper waits for a tap (v6.0.1), a layer over the image
 * inside `.note-container` takes it, above every box, so a tap inside
 * the note being edited reads the image there instead of reaching the
 * box.
 */
export const EYEDROP_LAYER_Z = 240;
export const DRAG_GHOST_Z = 250;

/**
 * Absolute minimum box width/height in original-image
 * pixels. The display-space floor (`MIN_BOX_SIZE_DISPLAY`) is the
 * binding constraint at most zoom levels; this is just a safety
 * net so we never store an effectively-zero rect.
 */
export const MIN_BOX_SIZE_IMG = 8;

/**
 * Minimum box width/height in DEVICE pixels (on-
 * screen, constant across pinch-zoom levels). The clamp expression
 * `(MIN_BOX_SIZE_DISPLAY / vvScale) / scale` projects this through
 * vv.scale and image-display scale to image px — at vv.scale=1 the
 * CSS-px and device-px values coincide, at higher pinch the CSS-px
 * floor shrinks proportionally so the box's on-screen device-px
 * footprint stays at this constant.
 *
 * Geometric collision threshold: with handles counter-scaled per
 * `updateActiveHandleScales`, the top and bottom touch zones meet
 * at box.height_device = 16 device px (top handle's bottom edge
 * vs SE/SW handle's top edge, which sits 16/vv.scale CSS px above
 * the box's bottom = 16 device px regardless of pinch). 16 is just
 * the no-overlap floor; visually the box still looks like a sliver
 * between the 32-device-px handles. We set the floor to 48 = 1.5×
 * the handle's device-px size, so the box is the visually dominant
 * element of the active-box assembly rather than a thin strip
 * squeezed between the four handles. v3.1.2 used 24 (= collision
 * threshold + 8 px buffer + matched v3.0's CSS-px baseline at
 * vv.scale=1) but user feedback was that 24 device px on a high-
 * DPR phone (~1.5mm) was still dot-like.
 *
 * Pre-3.1.0: 24 CSS px (which became 24 device px at vv=1 but grew
 * to 72 device px at vv=3 — preventing small-feature marking even
 * with pinch zoom). v3.1 introduces device-px semantics: on-screen
 * size stays consistent, but IMAGE-space floor shrinks with pinch
 * (e.g., display:image scale 0.4 → at vv=3, image floor is
 * 48/3/0.4 = 40 image px instead of 120 at vv=1). This is the
 * small-feature-marking workflow: pinch in over a small glyph →
 * resize handles → pinch out, box stays small in image space.
 *
 * `MIN_BOX_SIZE_IMG` is the absolute safety floor in image space.
 */
export const MIN_BOX_SIZE_DISPLAY = 48;

/**
 * Lower clamp for the default new-box size, in on-screen px like the
 * upper clamp (`defaultBoxRectAt` divides the result by the pinch
 * scale). It is the resize floor: a new box smaller than that jumped
 * to it on the first touch of a resize handle (38 → 48 px on a phone),
 * and the create hint showed a box that wasn't the one you'd end up
 * with.
 */
export const MIN_INITIAL_SIZE = MIN_BOX_SIZE_DISPLAY;

/**
 * PC-only drag-to-create threshold in CSS pixels.
 * Distinguishes a deliberate drag-rect from an accidental tiny mouse
 * jitter. Decoupled from `MIN_BOX_SIZE_DISPLAY` (the runtime resize
 * floor) because the create gesture has no pinch-zoom context to
 * scale against — drag-to-create is desktop-only, where vv.scale=1
 * in practice and CSS px ≡ device px. Once a box exists the user
 * can pinch+resize down to MIN_BOX_SIZE_DISPLAY device px.
 */
export const MIN_DRAG_CREATE_SIZE_DISPLAY = 24;

/**
 * Note popover CSS width in display pixels (counter-scaled by
 * visualViewport so the visual width stays constant under pinch).
 *
 * Sized so the 4-button action row (Confirm / Cancel / Delete /
 * History) lands at the same per-cell width as the style sub-
 * popover's 3-button rows (B / I / U). Solving
 *   (note_inner - 3 × 8) / 4 = (style_inner - 2 × 8) / 3
 * with style popover width 260 (style_inner = 240) gives
 * note_inner ≈ 323 → note_width ≈ 343. (v4.2 Phase 4 polish.)
 */
export const POPOVER_WIDTH = 343;

/**
 * Vertical gap (display px) between the active box's
 * bottom edge and the popover's top edge.
 */
export const POPOVER_OFFSET = 12;

/**
 * Min visual padding from the viewport edge when the
 * popover would otherwise clip.
 */
export const POPOVER_VIEWPORT_PADDING = 10;

/**
 * Half-width (px) of the popover's pointer arrow.
 * Used to clamp the arrow's horizontal slide so it never overhangs
 * the popover's rounded corners.
 */
export const POPOVER_ARROW_HALF = 8;

/**
 * Corner radius (px) of the note popover. The arrow slides along the
 * top edge to point at the box but stops this far from either side so
 * it never overhangs a rounded corner.
 */
export const POPOVER_CORNER_RADIUS = 10;

/**
 * Height (px) of the Embed popover's input row (Task 6.32): 30px more
 * than the Edit view's 120 (three 36px side buttons and two 6px gaps,
 * which is where the Edit row gets its height), so a row's controls
 * can be 44px touch targets with room between them, and the side
 * buttons 46px. The same for every tab and row, so switching rows
 * never changes the size.
 */
export const EMBED_INPUT_ROW_HEIGHT = 150;

/**
 * Height (px) of the Embed popover's tab header: 8px more than the
 * Edit header's 19px, which makes the popover 8px taller (D22).
 */
export const EMBED_HEADER_HEIGHT = 27;

/**
 * Danbooru's note background (`--note-body-background`, the same on
 * every site theme): what an embedded box without a color shows.
 */
export const DEFAULT_NOTE_BACKGROUND = '#ffffee';

/**
 * Swatches the Embed Color row shows besides the default one (TASK
 * 3.2): a strip seven wide, scrolled sideways for the rest (v6.3), the
 * default the seventh.
 */
export const COLOR_SWATCH_MAX = 13;

/**
 * Eyedropper (TASK 3.3, point pick since v6.0.1): at most this many
 * samples a side, read without smoothing from the image file.
 */
export const EYEDROP_MAX_SAMPLES = 96;

/**
 * The eyedropper reads a circle this many on-screen px across the
 * tapped spot's radius (Task 7.1), whatever the zoom.
 */
export const EYEDROP_POINT_RADIUS_PX = 3;

/**
 * Two notes overlap for the Order row (v6.0, TASK 3.2 D19) when their
 * rectangles share this much of the smaller one's area — the measure
 * TASK 1.2 counted overlapping notes with (3,717 pairs).
 */
export const LAYER_OVERLAP_MIN_SHARE = 0.05;

/**
 * The Rotate row's slider reaches a half turn either way (Task 6.32;
 * it stopped at ±45°, 98% of rotated notes in TASK 1.2).
 */
export const ROTATE_SLIDER_MAX = 180;
/** The angle the Rotate row's field takes, either way. */
export const ROTATE_INPUT_MAX = 360;
/**
 * Where the Rotate slider's thumb catches (Task 6.32): every 45°, from
 * 5° to either side — about 4 on-screen px of the slider's travel. The
 * angles in between are the stepper's and the field's.
 */
export const ROTATE_SNAP_POINTS: readonly number[] = [
  -180, -135, -90, -45, 0, 45, 90, 135, 180,
];
export const ROTATE_SNAP_REACH = 5;

/**
 * Danbooru keeps a rotated note 2 displayed px from the image's right
 * and bottom edges (`get_min_max_position`), so the narrower the image
 * is drawn, the more image px that is. A rotated note is kept inside
 * the image as if drawn this wide (a small phone), or narrower when it
 * is drawn narrower here, so no phone moves it or marks it out of
 * bounds (TASK 3.6).
 */
export const EMBED_BOUNDS_REF_WIDTH = 320;
export const MSG_ROTATE_TOO_LARGE =
  '⚠️ Box too large to turn that far — make it smaller first';
/** A shadow that doesn't reach past the stroke drawn over it. */
export const MSG_SHADOW_UNDER_STROKE =
  '⚠️ Stroke hides the shadow — raise Distance';
export const MSG_FLIP_SAME = 'Nothing to flip — it looks the same flipped';
export const MSG_FLIP_UNREADABLE =
  '⚠️ Can’t flip this box — its corners or angle are custom';

/**
 * Arc menu radius (px). Shared by createArcMenu and
 * the tag popover positioning so the popover anchors correctly to
 * whatever spot the Confirm item occupies.
 */
export const ARC_RADIUS = 70;

/**
 * Confirm item arc angle (radians, math convention).
 * Used for both menu rendering and tag-popover anchoring.
 */
export const ARC_CONFIRM_THETA = (-100 * Math.PI) / 180;

/** Arc menu Embed item and the floating button in the Embed view. */
export const ICON_EMBED = '🎨';

/**
 * Angle between neighbouring arc items (radians, counter-clockwise on
 * screen): centers ≈ 48 px apart, 10% closer than v6.0's first 45°,
 * an 8 px gap between the 40 px items. Three items end at -181°, inside
 * the button's drag limits (`floating-button`).
 */
export const ARC_STEP_THETA = (-40.5 * Math.PI) / 180;

/** CSS-px width of the tag popover. */
export const TAG_POPOVER_WIDTH = 240;

/**
 * Visual gap (CSS px) between the tag popover's
 * arrow tip and the top edge of the Confirm button.
 */
export const TAG_POPOVER_GAP = 6;

/**
 * The four translation-status tags v3.0 surfaces
 * in the Confirm-time tag popover (Phase 4 D9). Order = display order.
 */
export const TAG_OPTIONS: string[] = [
  'translated',
  'translation_request',
  'check_translation',
  'partially_translated',
];

/**
 * Display labels for TAG_OPTIONS.
 * Capitalized + spaced for readability; the raw tag (the key) is
 * what gets sent to the server.
 */
export const TAG_LABELS: Record<string, string> = {
  translated: 'Translated',
  translation_request: 'Translation request',
  check_translation: 'Check translation',
  partially_translated: 'Partially translated',
};

/**
 * The Size & align row's font size (D20, TASK 3.2): the slider from 50
 * to 300% in 5% steps (90% of written % sizes sit on a 5% mark), −/+
 * by 1%, and the field from 10 to 999% for sizes past the slider.
 */
export const FONT_SLIDER_MIN = 50;
export const FONT_SLIDER_MAX = 300;
export const FONT_SLIDER_STEP = 5;
export const FONT_INPUT_MIN = 10;
export const FONT_INPUT_MAX = 999;
/** Where the font size slider's thumb catches: one step to either side. */
export const FONT_SNAP_POINTS: readonly number[] = [100, 150, 200];
export const FONT_SNAP_REACH = 5;

/**
 * The same row's letter spacing (v6.8, Task 7.61), in % of the
 * letters' size. Its slider is short of what the field takes: past
 * −20% the letters lie on each other.
 */
export const SPACING_SLIDER_MIN = -20;
export const SPACING_SLIDER_MAX = 50;
export const SPACING_SLIDER_STEP = 1;
export const SPACING_INPUT_MIN = -50;
export const SPACING_INPUT_MAX = 200;
export const SPACING_SNAP_POINTS: readonly number[] = [0];
export const SPACING_SNAP_REACH = 2;

/**
 * The same row's line height (v6.8, Task 7.61), in % of the letters'
 * size. `LINE_HEIGHT_NORMAL` is Danbooru's own (`div.note-box`: 1.25).
 */
export const LINE_HEIGHT_NORMAL = 125;
export const LINE_HEIGHT_SLIDER_MIN = 60;
export const LINE_HEIGHT_SLIDER_MAX = 250;
export const LINE_HEIGHT_SLIDER_STEP = 5;
export const LINE_HEIGHT_INPUT_MIN = 10;
export const LINE_HEIGHT_INPUT_MAX = 500;
export const LINE_HEIGHT_SNAP_POINTS: readonly number[] = [100, 125, 150];
export const LINE_HEIGHT_SNAP_REACH = 5;

/** The same row's slant (v6.9, Task 7.62), in degrees. */
export const SLANT_SLIDER_MAX = 45;
export const SLANT_SLIDER_STEP = 1;
export const SLANT_INPUT_MAX = 80;
export const SLANT_SNAP_POINTS: readonly number[] = [0];
export const SLANT_SNAP_REACH = 2;

/**
 * The Presets row (D21, TASK 3.2): Recent, three fixed defaults and
 * the looks the user saved (Task 6.32). Recent
 * and the saved looks are kept under one `localStorage` key for every
 * post. The defaults set only the box, so applying one keeps the
 * note's own alignment and font size.
 */
export const EMBED_PRESETS_KEY = 'dmna_embed_presets';
/** How many looks the user can save: the row scrolls sideways past four. */
export const PRESET_SAVED_MAX = 10;
export const PRESET_DEFAULTS: ReadonlyArray<{
  name: string;
  look: {backgroundColor: string; gradient: null; borderRadius: string | null};
}> = [
  {
    name: 'Bubble',
    look: {backgroundColor: '#ffffff', gradient: null, borderRadius: '25px'},
  },
  {
    name: 'Round',
    look: {backgroundColor: '#ffffff', gradient: null, borderRadius: '50%'},
  },
  {
    name: 'Square',
    look: {backgroundColor: '#ffffff', gradient: null, borderRadius: null},
  },
];

/**
 * A note made in the Embed view starts as a cover: a white box with no
 * text yet (TASK 3.2 D12 — 70% of live notes without text are exactly
 * this). It takes the corners last written in this page (D6).
 */
export const COVER_BACKGROUND = '#ffffff';
export const MSG_COVER_OVER_TEXT =
  'Covers a text note — put the text on top in Order';
