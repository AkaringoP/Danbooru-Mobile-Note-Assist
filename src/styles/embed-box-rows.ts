import {DEFAULT_NOTE_BACKGROUND, EYEDROP_LAYER_Z} from '../config';

/** Embed Box tab rows: Color (with the eyedropper), Corners, Rotate. */
export const EMBED_BOX_ROW_STYLES = `
    /* Box › Color (ui/embed-color): chip and HEX field, then a strip
       of swatches seven wide (scrolled sideways for more, the default
       the seventh), then the Edge slider (ui/embed-box-edge, v6.3).
       Sized to the 150px input row: 2 + 44 + 6 + 44 + 6 + 44 = 146
       (the swatches are 32 in their 44 line: 12 between groups).
       Spacing (Task 6.32, every row): 8px or more between controls
       that are not one joined group, 12px between groups. */
    #dmna-popover .dmna-embed-pane[data-row="color"] {
      padding-top: 2px;
    }
    #dmna-popover .dmna-box-color-line {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 44px;
    }
    #dmna-popover .dmna-box-color-chip {
      flex: none;
      width: 44px;
      height: 44px;
      box-sizing: border-box;
      border: 1px solid #777;
      border-radius: 6px;
    }
    #dmna-popover .dmna-box-color-chip.is-default {
      border: 1px dashed #bbb;
    }
    #dmna-popover .dmna-box-color-chip.is-page {
      border: 2px dotted #bbb;
    }
    #dmna-popover .dmna-box-color-hex {
      flex: 1;
      min-width: 0;
      height: 44px;
      box-sizing: border-box;
      margin: 0;
      padding: 0 8px;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: #161616;
      color: white;
      font-family: monospace;
      font-size: 16px;
      line-height: normal;
      box-shadow: none;
    }
    #dmna-popover .dmna-box-color-hex::placeholder {
      color: #888;
    }
    #dmna-popover .dmna-box-color-hex:focus {
      outline: none;
      border-color: #4a9eff;
    }
    #dmna-popover .dmna-box-color-hex.is-invalid {
      border-color: #e53935;
    }
    /* Eyedropper (TASK 3.3), right of the HEX field. */
    #dmna-popover .dmna-box-eyedrop {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-box-eyedrop .dmna-eyedrop-icon {
      display: block;
      pointer-events: none;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-box-eyedrop:not(:disabled):hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-box-eyedrop:not(:disabled):active {
      background: rgba(74, 158, 255, 0.3);
    }
    /* Waiting for a tap on the image (v6.0.1): on, like a picked
       control — an orange outline over a tint. */
    #dmna-popover .dmna-box-eyedrop.is-on {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.16);
      box-shadow: inset 0 0 0 1px #ff9800;
    }
    /* Over the image while the eyedropper waits for a tap: takes the
       tap (a box would take it otherwise) and lets the page pan and
       zoom. Inside .note-container, like the Embed layer. */
    #dmna-eyedrop-layer {
      position: absolute;
      inset: 0;
      z-index: ${EYEDROP_LAYER_Z};
      background: transparent;
      cursor: crosshair;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
    }
    /* Loading the image (first press only). */
    #dmna-popover .dmna-box-eyedrop.is-busy {
      cursor: progress;
      opacity: 0.6;
    }
    #dmna-popover .dmna-box-eyedrop:disabled {
      cursor: not-allowed;
      opacity: 0.4;
    }
    /* Scrolls sideways inside a pane that scrolls nothing (pinch-zoom):
       pan-x here, and its end doesn't hand the swipe to the page. */
    #dmna-popover .dmna-box-swatch-row {
      display: flex;
      align-items: center;
      height: 44px;
      margin-top: 6px;
      overflow-x: auto;
      overflow-y: hidden;
      overscroll-behavior: contain;
      touch-action: pan-x pinch-zoom;
      scrollbar-width: none;
      user-select: none;
    }
    #dmna-popover .dmna-box-swatch-row::-webkit-scrollbar { display: none; }
    #dmna-popover .dmna-box-swatch-row.is-drag-scrolling,
    #dmna-popover .dmna-box-swatch-row.is-drag-scrolling .dmna-box-swatch {
      cursor: grabbing;
    }
    /* Seven to the strip's width: each in the middle of its seventh.
       With more than seven (.has-more) the cells are a little narrower
       and half of the eighth shows, so the strip is seen to go on. */
    #dmna-popover .dmna-box-swatch-row.has-more { --dmna-swatch-cols: 7.5; }
    #dmna-popover .dmna-box-swatch {
      position: relative;
      flex: none;
      width: 32px;
      height: 32px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0 calc((100% / var(--dmna-swatch-cols, 7) - 32px) / 2);
      padding: 0;
      border: 1px solid rgba(255, 255, 255, 0.4);
      border-radius: 50%;
      background: transparent;
      color: inherit;
      cursor: pointer;
      box-shadow: none;
      touch-action: pan-x pinch-zoom;
    }
    /* A 39 x 44 target, as far as the cells go: wider would overlap
       the neighbours or leave the pane. */
    #dmna-popover .dmna-box-swatch::after {
      content: "";
      position: absolute;
      inset: -6px -3.5px;
    }
    #dmna-popover .dmna-box-swatch-row.has-more .dmna-box-swatch::after {
      inset: -6px -2.5px;
    }
    /* With fewer than six colors it still ends the line, as the
       seventh. */
    #dmna-popover .dmna-box-swatch.dmna-box-swatch-default:last-child {
      margin-left: auto;
    }
    #dmna-popover .dmna-box-swatch.dmna-box-swatch-default {
      border: 1px dashed #bbb;
      background: ${DEFAULT_NOTE_BACKGROUND};
    }
    #dmna-popover .dmna-box-swatch.is-current {
      outline: 2px solid #ff9800;
      outline-offset: 2px;
    }
    #dmna-popover .dmna-box-swatch:disabled {
      cursor: default;
      opacity: 0.4;
    }
    /* The Edge slider: its name and value over each other beside it. */
    #dmna-popover .dmna-edge-line {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 44px;
      margin-top: 6px;
    }
    #dmna-popover .dmna-edge-title {
      display: flex;
      flex: none;
      flex-direction: column;
      width: 84px;
      font-size: 11px;
      line-height: 14px;
      color: #ccc;
      white-space: nowrap;
    }
    #dmna-popover .dmna-edge-note {
      overflow: hidden;
      text-overflow: ellipsis;
      color: rgba(255, 255, 255, 0.6);
    }
    #dmna-popover .dmna-edge-note.is-warn { color: var(--dmna-warn); }
    #dmna-popover .dmna-edge-slider {
      flex: 1;
      min-width: 0;
      height: 44px;
      margin: 0;
      padding: 0;
      accent-color: #ff9800;
      touch-action: none;
      cursor: pointer;
    }
    #dmna-popover .dmna-edge-slider:disabled {
      cursor: default;
      opacity: 0.35;
    }
    /* The row's last line (Task 7.19): the Gradient switch, then the
       Edge slider or, with a gradient, its two colors, the direction
       and the swap: 44 + 8 + 4 x 44 + 3 x 8 = 252 px. */
    #dmna-popover .dmna-embed-pane[data-row="color"] {
      position: relative;
    }
    #dmna-popover .dmna-color-bottom {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 44px;
      margin-top: 6px;
    }
    #dmna-popover .dmna-color-bottom .dmna-edge-line {
      flex: 1;
      min-width: 0;
      margin-top: 0;
    }
    #dmna-popover .dmna-embed-pane.is-gradient .dmna-edge-line,
    #dmna-popover .dmna-embed-pane.is-custom-gradient .dmna-edge-line,
    #dmna-popover .dmna-embed-pane:not(.is-gradient) .dmna-gradient-stops,
    #dmna-popover .dmna-embed-pane:not(.is-custom-gradient) .dmna-gradient-note {
      display: none;
    }
    #dmna-popover .dmna-gradient-stops {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    #dmna-popover .dmna-gradient-note {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-size: 11px;
      color: var(--dmna-warn);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #dmna-popover .dmna-gradient-toggle,
    #dmna-popover .dmna-gradient-stop,
    #dmna-popover .dmna-gradient-dir,
    #dmna-popover .dmna-gradient-swap,
    #dmna-popover .dmna-gradient-cell {
      display: flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      font-size: 20px;
      line-height: 1;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    /* A color square, like the chip; its color is set inline. */
    #dmna-popover .dmna-gradient-stop {
      border-color: #777;
    }
    #dmna-popover .dmna-gradient-stop.is-current {
      outline: 2px solid #ff9800;
      outline-offset: 2px;
    }
    /* The gradient itself under the arrow (set inline). */
    #dmna-popover .dmna-gradient-dir {
      border-color: #777;
      text-shadow: 0 0 2px #000, 0 0 3px #000;
    }
    #dmna-popover .dmna-gradient-icon {
      display: block;
      width: 22px;
      height: 22px;
      box-sizing: border-box;
      border: 1px solid rgba(255, 255, 255, 0.6);
      border-radius: 4px;
      background: linear-gradient(to bottom, #ffffff, #4a6fa5);
      pointer-events: none;
    }
    #dmna-popover .dmna-gradient-toggle.is-on {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.2);
    }
    /* The direction pad, over the swatches and the last line until a
       cell is tapped: 3 x 44 + 2 x 4 = 140 px, in the row's 144. */
    #dmna-popover .dmna-gradient-pad {
      position: absolute;
      right: 0;
      bottom: 0;
      z-index: 2;
      display: grid;
      grid-template-columns: repeat(3, 44px);
      gap: 4px;
      padding: 0 0 0 8px;
      background: rgb(30, 30, 30);
    }
    #dmna-popover .dmna-gradient-pad[hidden] {
      display: none;
    }
    #dmna-popover .dmna-gradient-cell.is-on {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.2);
      color: #ffb74d;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-gradient-toggle:not(:disabled):not(.is-on):hover,
      #dmna-popover .dmna-gradient-swap:not(:disabled):hover,
      #dmna-popover .dmna-gradient-cell:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-gradient-toggle:not(:disabled):active,
    #dmna-popover .dmna-gradient-swap:not(:disabled):active,
    #dmna-popover .dmna-gradient-cell:not(:disabled):active {
      background: rgba(74, 158, 255, 0.3);
    }
    #dmna-popover .dmna-gradient-toggle:disabled,
    #dmna-popover .dmna-gradient-stop:disabled,
    #dmna-popover .dmna-gradient-dir:disabled,
    #dmna-popover .dmna-gradient-swap:disabled,
    #dmna-popover .dmna-gradient-cell:disabled {
      cursor: default;
      opacity: 0.35;
    }
    /* Box › Corners (ui/embed-corners): the 120 x 140 pick frame, then
       the two sliders and the link toggle. Picks are 24px squares on
       centers 48 / 58px apart, each with a 48px target. */
    #dmna-popover .dmna-embed-pane[data-row="corners"] {
      gap: 12px;
      padding-top: 1px;
    }
    #dmna-popover.is-embed[data-embed-row="corners"] .dmna-embed-pane[data-row="corners"],
    #dmna-popover.is-embed .dmna-embed-pane[data-row="corners"].dmna-leaving {
      display: flex;
    }
    /* Clips the picks' targets: past the frame they would reach under
       the pane's edge and into the sliders' column. */
    #dmna-popover .dmna-corner-frame {
      position: relative;
      flex: none;
      width: 120px;
      height: 140px;
      overflow: hidden;
      --dmna-corner-hw: 38px;
      --dmna-corner-hh: 48px;
      --dmna-corner-reach: 12px;
    }
    #dmna-popover .dmna-corner-shape {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      box-sizing: border-box;
      border: 1.5px solid rgba(255, 255, 255, 0.55);
      background: rgba(255, 255, 255, 0.08);
      pointer-events: none;
    }
    #dmna-popover .dmna-corner-pick {
      position: absolute;
      width: 20px;
      height: 20px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 2px solid #bbb;
      border-radius: 5px;
      background: #262626;
      color: inherit;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    /* The picks stand around the drawn box, 2 px off its outline and
       10 px from each other: a square outside each corner, a bar along
       each side, a circle in the middle. --dmna-corner-hw / -hh are
       half the drawn box (ui/embed-corners sets them); the frame is
       120 x 140 with the box at its center. Each pick's ::after reaches
       out to the frame's edge and halfway to its neighbours. */
    #dmna-popover .dmna-corner-pick::after {
      content: "";
      position: absolute;
    }
    #dmna-popover .dmna-corner-pick[data-pick="tl"],
    #dmna-popover .dmna-corner-pick[data-pick="bl"] {
      left: calc(38px - var(--dmna-corner-hw));
    }
    #dmna-popover .dmna-corner-pick[data-pick="tr"],
    #dmna-popover .dmna-corner-pick[data-pick="br"] {
      left: calc(62px + var(--dmna-corner-hw));
    }
    #dmna-popover .dmna-corner-pick[data-pick="tl"],
    #dmna-popover .dmna-corner-pick[data-pick="tr"] {
      top: calc(48px - var(--dmna-corner-hh));
    }
    #dmna-popover .dmna-corner-pick[data-pick="bl"],
    #dmna-popover .dmna-corner-pick[data-pick="br"] {
      top: calc(72px + var(--dmna-corner-hh));
    }
    #dmna-popover .dmna-corner-pick[data-pick="tl"]::after { inset: -12px -5px -5px -12px; }
    #dmna-popover .dmna-corner-pick[data-pick="tr"]::after { inset: -12px -12px -5px -5px; }
    #dmna-popover .dmna-corner-pick[data-pick="bl"]::after { inset: -5px -5px -12px -12px; }
    #dmna-popover .dmna-corner-pick[data-pick="br"]::after { inset: -5px -12px -12px -5px; }
    #dmna-popover .dmna-corner-pick[data-pick="t"],
    #dmna-popover .dmna-corner-pick[data-pick="b"] {
      left: calc(68px - var(--dmna-corner-hw));
      width: calc(2 * var(--dmna-corner-hw) - 16px);
      height: 12px;
    }
    #dmna-popover .dmna-corner-pick[data-pick="t"] { top: calc(56px - var(--dmna-corner-hh)); }
    #dmna-popover .dmna-corner-pick[data-pick="b"] { top: calc(72px + var(--dmna-corner-hh)); }
    #dmna-popover .dmna-corner-pick[data-pick="l"],
    #dmna-popover .dmna-corner-pick[data-pick="r"] {
      top: calc(78px - var(--dmna-corner-hh));
      width: 12px;
      height: calc(2 * var(--dmna-corner-hh) - 16px);
    }
    #dmna-popover .dmna-corner-pick[data-pick="l"] { left: calc(46px - var(--dmna-corner-hw)); }
    #dmna-popover .dmna-corner-pick[data-pick="r"] { left: calc(62px + var(--dmna-corner-hw)); }
    #dmna-popover .dmna-corner-pick[data-pick="t"]::after { inset: -14px -5px -10px; }
    #dmna-popover .dmna-corner-pick[data-pick="b"]::after { inset: -10px -5px -14px; }
    #dmna-popover .dmna-corner-pick[data-pick="l"]::after { inset: -5px -10px -5px -14px; }
    #dmna-popover .dmna-corner-pick[data-pick="r"]::after { inset: -5px -14px -5px -10px; }
    #dmna-popover .dmna-corner-pick[data-pick="all"] {
      left: 48px;
      top: 58px;
      width: 24px;
      height: 24px;
      border-radius: 50%;
    }
    #dmna-popover .dmna-corner-pick[data-pick="all"]::after {
      inset: calc(-1 * var(--dmna-corner-reach));
    }
    /* Picked like every other option: an orange outline over a tint
       (opaque, the drawn box runs under the picks), not a fill. */
    #dmna-popover .dmna-corner-pick.is-on {
      border-color: #ff9800;
      background: #5c421c;
    }
    #dmna-popover .dmna-corner-pick:disabled {
      cursor: default;
      opacity: 0.4;
    }
    #dmna-popover .dmna-corner-controls {
      flex: 1;
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 40px;
      grid-template-rows: 16px 44px 16px 44px auto;
      column-gap: 8px;
      padding-top: 4px;
    }
    #dmna-popover .dmna-corner-label {
      grid-column: 1;
      font-size: 11px;
      line-height: 16px;
      color: #ccc;
    }
    #dmna-popover .dmna-corner-label[data-axis="v"] { grid-row: 3; }
    #dmna-popover .dmna-corner-slider {
      grid-column: 1;
      width: 100%;
      height: 44px;
      margin: 0;
      padding: 0;
      accent-color: #ff9800;
      touch-action: none;
      cursor: pointer;
    }
    #dmna-popover .dmna-corner-slider[data-axis="h"] { grid-row: 2; }
    #dmna-popover .dmna-corner-slider[data-axis="v"] { grid-row: 4; }
    /* The picked corners differ: the thumb shows the first of them. */
    #dmna-popover .dmna-corner-slider.is-mixed { opacity: 0.55; }
    #dmna-popover .dmna-corner-slider:disabled {
      cursor: default;
      opacity: 0.35;
    }
    #dmna-popover .dmna-corner-link {
      grid-column: 2;
      grid-row: 2 / 5;
      align-self: center;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      width: 40px;
      height: 44px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: #888;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-corner-link.is-on {
      border-color: #ff9800;
      color: #ff9800;
    }
    /* A bracket from each slider's line to the button: what it links. */
    #dmna-popover .dmna-corner-link::before,
    #dmna-popover .dmna-corner-link::after {
      content: "";
      position: absolute;
      left: -9px;
      width: 28px;
      height: 8px;
      box-sizing: border-box;
      border: 0 solid var(--dmna-ctl-line);
      border-right-width: 1.5px;
      pointer-events: none;
    }
    #dmna-popover .dmna-corner-link::before {
      bottom: calc(100% + 1px);
      border-top-width: 1.5px;
      border-top-right-radius: 5px;
    }
    #dmna-popover .dmna-corner-link::after {
      top: calc(100% + 1px);
      border-bottom-width: 1.5px;
      border-bottom-right-radius: 5px;
    }
    #dmna-popover .dmna-corner-link.is-on::before,
    #dmna-popover .dmna-corner-link.is-on::after {
      border-color: #ff9800;
    }
    #dmna-popover .dmna-corner-link .dmna-corner-link-icon {
      display: block;
      pointer-events: none;
    }
    #dmna-popover .dmna-corner-link:disabled {
      cursor: default;
      opacity: 0.4;
    }
    #dmna-popover .dmna-corner-custom {
      grid-column: 1 / 3;
      grid-row: 5;
      /* Two lines in the 26 px under the sliders. */
      font-size: 11px;
      line-height: 13px;
      color: var(--dmna-warn);
    }
    #dmna-popover .dmna-corner-custom[hidden] { display: none; }
    /* Box › Rotate (ui/embed-rotate): the -1° · angle · +1° stepper
       and the flips, then the slider (and the custom note when the
       angle can't be read) — a stepper over its slider, like the Size row.
       2 + 44 + 8 + 36 + 8 + 44. */
    #dmna-popover .dmna-rotate-line {
      display: flex;
      align-items: center;
      gap: 12px;
      height: 44px;
      padding-top: 2px;
    }
    #dmna-popover .dmna-rotate-stepper {
      display: flex;
      flex: 1;
      min-width: 0;
      height: 44px;
    }
    #dmna-popover .dmna-rotate-step,
    #dmna-popover .dmna-rotate-flip,
    #dmna-popover .dmna-order-move {
      flex: none;
      height: 44px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      font-size: 13px;
      line-height: 1;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-rotate-step {
      width: 40px;
      padding: 0;
    }
    #dmna-popover .dmna-rotate-step:first-child { border-radius: 6px 0 0 6px; }
    #dmna-popover .dmna-rotate-step:last-child { border-radius: 0 6px 6px 0; }
    /* One joined group: three segments sharing their borders. */
    #dmna-popover .dmna-rotate-flips {
      display: flex;
    }
    #dmna-popover .dmna-rotate-flip {
      width: 40px;
      padding: 0;
      border-radius: 0;
    }
    #dmna-popover .dmna-rotate-flip + .dmna-rotate-flip { margin-left: -1px; }
    #dmna-popover .dmna-rotate-flip:first-child { border-radius: 6px 0 0 6px; }
    #dmna-popover .dmna-rotate-flip:last-child { border-radius: 0 6px 6px 0; }
    #dmna-popover .dmna-rotate-flip svg {
      display: block;
      width: 20px;
      height: 20px;
      margin: auto;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-rotate-step:not(:disabled):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-rotate-flip:not(:disabled):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-order-move:not(:disabled):hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-rotate-step:not(:disabled):active,
    #dmna-popover .dmna-rotate-flip:not(:disabled):active,
    #dmna-popover .dmna-order-move:not(:disabled):active {
      background: rgba(74, 158, 255, 0.3);
    }
    /* Nothing to flip (the box looks the same turned over): dimmed, and
       a press still says why. */
    #dmna-popover .dmna-rotate-flip.is-same {
      opacity: 0.45;
    }
    #dmna-popover .dmna-rotate-step:disabled,
    #dmna-popover .dmna-rotate-flip:disabled,
    #dmna-popover .dmna-order-move:disabled {
      cursor: default;
      opacity: 0.35;
    }
    #dmna-popover .dmna-rotate-slider {
      display: block;
      width: 100%;
      height: 44px;
      margin: 8px 0 0;
      padding: 0;
      accent-color: #ff9800;
      touch-action: none;
      cursor: pointer;
    }
    /* The angle is beyond the slider's ±180°: the thumb sits at the end. */
    #dmna-popover .dmna-rotate-slider.is-beyond { opacity: 0.55; }
    #dmna-popover .dmna-rotate-slider:disabled {
      cursor: default;
      opacity: 0.35;
    }
    /* The stepper's middle: the angle and its unit in one dark cell
       between the two buttons. */
    #dmna-popover .dmna-rotate-label {
      display: flex;
      flex: 1;
      align-items: center;
      min-width: 0;
      height: 44px;
      box-sizing: border-box;
      padding-right: 8px;
      border: solid var(--dmna-ctl-line);
      border-width: 1px 0;
      background: #161616;
    }
    #dmna-popover .dmna-rotate-label:focus-within { border-color: #4a9eff; }
    #dmna-popover .dmna-rotate-field {
      flex: 1;
      min-width: 0;
      width: 0;
      height: 42px;
      box-sizing: border-box;
      margin: 0;
      padding: 0 1px 0 4px;
      border: none;
      border-radius: 0;
      background: transparent;
      color: white;
      font-size: 16px;
      line-height: normal;
      text-align: right;
      box-shadow: none;
      appearance: textfield;
      -moz-appearance: textfield;
    }
    #dmna-popover .dmna-rotate-field::-webkit-inner-spin-button,
    #dmna-popover .dmna-rotate-field::-webkit-outer-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
    #dmna-popover .dmna-rotate-field:focus { outline: none; }
    #dmna-popover .dmna-rotate-field:disabled { opacity: 0.35; }
    #dmna-popover .dmna-rotate-unit {
      font-size: 16px;
      color: white;
    }
    #dmna-popover .dmna-rotate-custom {
      margin-top: 8px;
      font-size: 11px;
      line-height: 14px;
      color: var(--dmna-warn);
    }
    #dmna-popover .dmna-rotate-custom[hidden] { display: none; }
`;
