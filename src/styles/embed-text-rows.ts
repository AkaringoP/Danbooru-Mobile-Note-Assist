/** Embed Text tab rows: Size & align, Mirror, Shadow. */
export const EMBED_TEXT_ROW_STYLES = `
    /* Text › Size & align (ui/embed-text-size): across the top, what
       the stepper and the slider set (v6.8, Task 7.61); under it
       those two, line alignment and No wrap on the left, the position
       grid on the right. 28 + 4, then 44 + 28 + 44 left and 116
       right. The grid's cells are 33 x 38, side by side: 44 wide would
       leave the left too little room. */
    #dmna-popover.is-embed[data-embed-row="size"] .dmna-embed-pane[data-row="size"],
    #dmna-popover.is-embed .dmna-embed-pane[data-row="size"].dmna-leaving {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding-top: 2px;
    }
    #dmna-popover .dmna-size-body {
      display: flex;
      gap: 12px;
    }
    #dmna-popover .dmna-size-left {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }
    /* The five measures: one segmented control, as tall as the rest
       leaves and wide instead. */
    #dmna-popover .dmna-measure-picks { display: flex; }
    #dmna-popover .dmna-measure-btn {
      flex: 1 1 0;
      min-width: 0;
      height: 28px;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 0;
      background: rgba(255, 255, 255, 0.06);
      color: #ccc;
      font-size: 13px;
      font-weight: 400;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-measure-btn + .dmna-measure-btn { margin-left: -1px; }
    #dmna-popover .dmna-measure-btn:first-child { border-radius: 6px 0 0 6px; }
    #dmna-popover .dmna-measure-btn:last-child { border-radius: 0 6px 6px 0; }
    #dmna-popover .dmna-measure-btn.is-on {
      position: relative;
      z-index: 1;
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.2);
      color: #ffb74d;
    }
    /* Over the value, in its cell: what it is for, or why it is off. */
    #dmna-popover .dmna-size-target,
    #dmna-popover .dmna-size-note {
      position: absolute;
      top: 3px;
      right: 0;
      left: 0;
      overflow: hidden;
      font-size: 10px;
      line-height: 12px;
      text-align: center;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #dmna-popover .dmna-size-target {
      color: #ffb74d;
      font-weight: 600;
    }
    #dmna-popover .dmna-size-note { color: rgba(255, 255, 255, 0.6); }
    #dmna-popover .dmna-size-note.is-warn { color: var(--dmna-warn); }
    #dmna-popover .dmna-size-target[hidden] { display: none; }
    /* Joined groups: − · size · + is one stepper, the three
       alignments one segmented control; No wrap stands 8px off. */
    #dmna-popover .dmna-size-line,
    #dmna-popover .dmna-align-line {
      display: flex;
      align-items: center;
      height: 44px;
    }
    #dmna-popover .dmna-size-step,
    #dmna-popover .dmna-align-btn,
    #dmna-popover .dmna-nowrap-btn,
    #dmna-popover .dmna-pos-cell,
    #dmna-popover .dmna-shadow-cell {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-size-step {
      flex: none;
      width: 40px;
      height: 44px;
    }
    #dmna-popover .dmna-size-step:first-child { border-radius: 6px 0 0 6px; }
    #dmna-popover .dmna-size-step:last-child { border-radius: 0 6px 6px 0; }
    #dmna-popover .dmna-align-btn,
    #dmna-popover .dmna-nowrap-btn {
      flex: 1;
      height: 44px;
    }
    #dmna-popover .dmna-align-btn {
      position: relative;
      border-radius: 0;
    }
    #dmna-popover .dmna-align-btn + .dmna-align-btn { margin-left: -1px; }
    #dmna-popover .dmna-align-btn:first-child { border-radius: 6px 0 0 6px; }
    #dmna-popover .dmna-align-btn:nth-child(3) { border-radius: 0 6px 6px 0; }
    /* Over its neighbours' borders, so the orange one shows whole. */
    #dmna-popover .dmna-align-btn.is-on { z-index: 1; }
    #dmna-popover .dmna-nowrap-btn { margin-left: 8px; }
    #dmna-popover .dmna-align-btn svg,
    #dmna-popover .dmna-nowrap-btn svg {
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
      fill: none;
    }
    #dmna-popover .dmna-nowrap-btn .dmna-nowrap-side {
      stroke-width: 1.5;
      stroke-opacity: 0.55;
    }
    #dmna-popover .dmna-align-btn.is-on,
    #dmna-popover .dmna-nowrap-btn.is-on {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.2);
      color: #ffb74d;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-size-step:not(:disabled):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-measure-btn:not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-align-btn:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-nowrap-btn:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-pos-cell:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-shadow-cell:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-shadow-swatch:not(:disabled):hover {
        border-color: white;
      }
    }
    #dmna-popover .dmna-measure-btn:active,
    #dmna-popover .dmna-size-step:not(:disabled):active,
    #dmna-popover .dmna-align-btn:not(:disabled):active,
    #dmna-popover .dmna-nowrap-btn:not(:disabled):active,
    #dmna-popover .dmna-pos-cell:not(:disabled):active,
    #dmna-popover .dmna-shadow-cell:not(:disabled):active {
      background: rgba(74, 158, 255, 0.3);
    }
    #dmna-popover .dmna-size-step:disabled,
    #dmna-popover .dmna-align-btn:disabled,
    #dmna-popover .dmna-nowrap-btn:disabled,
    #dmna-popover .dmna-pos-cell:disabled,
    #dmna-popover .dmna-shadow-cell:disabled {
      cursor: default;
      opacity: 0.35;
    }
    /* Text › Font (ui/embed-text-font over ui/embed-text-mirror, v6.1
       Task 7.3): a title and a strip of fonts scrolled sideways, then
       the three Mirror buttons beside the Soften slider
       (ui/embed-text-soften, v6.3 Task 7.16), each under a title.
       2 + 14 + 4 + 44 + 8 + 14 + 4 + 44 = 134. */
    #dmna-popover.is-embed[data-embed-row="font"] .dmna-embed-pane[data-row="font"],
    #dmna-popover.is-embed .dmna-embed-pane[data-row="font"].dmna-leaving {
      padding-top: 2px;
    }
    #dmna-popover .dmna-font-row-title,
    #dmna-popover .dmna-mirror-title,
    #dmna-popover .dmna-soften-title {
      display: flex;
      gap: 4px;
      height: 14px;
      overflow: hidden;
      font-size: 11px;
      line-height: 14px;
      color: #ccc;
      white-space: nowrap;
    }
    #dmna-popover .dmna-font-row-bottom {
      display: flex;
      gap: 12px;
      margin-top: 8px;
    }
    /* Three 44 px buttons sharing their borders. */
    #dmna-popover .dmna-mirror-col {
      flex: none;
      width: 130px;
    }
    #dmna-popover .dmna-soften-col {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }
    #dmna-popover .dmna-font-row-target,
    #dmna-popover .dmna-mirror-note,
    #dmna-popover .dmna-soften-note {
      overflow: hidden;
      text-overflow: ellipsis;
      color: rgba(255, 255, 255, 0.6);
    }
    #dmna-popover .dmna-font-row-target::before,
    #dmna-popover .dmna-mirror-note::before,
    #dmna-popover .dmna-soften-note::before { content: '· '; }
    #dmna-popover .dmna-font-row-target:empty::before,
    #dmna-popover .dmna-mirror-note:empty::before,
    #dmna-popover .dmna-soften-note:empty::before { content: none; }
    #dmna-popover .dmna-font-row-target.is-warn,
    #dmna-popover .dmna-mirror-note.is-warn,
    #dmna-popover .dmna-soften-note.is-warn { color: var(--dmna-warn); }
    #dmna-popover .dmna-soften-slider {
      width: 100%;
      height: 44px;
      margin: 4px 0 0;
      padding: 0;
      accent-color: #ff9800;
      touch-action: none;
      cursor: pointer;
    }
    #dmna-popover .dmna-soften-slider:disabled {
      cursor: default;
      opacity: 0.35;
    }
    /* The strip scrolls sideways inside a pane that scrolls nothing
       (pinch-zoom): pan-x here, and its end doesn't hand the swipe to
       the page. */
    #dmna-popover .dmna-font-strip {
      display: flex;
      gap: 8px;
      margin-top: 4px;
      height: 44px;
      overflow-x: auto;
      overflow-y: hidden;
      overscroll-behavior: contain;
      touch-action: pan-x pinch-zoom;
      scrollbar-width: none;
      user-select: none;
    }
    #dmna-popover .dmna-font-strip::-webkit-scrollbar { display: none; }
    /* A mouse drag scrolling the strip (utils/strip-scroll): the button
       it began on doesn't look pressed. */
    #dmna-popover .dmna-font-strip.is-drag-scrolling,
    #dmna-popover .dmna-font-strip.is-drag-scrolling .dmna-font-pick {
      cursor: grabbing;
    }
    #dmna-popover .dmna-font-strip.is-drag-scrolling .dmna-font-pick:not(.is-on) {
      background: rgba(255, 255, 255, 0.06);
    }
    #dmna-popover .dmna-font-pick {
      flex: none;
      height: 44px;
      box-sizing: border-box;
      margin: 0;
      padding: 0 12px;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      font-size: 17px;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      box-shadow: none;
      touch-action: pan-x pinch-zoom;
    }
    #dmna-popover .dmna-font-pick.is-on {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.2);
      color: #ffb74d;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-font-pick:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-font-pick:not(:disabled):active {
      background: rgba(74, 158, 255, 0.3);
    }
    #dmna-popover .dmna-font-pick:disabled {
      cursor: default;
      opacity: 0.35;
    }
    #dmna-popover .dmna-mirror-group {
      display: flex;
      margin-top: 4px;
    }
    #dmna-popover .dmna-mirror-btn {
      position: relative;
      display: flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      box-sizing: border-box;
      margin: 0;
      padding: 0 4px;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 0;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      font-size: 12px;
      line-height: 14px;
      white-space: nowrap;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-mirror-btn + .dmna-mirror-btn { margin-left: -1px; }
    #dmna-popover .dmna-mirror-btn:first-child { border-radius: 6px 0 0 6px; }
    #dmna-popover .dmna-mirror-btn:last-child { border-radius: 0 6px 6px 0; }
    #dmna-popover .dmna-mirror-btn svg {
      display: block;
      flex: none;
      width: 22px;
      height: 22px;
      stroke: currentColor;
      stroke-width: 2.4;
      stroke-linecap: round;
      stroke-linejoin: round;
      fill: none;
      pointer-events: none;
    }
    /* Over its neighbours' borders, so the orange one shows whole. */
    #dmna-popover .dmna-mirror-btn.is-on {
      z-index: 1;
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.2);
      color: #ffb74d;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-mirror-btn:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-mirror-btn:not(:disabled):active {
      background: rgba(74, 158, 255, 0.3);
    }
    #dmna-popover .dmna-mirror-btn:disabled {
      cursor: default;
      opacity: 0.35;
    }
    /* Text › Shadow (ui/embed-text-shadow): the 3 x 3 direction pad
       (the Size row's, 14 + 4 + 122) beside the distance and blur
       sliders and the color line: 14 + 4 + 32 + 4 + 32 + 8 + 44. */
    #dmna-popover.is-embed[data-embed-row="shadow"] .dmna-embed-pane[data-row="shadow"],
    #dmna-popover.is-embed .dmna-embed-pane[data-row="shadow"].dmna-leaving {
      display: flex;
      gap: 12px;
      padding-top: 2px;
    }
    #dmna-popover .dmna-shadow-left {
      display: flex;
      flex: none;
      flex-direction: column;
      gap: 4px;
      width: 103px;
    }
    #dmna-popover .dmna-shadow-right {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    #dmna-popover .dmna-shadow-title,
    #dmna-popover .dmna-shadow-note {
      height: 14px;
      font-size: 11px;
      line-height: 14px;
      color: #ccc;
      white-space: nowrap;
      overflow: hidden;
    }
    #dmna-popover .dmna-shadow-note { color: rgba(255, 255, 255, 0.6); }
    #dmna-popover .dmna-shadow-note.is-warn { color: var(--dmna-warn); }
    #dmna-popover .dmna-shadow-line {
      display: flex;
      align-items: center;
      gap: 6px;
      height: 32px;
    }
    #dmna-popover .dmna-shadow-label {
      flex: none;
      width: 48px;
      font-size: 11px;
      color: #ccc;
    }
    /* 36 px to press in a 32 px line: it reaches 2 px into the gaps
       above and under it, never onto another control. */
    #dmna-popover .dmna-shadow-slider {
      flex: 1;
      min-width: 0;
      height: 36px;
      margin: -2px 0;
      padding: 0;
      accent-color: #ff9800;
      touch-action: none;
      cursor: pointer;
    }
    #dmna-popover .dmna-shadow-slider:disabled {
      cursor: default;
      opacity: 0.35;
    }
    #dmna-popover .dmna-shadow-colors {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 44px;
      margin-top: 4px;
    }
    #dmna-popover .dmna-shadow-swatch {
      position: relative;
      flex: none;
      width: 28px;
      height: 28px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid rgba(255, 255, 255, 0.4);
      border-radius: 50%;
      background: var(--dmna-swatch);
      color: inherit;
      cursor: pointer;
      box-shadow: none;
    }
    /* A 38 x 44 target, up to the neighbours. */
    #dmna-popover .dmna-shadow-swatch::after {
      content: "";
      position: absolute;
      inset: -8px -5px;
    }
    #dmna-popover .dmna-shadow-swatch.is-on {
      outline: 2px solid #ff9800;
      outline-offset: 2px;
    }
    #dmna-popover .dmna-shadow-swatch:disabled {
      cursor: default;
      opacity: 0.4;
    }
    #dmna-popover .dmna-shadow-hex {
      flex: 1;
      min-width: 0;
      height: 44px;
      box-sizing: border-box;
      margin: 0;
      padding: 0 6px;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: #161616;
      color: white;
      font-family: monospace;
      font-size: 16px;
      line-height: normal;
      box-shadow: none;
    }
    #dmna-popover .dmna-shadow-hex:focus {
      outline: none;
      border-color: #4a9eff;
    }
    #dmna-popover .dmna-shadow-hex:disabled { opacity: 0.35; }
    /* The stepper's middle: the field and its unit in one dark cell
       between the two buttons. */
    #dmna-popover .dmna-size-value {
      position: relative;
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      gap: 3px;
      min-width: 0;
      height: 44px;
      box-sizing: border-box;
      border: solid var(--dmna-ctl-line);
      border-width: 1px 0;
      background: #161616;
    }
    #dmna-popover .dmna-size-value.has-caption { padding-top: 13px; }
    #dmna-popover .dmna-size-value.has-caption .dmna-size-field { height: 28px; }
    #dmna-popover .dmna-size-value:focus-within { border-color: #4a9eff; }
    #dmna-popover .dmna-size-field {
      width: 56px;
      height: 42px;
      box-sizing: border-box;
      margin: 0;
      padding: 0 2px;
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
    #dmna-popover .dmna-size-field::-webkit-inner-spin-button,
    #dmna-popover .dmna-size-field::-webkit-outer-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
    #dmna-popover .dmna-size-field:focus { outline: none; }
    #dmna-popover .dmna-size-field:disabled { opacity: 0.35; }
    #dmna-popover .dmna-size-unit {
      font-size: 14px;
      color: white;
    }
    /* 28 px to press, all of the room between the stepper and the
       alignments. */
    #dmna-popover .dmna-size-slider {
      width: 100%;
      height: 28px;
      margin: 0;
      padding: 0;
      accent-color: #ff9800;
      touch-action: none;
      cursor: pointer;
    }
    /* The size is past the slider's ends: the thumb sits at the end. */
    #dmna-popover .dmna-size-slider.is-beyond { opacity: 0.55; }
    #dmna-popover .dmna-size-slider:disabled {
      cursor: default;
      opacity: 0.35;
    }
    #dmna-popover .dmna-size-right {
      flex: none;
      width: 103px;
    }
    /* One joined 3 x 3 pad: the cells share the grid's border and
       are divided by lines. */
    #dmna-popover .dmna-pos-grid,
    #dmna-popover .dmna-shadow-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      grid-template-rows: repeat(3, 40px);
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      overflow: hidden;
    }
    #dmna-popover .dmna-pos-grid { grid-template-rows: repeat(3, 38px); }
    #dmna-popover .dmna-pos-cell,
    #dmna-popover .dmna-shadow-cell {
      border: none;
      border-radius: 0;
    }
    #dmna-popover .dmna-pos-cell:not(:nth-child(3n)),
    #dmna-popover .dmna-shadow-cell:not(:nth-child(3n)) {
      border-right: 1px solid var(--dmna-ctl-line);
    }
    #dmna-popover .dmna-pos-cell:nth-child(-n + 6),
    #dmna-popover .dmna-shadow-cell:nth-child(-n + 6) {
      border-bottom: 1px solid var(--dmna-ctl-line);
    }
    #dmna-popover .dmna-pos-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.45);
    }
    #dmna-popover .dmna-pos-cell.is-on,
    #dmna-popover .dmna-shadow-cell.is-on {
      color: #ffb74d;
      background: rgba(255, 152, 0, 0.2);
      outline: 2px solid #ff9800;
      outline-offset: -2px;
    }
    #dmna-popover .dmna-pos-cell.is-on .dmna-pos-dot {
      width: 10px;
      height: 10px;
      background: #ff9800;
    }
`;
