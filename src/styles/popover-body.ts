/**
 * The note popover body: side buttons, credit line, textarea mirrors
 * (highlight, tag dim), Preview and the Commit row.
 */
export const POPOVER_BODY_STYLES = `
    /* Side buttons, top to bottom. Edit: touch zones, undo, Aa. Embed:
       original view, undo, then touch zones on the Box tab or Aa on
       the Text tab — undo and Aa where they are in Edit. */
    #dmna-popover #dmna-popover-orig { display: none; }
    #dmna-popover.is-embed #dmna-popover-orig { display: flex; }
    #dmna-popover.is-embed #dmna-popover-eye { order: 1; }
    #dmna-popover.is-embed[data-embed-tab="text"] #dmna-popover-eye,
    #dmna-popover.is-embed[data-embed-tab="box"] #dmna-popover-style-toggle {
      display: none;
    }
    #dmna-popover #dmna-popover-orig.is-on {
      border-color: #4a9eff;
      background: rgba(74, 158, 255, 0.30);
    }
    /* The icon says what a tap leaves: the note's box over the picture
       while the note is drawn, the picture alone while it is not. */
    #dmna-popover-orig .dmna-orig-plain,
    #dmna-popover-orig.is-on .dmna-orig-covered { opacity: 0; }
    #dmna-popover-orig.is-on .dmna-orig-plain { opacity: 1; }
    /* "view help" moves from the header to the left end of the credit
       line, which otherwise takes no taps. */
    #dmna-popover.is-embed .dmna-popover-credit {
      display: flex;
      justify-content: space-between;
      align-items: center;
      color: rgba(255, 255, 255, 0.6);
    }
    #dmna-popover .dmna-popover-credit .dmna-popover-help-link {
      position: relative;
      padding: 0;
      font-size: 11px;
      line-height: 10px;
      pointer-events: auto;
    }
    /* The body length follows "view help"; the version stays right. */
    #dmna-popover .dmna-popover-credit .dmna-popover-count {
      margin: 0 auto 0 12px;
      color: rgba(255, 255, 255, 0.6);
      font-size: 11px;
      line-height: 10px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    #dmna-popover .dmna-popover-credit .dmna-popover-count.is-over {
      color: #ff8b8b;
    }
    #dmna-popover .dmna-popover-credit .dmna-popover-help-link::after {
      content: "";
      position: absolute;
      inset: -10px -12px -8px -8px;
    }
    #dmna-popover-input-row {
      /* Containing block for #dmna-popover-highlight. */
      position: relative;
      display: grid;
      grid-template-columns: 1fr 40px;
      gap: 8px;
      align-items: stretch;
    }
    /* Mirror of the textarea's text, laid exactly over it, that tints
       the rendered text while the blocked Aa button is held
       (ui/text-highlight). Absolutely positioned inside the grid, so
       its box is the textarea's grid area and its content can't size
       the row. Both end lines are named: for an absolutely positioned
       grid child an "auto" line means the container's edge, which
       made the mirror as wide as the whole row. Font, padding and
       border widths are copied from the textarea when it is shown. */
    #dmna-popover-highlight {
      position: absolute;
      grid-column: 1 / 2;
      grid-row: 1 / 2;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      margin: 0;
      box-sizing: border-box;
      border-style: solid;
      border-color: transparent;
      overflow: hidden;
      pointer-events: none;
      color: transparent;
      white-space: pre-wrap;
      overflow-wrap: break-word;
      opacity: 0;
      transition: opacity 320ms ease-out;
    }
    #dmna-popover-highlight.is-shown {
      opacity: 1;
      transition: opacity 140ms ease-out;
    }
    /* No padding or border: either would move the text off the
       textarea's. box-shadow draws the outline without taking space. */
    .dmna-text-mark {
      background: rgba(255, 213, 79, 0.4);
      box-shadow: 0 0 0 1px rgba(255, 213, 79, 0.85);
      border-radius: 3px;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
    }
    /* The tag dim (ui/text-highlight, v6.0.1): a second mirror over
       the textarea (the Embed view's text row; the Edit view too since
       v6.1, Task 7.8), which lays a block of
       the textarea's own background (the popover's 30,30,30 under its
       0.4 black, 18,18,18) over every tag, so tags read faint and the
       text stands out. Laid out like #dmna-popover-highlight. Only
       backgrounds: the letters, caret and selection are the
       textarea's, so a 1px drift on a phone only shows at a tag's
       edge. */
    #dmna-popover-tagdim {
      display: none;
      position: absolute;
      grid-column: 1 / 2;
      grid-row: 1 / 2;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      margin: 0;
      box-sizing: border-box;
      border-style: solid;
      border-color: transparent;
      overflow: hidden;
      pointer-events: none;
      color: transparent;
      white-space: pre-wrap;
      overflow-wrap: break-word;
    }
    #dmna-popover:not(.is-embed) #dmna-popover-tagdim.is-on,
    #dmna-popover.is-embed[data-embed-row="text"] #dmna-popover-tagdim.is-on {
      display: block;
    }
    /* No padding or border, as .dmna-text-mark. */
    .dmna-tag-dim {
      background: rgba(18, 18, 18, 0.6);
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
    }
    #dmna-popover-input,
    #dmna-popover-preview {
      grid-column: 1;
      grid-row: 1;
    }
    #dmna-popover-input {
      min-width: 0;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(0, 0, 0, 0.4);
      color: white;
      /* 16px: iOS Safari zooms the page when a focused field is
         smaller. Applies to every text field and select (v5.1). */
      font-size: 16px;
      font-family: inherit;
      line-height: 1.4;
      box-sizing: border-box;
      outline: none;
      resize: none;
      /* Scrolled to its end, the text stops: the page under the
         popover doesn't take over (Task 6.32). */
      overscroll-behavior: contain;
    }
    /* Preview-mode read-only sibling of the textarea (Phase 3, v4.2).
       Matches the textarea's padding/border/font so the swap looks
       like a mode change rather than a layout shift. overflow-wrap
       guards against unbroken markup pushing the popover wider. */
    /* Inside-preview styling that Danbooru applies via its own
       notes.scss but that we'd otherwise miss — the sanitizer keeps
       <tn> as a raw element (NoteSanitizer ALLOWED_ELEMENTS includes
       "tn") and Danbooru styles it via .tn class. We cover both
       the bare-element form and the explicit class form because the
       sanitizer accepts either when the user types markup by hand.
       Color resolves through --note-tn-color → --muted-text-color →
       --grey-4 (#9192a7). */
    #dmna-popover-preview tn,
    #dmna-popover-preview .tn {
      font-size: 0.8em;
      color: #9192a7;
    }
    #dmna-popover-preview {
      /* Containment: note markup may carry position / inset / z-index
         (NoteSanitizer allows them). Without a positioned, paint-
         contained box a previewed note could cover the popover's own
         buttons (v5.1). */
      position: relative;
      isolation: isolate;
      contain: paint;
      min-width: 0;
      /* Matches Danbooru's div.note-body (notes.scss line 13-15) so
         the preview reads as a faithful screenshot of how the note
         will render on the post page: same beige background, black
         text + border, 14 px / 1.25 line-height, 4 px padding. The
         Edit textarea keeps the dark popover theme — only Preview
         crosses over. min-height keeps the cell a roughly textarea-
         sized rectangle so toggling Edit ↔ Preview doesn't visibly
         shift the popover height under the user. */
      min-height: calc(1.25em * 3 + 8px);
      max-height: 240px;
      padding: 4px;
      border: 1px solid #000;
      border-radius: 0;
      background: #ffffee;
      color: #000;
      font-size: 14px;
      font-family: inherit;
      line-height: 1.25;
      box-sizing: border-box;
      overflow-wrap: anywhere;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    /* Preview is display-only: a tap on a rendered link must not
       navigate away from unsaved work. */
    #dmna-popover-preview a { pointer-events: none; }
    #dmna-popover-input:focus { border-color: #0073ff; }
    #dmna-popover-side-stack {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    #dmna-popover.is-embed #dmna-popover-side-stack { gap: 8px; }
    #dmna-popover .dmna-popover-side-btn {
      flex: 1;
      border-radius: 6px;
      border: 1px solid var(--dmna-ctl-line);
      background: rgba(255, 255, 255, 0.06);
      color: white;
      font-size: 18px;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      box-shadow: none;
      /* min-height anchors each side-stack button to its 2-button-era
         size so adding the 3rd button (Aa, v4.2 Phase 4) grows the
         input row vertically instead of shrinking the existing
         buttons. The textarea sits in the same grid row with
         align-items: stretch, so it follows the side stack's height
         and the user gets a taller writing area for free. */
      min-height: 36px;
    }
    /* Generic press feedback for side-stack buttons (covers Aa; the
       eye and undo IDs below override with their own variants).
       Uses the popover's blue accent rather than a white tint so the
       white "Aa" / undo icons stay legible at peak press. */
    @media (hover: hover) {
      #dmna-popover .dmna-popover-side-btn:hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-popover-side-btn:active {
      background: rgba(74, 158, 255, 0.26);
    }
    /* Eye uses pointer events for press-and-hold, so it overrides
       touch-action to disable scroll/zoom while held. */
    #dmna-popover #dmna-popover-eye { touch-action: none; }
    #dmna-popover-eye .dmna-zone-icon,
    #dmna-popover-orig .dmna-orig-icon,
    #dmna-popover-undo .dmna-undo-icon {
      display: block;
      margin: 0 auto;
      pointer-events: none;
    }
    #dmna-popover #dmna-popover-eye:active,
    #dmna-popover #dmna-popover-eye.is-pressed {
      background: rgba(74, 158, 255, 0.30);
    }
    #dmna-popover #dmna-popover-undo:active {
      background: rgba(74, 158, 255, 0.30);
    }
    /* Disabled state for the popover's interactive controls — used when
       the active note is soft-deleted, leaving only undo (highlighted) live. */
    #dmna-popover-input:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    #dmna-popover .dmna-popover-side-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    #dmna-popover .dmna-popover-side-btn:disabled:hover,
    #dmna-popover .dmna-popover-side-btn:disabled:active {
      background: rgba(255, 255, 255, 0.06);
    }
    /* Aa with a selection that cuts into a tag: reads as off, but it
       still takes a press, which marks the rendered text. No panning
       under the finger while it is held, like the touch-zone button. */
    #dmna-popover #dmna-popover-style-toggle.is-blocked {
      opacity: 0.4;
      cursor: help;
      touch-action: none;
    }
    /* Aa with nothing selected: off to the eye as well, but a press
       still arrives and says to select some text first. */
    #dmna-popover #dmna-popover-style-toggle.is-empty {
      opacity: 0.4;
      cursor: help;
    }
    #dmna-popover #dmna-popover-style-toggle.is-empty:active,
    #dmna-popover #dmna-popover-style-toggle.is-blocked:active {
      opacity: 0.75;
    }
    /* Overrides Danbooru's global button:disabled (cursor: wait + hover
       background), which would read as "busy" rather than "unavailable". */
    .dmna-popover-btn:disabled,
    .dmna-popover-btn:disabled:active {
      background: var(--form-button-background, #e8e8ec);
      color: var(--form-button-disabled-text-color, #777892);
      opacity: 0.6;
      cursor: not-allowed;
      box-shadow: none;
    }
    /* Highlighted undo on a soft-deleted note — accents the only live
       action so the user knows their next move is "undo to restore." */
    #dmna-popover #dmna-popover-undo.is-highlighted {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.22);
      color: #ffb74d;
    }
    #dmna-popover #dmna-popover-undo.is-highlighted:active {
      background: rgba(255, 152, 0, 0.36);
    }
    #dmna-popover-buttons {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr 1fr;
      gap: 8px;
      margin-top: 10px;
    }
    /* Text buttons in Danbooru's form-button colors (follow the site
       theme; fallbacks are the light-theme values) so the popover reads
       like the native note dialog. Height stays a touch target — the
       native 24 px buttons are too small for thumbs (v5.1). */
    .dmna-popover-btn {
      min-height: 36px;
      padding: 0;
      border-radius: 3px;
      border: 1px solid var(--form-button-border-color, #d1d1da);
      background: var(--form-button-background, #e8e8ec);
      color: var(--form-button-text-color, #1e1e2c);
      font-size: 13px;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
    }
    .dmna-popover-btn:active {
      background: var(--form-button-active-background, #d1d1da);
    }

    /* Footer credit line — script identity at popover bottom. 10px is
       intentionally below typical body-text minimums; this is glance-
       only "what is this?" info, not something we expect users to read
       during their typing flow. Right-aligned + muted so it sits out
       of the way of the action buttons just above. */
    .dmna-popover-credit {
      font-size: 10px;
      color: rgba(255, 255, 255, 0.4);
      text-align: right;
      margin-top: 6px;
      line-height: 1;
      user-select: none;
      pointer-events: none;
    }
    /* Delete sits next to Cancel; a dark red label (≥ 4.5:1 on both
       theme button greys) marks the destructive one. */
    .dmna-popover-btn[data-action="delete"]:not(:disabled) {
      color: #b71c1c;
    }
    /* christmas_night's buttons are dark red themselves (red-7, red-6
       hovered, red-8 pressed): a light red label, ≥ 4.5:1 on all three. */
    body[data-current-user-theme="christmas_night"]
      .dmna-popover-btn[data-action="delete"]:not(:disabled) {
      color: #ffd6d6;
    }
`;
