import {TAG_POPOVER_WIDTH} from '../config';

/** Sending: the send lock, the Confirm (tag) popover and the error modal. */
export const CONFIRM_STYLES = `
    /* Phase 4 (D11): Confirm in-flight UI lock. Pointer events off on
       boxes + popover + floating button so any stray tap/drag is a
       no-op while requests are in flight. The ⏳ icon stays visible
       (pointer-events: none doesn't hide). */
    body.dmna-sending .dmna-note-box,
    body.dmna-sending #dmna-popover,
    body.dmna-sending #dmna-float-btn {
      pointer-events: none !important;
    }

    /* Hide the floating button while a note popover is open so an
       accidental tap on the button (which on mobile sits at the same
       bottom-right region as the popover's lower-right buttons) can't
       open the arc menu and let the user fire ✓ Confirm prematurely.
       Reuses the existing opacity/visibility transition on the button. */
    body.dmna-note-popover-open #dmna-float-btn {
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }

    /* Phase 4 (D9): tag popover — anchored to the LEFT of the floating
       button with a rightward-pointing arrow. The earlier "above Confirm"
       anchor overflowed the right edge of the viewport when the floating
       button sat near the screen edge (which it does by default), so the
       anchor was moved to the floating button itself. Counter-scaled by
       visualViewport like the active-note popover so the visual size
       stays constant across pinch zoom. */
    #dmna-tag-popover {
      position: absolute;
      left: 0; top: 0;
      width: ${TAG_POPOVER_WIDTH}px;
      --dmna-tp-bg: rgba(30, 30, 30, 0.96);
      --dmna-tp-border: rgba(255, 255, 255, 0.18);
      --dmna-tp-shadow: rgba(0, 0, 0, 0.6);
      --dmna-tp-text: #ffffff;
      --dmna-tp-muted: #dddddd;
      --dmna-tp-new: #81c784;
      --dmna-tp-edited: #ffd54f;
      --dmna-tp-moved: #64b5f6;
      --dmna-tp-deleted: #ff8b8b;
      --dmna-tp-embed: #ce93d8;
      --dmna-tp-row-bg: rgba(255, 255, 255, 0.06);
      --dmna-tp-track: rgba(255, 255, 255, 0.22);
      --dmna-tp-track-on: rgba(46, 204, 113, 0.85);
      --dmna-tp-btn-bg: rgba(255, 255, 255, 0.13);
      --dmna-tp-btn-border: rgba(255, 255, 255, 0.32);
      background: var(--dmna-tp-bg);
      border: 1px solid var(--dmna-tp-border);
      border-radius: 10px;
      padding: 12px;
      z-index: 11500;
      box-shadow: 0 8px 24px var(--dmna-tp-shadow);
      color: var(--dmna-tp-text);
      display: none;
      box-sizing: border-box;
      font-size: 14px;
      transform-origin: 0 0;
      will-change: transform;
    }
    #dmna-tag-popover.show { display: block; }
    /* The Confirm popover follows the site theme (v5.2.1): dark above
       by default, light on Danbooru's light themes. "auto" never reaches
       here, Danbooru resolves it to one of the others on the body.
       Every label color keeps 4.5:1 on its background. */
    body[data-current-user-theme="light"] #dmna-tag-popover,
    body[data-current-user-theme="pumpkin_spice"] #dmna-tag-popover,
    body[data-current-user-theme="candy_cane"] #dmna-tag-popover {
      --dmna-tp-bg: rgba(255, 255, 255, 0.97);
      --dmna-tp-border: rgba(0, 0, 0, 0.2);
      --dmna-tp-shadow: rgba(0, 0, 0, 0.28);
      --dmna-tp-text: #000000;
      --dmna-tp-muted: #555555;
      --dmna-tp-new: #2e7d32;
      --dmna-tp-edited: #9a5b00;
      --dmna-tp-moved: #1565c0;
      --dmna-tp-deleted: #c62828;
      --dmna-tp-embed: #7b1fa2;
      --dmna-tp-row-bg: rgba(0, 0, 0, 0.04);
      --dmna-tp-track: rgba(0, 0, 0, 0.25);
      --dmna-tp-track-on: #27ae60;
      --dmna-tp-btn-bg: rgba(0, 0, 0, 0.06);
      --dmna-tp-btn-border: rgba(0, 0, 0, 0.3);
    }

    /* Right-pointing arrow at popover bottom-right, aligned with the
       floating button's vertical center. Offset 12px from popover
       bottom = (BTN_SIZE/2) − arrow_half = 20 − 8: when the popover's
       bottom edge sits at the floating button's bottom edge, this puts
       the arrow's vertical midpoint at the button's vertical midpoint. */
    #dmna-tag-popover-arrow {
      position: absolute;
      right: -8px;
      bottom: 12px;
      width: 0; height: 0;
      border-style: solid;
      border-width: 8px 0 8px 8px;
      border-color: transparent transparent transparent var(--dmna-tp-bg);
      pointer-events: none;
    }

    /* Send summary (v5.1): what Confirm is about to do, above the tags. */
    .dmna-tag-popover-summary {
      font-size: 13px;
      color: var(--dmna-tp-muted);
      margin-bottom: 10px;
    }
    /* One color per kind of change, on the label only: the counts keep
       the popover's own text color (white on dark, black on light).
       Deleted stays the only bold one, so the destructive part of a
       send still stands out. */
    .dmna-tag-popover-summary-new { color: var(--dmna-tp-new); }
    .dmna-tag-popover-summary-edited { color: var(--dmna-tp-edited); }
    .dmna-tag-popover-summary-moved { color: var(--dmna-tp-moved); }
    .dmna-tag-popover-summary-deleted {
      color: var(--dmna-tp-deleted);
      font-weight: bold;
    }
    .dmna-tag-popover-summary-count { color: var(--dmna-tp-text); }
    /* The post's flag and the notes that only got a box (v6.0): each a
       line of its own under the note counts. */
    .dmna-tag-popover-summary-flag { margin-top: 2px; }
    .dmna-tag-popover-summary-flag:first-child { margin-top: 0; }
    .dmna-tag-popover-summary-embed { color: var(--dmna-tp-embed); }
    .dmna-tag-popover-summary-box { color: var(--dmna-tp-embed); }
    /* A Confirm for the flag alone (v6.0). */
    .dmna-tag-popover-summary-none { color: var(--dmna-tp-muted); }

    /* Embed notes switch (v6.0 §3.5), above the tags. */
    .dmna-tag-popover-embed { margin-bottom: 12px; }
    .dmna-tag-popover-embed-notice {
      margin-top: 4px;
      font-size: 12px;
      color: var(--dmna-tp-muted);
    }

    .dmna-tag-popover-header {
      font-size: 14px;
      font-weight: bold;
      margin-bottom: 10px;
      color: var(--dmna-tp-text);
    }

    #dmna-tag-popover-toggles {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 12px;
    }

    /* Tag toggle row — label on the left, iOS-style pill switch on the
       right. The whole row is a <button>, so clicks anywhere on it flip
       the state. Inner spans use pointer-events: none so the click
       target is always the button itself. */
    /* Tag row container — non-interactive div, NOT a button. v3.1.9 +
       v3.1.10 tried to fight native <button> rendering on Android via
       appearance: none + tap-highlight + outline; some browsers still
       leaked a bright-white background on tap/focus that hid the white
       label text. v3.1.11 sidesteps the whole class of issues by
       moving the click target onto the inner pill button only — the
       row itself never receives :focus / :active / tap-highlight. */
    .dmna-tag-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      padding: 8px 12px;
      border-radius: 6px;
      border: 1px solid var(--dmna-tp-border);
      background: var(--dmna-tp-row-bg);
      color: var(--dmna-tp-text);
      font-size: 13px;
      user-select: none;
      box-sizing: border-box;
    }
    /* Forced-on state: rule 3 (check_translation or partially_translated
       implies translation_request) locks translation_request ON. The
       inner switch button itself carries the disabled attr; this class on the
       row drives the visual cue (reduced opacity). */
    .dmna-tag-row.is-disabled {
      opacity: 0.7;
    }
    .dmna-tag-label {
      flex: 1;
      text-align: left;
    }
    /* Pill switch button — the actual click target. Padding expands the
       hit area beyond the 36x20 visual pill (final hit zone ~52x36);
       not quite the 44x44 mobile guideline but sized for a popover
       used briefly during the Confirm flow, not a primary action.
       The id is there for its weight: Danbooru paints every hovered,
       pressed or disabled \`button\` (button:not(:disabled):hover), and
       that outranks a class. */
    #dmna-tag-popover .dmna-tag-switch-btn {
      appearance: none;
      -webkit-appearance: none;
      -webkit-tap-highlight-color: transparent;
      outline: none;
      border: none;
      background: transparent;
      color: inherit;
      box-shadow: none;
      padding: 8px;
      margin: -8px -8px -8px 0;
      cursor: pointer;
      touch-action: manipulation;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }
    #dmna-tag-popover .dmna-tag-switch-btn:disabled {
      cursor: not-allowed;
    }
    /* Pill switch: 36x20 track + 16x16 thumb. ON = green track + thumb
       slides to the right; OFF = neutral track + thumb on the left. */
    .dmna-tag-switch {
      position: relative;
      width: 36px;
      height: 20px;
      border-radius: 999px;
      background: var(--dmna-tp-track);
      transition: background 0.14s;
      pointer-events: none;
    }
    .dmna-tag-row.is-on .dmna-tag-switch {
      background: var(--dmna-tp-track-on);
    }
    .dmna-tag-switch-thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
      transition: transform 0.14s;
      pointer-events: none;
    }
    .dmna-tag-row.is-on .dmna-tag-switch-thumb {
      transform: translateX(16px);
    }

    #dmna-tag-popover-buttons {
      display: flex;
      gap: 6px;
      justify-content: flex-end;
    }
    #dmna-tag-popover .dmna-tag-popover-btn {
      padding: 6px 14px;
      border-radius: 6px;
      border: 1px solid var(--dmna-tp-btn-border);
      background: var(--dmna-tp-btn-bg);
      color: var(--dmna-tp-text);
      font-size: 13px;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      box-shadow: none;
    }
    @media (hover: hover) {
      #dmna-tag-popover .dmna-tag-popover-btn:hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-tag-popover .dmna-tag-popover-btn:active {
      background: rgba(74, 158, 255, 0.36);
    }
    /* Primary action (Submit) — Danbooru convention: primary first. */
    #dmna-tag-popover .dmna-tag-popover-btn[data-action="submit"] {
      border-color: rgba(0, 115, 255, 0.6);
      background: rgba(0, 115, 255, 0.45);
    }
    @media (hover: hover) {
      #dmna-tag-popover .dmna-tag-popover-btn[data-action="submit"]:hover {
        background: rgba(0, 115, 255, 0.55);
      }
    }
    #dmna-tag-popover .dmna-tag-popover-btn[data-action="submit"]:active {
      background: rgba(0, 115, 255, 0.65);
    }
    /* v6.6: nothing to send yet (no note changes, Embed notes as on
       the server). Pressed, it says so; listed with :hover and
       :active so neither tints it. */
    #dmna-tag-popover .dmna-tag-popover-btn[data-action="submit"].is-disabled,
    #dmna-tag-popover
      .dmna-tag-popover-btn[data-action="submit"].is-disabled:hover,
    #dmna-tag-popover
      .dmna-tag-popover-btn[data-action="submit"].is-disabled:active {
      background: rgba(0, 115, 255, 0.45);
      opacity: 0.4;
      cursor: default;
    }

    /* Phase 4 (D12): error modal — same backdrop/card pattern as tag
       modal. Shows failure summary + Retry / Cancel. */
    #dmna-error-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.5);
      z-index: 11500;
      display: none;
    }
    #dmna-error-modal-backdrop.show { display: block; }

    #dmna-error-modal {
      position: fixed;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: 360px;
      max-width: calc(100vw - 32px);
      max-height: calc(100vh - 64px);
      background: rgba(30, 30, 30, 0.96);
      border: 1px solid rgba(229, 57, 53, 0.4);
      border-radius: 10px;
      padding: 16px;
      z-index: 11501;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6);
      color: white;
      display: none;
      box-sizing: border-box;
      font-size: 13px;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    #dmna-error-modal.show { display: block; }

    .dmna-error-modal-header {
      font-size: 15px;
      font-weight: bold;
      color: #ff8b8b;
      margin-bottom: 8px;
    }
    .dmna-error-modal-summary {
      color: #cccccc;
      margin-bottom: 12px;
    }
    .dmna-error-modal-list {
      max-height: 240px;
      overflow-y: auto;
      overscroll-behavior: contain;
      margin-bottom: 16px;
      padding: 8px;
      background: rgba(0, 0, 0, 0.3);
      border-radius: 6px;
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 12px;
      line-height: 1.5;
    }
    .dmna-error-modal-list-item {
      color: #f0c0c0;
      word-break: break-word;
    }
    .dmna-error-modal-list-item + .dmna-error-modal-list-item {
      margin-top: 4px;
    }
    #dmna-error-modal-buttons {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
    #dmna-error-modal .dmna-error-modal-btn {
      padding: 8px 18px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: white;
      font-size: 14px;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      box-shadow: none;
    }
    @media (hover: hover) {
      #dmna-error-modal .dmna-error-modal-btn:hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-error-modal .dmna-error-modal-btn:active {
      background: rgba(74, 158, 255, 0.36);
    }
    #dmna-error-modal .dmna-error-modal-btn[data-action="retry"] {
      border-color: rgba(0, 115, 255, 0.6);
      background: rgba(0, 115, 255, 0.45);
    }
    @media (hover: hover) {
      #dmna-error-modal .dmna-error-modal-btn[data-action="retry"]:hover {
        background: rgba(0, 115, 255, 0.55);
      }
    }
    #dmna-error-modal .dmna-error-modal-btn[data-action="retry"]:active {
      background: rgba(0, 115, 255, 0.65);
    }
`;
