/** The style panel (Aa). */
export const STYLE_POPOVER_STYLES = `
    /* Style popover (Phase 4, v4.2) — sibling of the note popover,
       attached to its right (or left when overflowing). Same dark
       chrome / shadow / scale-from-origin as the note popover so the
       two look like one widget. Width is hard-coded in the TS module
       (STYLE_POPOVER_WIDTH = 224) to match the 7-column grid;
       changing one without the other will skew the right-overflow
       flip math. */
    /* Style popover (v4.2 Phase 4). Outer is always laid out so the
       attach math (transform: translate(x,y) scale(invScale)) can run
       even while the popover is invisible — we fade via opacity, not
       display. The inner wrapper handles the slide motion separately
       so it composes cleanly with the outer's pinch-zoom counter-
       scale (transforms don't fight).
       Width matches POPOVER_WIDTH in config (260) so flip-left math
       is a clean width subtraction; STYLE_POPOVER_WIDTH in
       style-popover.ts imports POPOVER_WIDTH for the same reason. */
    #dmna-style-popover {
      position: absolute;
      left: 0; top: 0;
      width: 260px;
      background: rgba(30, 30, 30, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 10px;
      padding: 10px;
      z-index: 10996;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
      transform-origin: 0 0;
      will-change: transform, opacity;
      box-sizing: border-box;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease;
    }
    #dmna-style-popover.show {
      opacity: 1;
      pointer-events: auto;
    }
    /* Fades with the note popover while the page scrolls (Task 7.18). */
    body.dmna-page-scrolling #dmna-style-popover.show { opacity: 0.12; }
    /* Inner wrapper carries the slide motion. translateX in the
       closed state nudges it toward the note popover's right edge
       (the default attach side); the .show flip releases it to its
       computed position. */
    #dmna-style-popover-inner {
      /* The font list is placed against it. */
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 8px;
      transform: translateX(-12px);
      transition: transform 0.18s ease;
    }
    #dmna-style-popover.show #dmna-style-popover-inner {
      transform: translateX(0);
    }
    /* Left of the note popover the panel slides in from the right;
       when neither side fits (utils/popover-placement) it stacks under
       the note popover and slides up. Source order matters — these
       rules come AFTER the .show rule so the .is-left.show /
       .is-below.show pairs (same specificity, written later) win the
       cascade. No max-height / overflow here: the popover keeps its natural size and the page
       scrolls to reveal any portion that lands under the keyboard, the
       same way the user already scrolls to reveal off-screen note
       boxes. */
    #dmna-style-popover.is-left #dmna-style-popover-inner {
      transform: translateX(12px);
    }
    #dmna-style-popover.is-below #dmna-style-popover-inner {
      transform: translateY(20px);
    }
    #dmna-style-popover.is-left.show #dmna-style-popover-inner,
    #dmna-style-popover.is-below.show #dmna-style-popover-inner {
      transform: translateX(0);
    }
    .dmna-style-row {
      display: grid;
      gap: 8px;
    }
    .dmna-style-row-3 { grid-template-columns: 1fr 1fr 1fr; }
    .dmna-style-row-2 { grid-template-columns: 1fr 1fr; }
    /* Buttons share the action-button dimensions (padding/font/border/
       radius) from .dmna-popover-btn so the visual weight matches
       what's already on the note popover's bottom row. */
    #dmna-style-popover .dmna-style-btn {
      padding: 10px 0;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: white;
      font-size: 20px;
      font-family: inherit;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      min-width: 0;
      box-sizing: border-box;
      box-shadow: none;
    }
    /* Hover / press feedback uses the popover's blue accent rather
       than a white tint. White text glyphs (B/I/U/S/sub/sup) wash out
       against a bright white-tint bg; the blue family keeps contrast
       intact AND ties the press feedback to the same accent color used
       for .is-active highlights, .dmna-popover-help-link, and the link
       button. */
    @media (hover: hover) {
      #dmna-style-popover .dmna-style-btn:hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-style-popover .dmna-style-btn:active {
      background: rgba(74, 158, 255, 0.40);
    }
    #dmna-style-popover .dmna-style-btn:disabled,
    .dmna-style-select:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    #dmna-style-popover .dmna-style-btn:disabled:hover,
    #dmna-style-popover .dmna-style-btn:disabled:active {
      background: rgba(255, 255, 255, 0.13);
    }
    /* Active highlight = "this tag currently wraps the selection."
       Tap to unwrap that layer. The blue echoes the Preview-link
       color so the popover's active affordances read as one family. */
    #dmna-style-popover .dmna-style-btn.is-active {
      background: rgba(74, 158, 255, 0.28);
      border-color: rgba(74, 158, 255, 0.70);
      box-shadow: inset 0 0 0 1px rgba(74, 158, 255, 0.45);
    }
    @media (hover: hover) {
      #dmna-style-popover .dmna-style-btn.is-active:hover {
        background: rgba(74, 158, 255, 0.36);
      }
    }
    /* Per-tag preview rendering — each button styles its glyph the
       way the tag would render so the user knows the effect before
       tapping. */
    #dmna-style-popover .dmna-style-btn-bold { font-weight: 700; }
    #dmna-style-popover .dmna-style-btn-italic { font-style: italic; }
    #dmna-style-popover .dmna-style-btn-underline { text-decoration: underline; }
    #dmna-style-popover .dmna-style-btn-strike { text-decoration: line-through; }
    /* tn / link / code / ruby — semantic-tag labels share a single
       16px size so the four colored chips read as one weight class,
       with hue / underline / monospace doing the per-tag distinction. */
    #dmna-style-popover .dmna-style-btn-tn {
      font-size: 16px;
      color: rgba(150, 200, 255, 0.95);
    }
    #dmna-style-popover .dmna-style-btn-link {
      font-size: 16px;
      color: #4a9eff;
      text-decoration: underline;
    }
    /* sub / sup — Phase 5 v4.2 additions. The label text itself
       ("sub" / "sup") is shrunk and shifted via asymmetric padding so
       it lands low (sub) or high (sup) inside the same-row S button
       as the centered reference, mirroring the tag's actual rendering. */
    #dmna-style-popover .dmna-style-btn-sub,
    #dmna-style-popover .dmna-style-btn-sup {
      font-size: 11px;
    }
    #dmna-style-popover .dmna-style-btn-sub { padding: 16px 0 4px; }
    #dmna-style-popover .dmna-style-btn-sup { padding: 4px 0 16px; }
    #dmna-style-popover .dmna-style-btn-code {
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 16px;
      color: rgba(255, 200, 130, 0.95);
    }
    #dmna-style-popover .dmna-style-btn-ruby {
      font-size: 16px;
      color: rgba(180, 220, 180, 0.95);
    }
    /* Color row: button is a label + swatch pair in inline-flex.
       Padding tightens vertically vs tag buttons since two pieces of
       content share the same row. */
    #dmna-style-popover .dmna-style-color-text,
    #dmna-style-popover .dmna-style-color-stroke,
    #dmna-style-popover .dmna-style-color-bg {
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 10px;
      font-size: 13px;
      gap: 8px;
    }
    .dmna-style-color-label {
      font-weight: 500;
    }
    .dmna-style-color-swatch {
      display: inline-block;
      width: 22px;
      height: 22px;
      border-radius: 4px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      box-sizing: border-box;
    }
    /* Transparent swatch = the page's background showing through, with
       a diagonal slash so the user can tell at a glance it's not just
       black. */
    .dmna-style-color-transparent {
      background:
        linear-gradient(
          to top right,
          transparent 47%,
          rgba(255, 80, 80, 0.85) 47%,
          rgba(255, 80, 80, 0.85) 53%,
          transparent 53%
        );
    }
    /* The opened list is drawn by the browser, on a light background
       unless told otherwise, while the options inherit the select's
       white text. color-scheme asks for a dark list; the option rule
       covers browsers that ignore it. Phones show their own picker. */
    .dmna-style-select {
      color-scheme: dark;
      width: 100%;
      padding: 10px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: white;
      font-size: 16px;
      /* Height pinned so the 16px text (iOS zoom fix) doesn't grow
         the style popover. */
      height: 38px;
      font-family: inherit;
      cursor: pointer;
      box-sizing: border-box;
      appearance: none;
      -webkit-appearance: none;
      background-image:
        linear-gradient(45deg, transparent 50%, rgba(255,255,255,0.7) 50%),
        linear-gradient(135deg, rgba(255,255,255,0.7) 50%, transparent 50%);
      background-position:
        calc(100% - 16px) 50%,
        calc(100% - 10px) 50%;
      background-size: 6px 6px;
      background-repeat: no-repeat;
    }
    .dmna-style-select:hover { background-color: rgba(255, 255, 255, 0.20); }
    .dmna-style-select option {
      background-color: #1e1e1e;
      color: white;
    }
    /* Labeled select row — small inline label on the left ("Size" /
       "Font") plus the dropdown on the right. The dropdown now
       reflects the currently applied value rather than a placeholder,
       so the label is the only persistent cue for what the menu is. */
    .dmna-style-labeled-select-row {
      display: grid;
      grid-template-columns: 56px 1fr;
      gap: 8px;
      align-items: center;
    }
    /* The Embed view sets sizes with the Size & align row (D20) and
       fonts with the Font row (v6.1, Task 7.3). */
    body.dmna-view-embed #dmna-style-popover .dmna-style-labeled-select-row[data-control="size"],
    body.dmna-view-embed #dmna-style-popover .dmna-style-labeled-select-row[data-control="font"] {
      display: none;
    }
    .dmna-style-select-label {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.7);
      font-weight: 500;
      user-select: none;
    }
    /* Font control (style-popover.buildFontControl): a button that
       looks like the Size select, and a list of its own whose rows are
       drawn in their fonts — a phone's picker shows none of them. */
    #dmna-style-popover .dmna-font-trigger {
      display: block;
      width: 100%;
      height: 38px;
      margin: 0;
      padding: 0 30px 0 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background-color: rgba(255, 255, 255, 0.13);
      background-image:
        linear-gradient(45deg, transparent 50%, rgba(255,255,255,0.7) 50%),
        linear-gradient(135deg, rgba(255,255,255,0.7) 50%, transparent 50%);
      background-position:
        calc(100% - 16px) 50%,
        calc(100% - 10px) 50%;
      background-size: 6px 6px;
      background-repeat: no-repeat;
      color: white;
      font-size: 16px;
      line-height: 36px;
      text-align: left;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
      box-shadow: none;
      box-sizing: border-box;
    }
    @media (hover: hover) {
      #dmna-style-popover .dmna-font-trigger:not(:disabled):hover {
        background-color: rgba(255, 255, 255, 0.20);
      }
      #dmna-style-popover .dmna-font-option:hover {
        background: rgba(255, 255, 255, 0.10);
      }
    }
    #dmna-style-popover .dmna-font-trigger:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    #dmna-style-popover .dmna-font-list {
      position: absolute;
      left: 0;
      right: 0;
      z-index: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 4px 0;
      background: #1e1e1e;
      border: 1px solid rgba(255, 255, 255, 0.32);
      border-radius: 8px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
      box-sizing: border-box;
    }
    #dmna-style-popover .dmna-font-list[hidden] {
      display: none;
    }
    #dmna-style-popover .dmna-font-option {
      display: block;
      width: 100%;
      min-height: 40px;
      margin: 0;
      padding: 4px 12px;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: white;
      font-size: 18px;
      line-height: 1.3;
      text-align: left;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
      box-shadow: none;
      box-sizing: border-box;
    }
    #dmna-style-popover .dmna-font-option[aria-selected="true"] {
      background: rgba(74, 158, 255, 0.30);
    }
    #dmna-style-popover .dmna-font-option:active {
      background: rgba(74, 158, 255, 0.40);
    }
`;
