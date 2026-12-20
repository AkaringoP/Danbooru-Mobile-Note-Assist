/** The style panel's sub-modals: link, ruby, color and stroke pickers. */
export const PICKER_STYLES = `
    /* Link sub-popover (Phase 5, v4.2) — inline modal mounted as a
       child of #dmna-popover so it inherits the popover's transform/
       scale automatically. Triggered from the style popover's <a>
       button to collect a URL for wrapping the textarea selection.
       The dim overlay covers the note popover area only, not the
       full viewport — the user's focus stays on the note they were
       editing rather than the whole page being dimmed for a single
       link prompt. */
    #dmna-link-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.4);
      border-radius: 9px;
      z-index: 1;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
    }
    #dmna-link-overlay.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-link-modal {
      position: absolute;
      left: 16px;
      right: 16px;
      top: 50%;
      transform: translateY(-50%);
      display: grid;
      grid-template-columns: 1fr 40px;
      gap: 8px;
      align-items: stretch;
      background: rgba(40, 40, 40, 0.98);
      border: 1px solid rgba(255, 255, 255, 0.28);
      border-radius: 8px;
      padding: 10px;
      z-index: 2;
      box-sizing: border-box;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
    }
    #dmna-link-modal.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-link-modal-input {
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(0, 0, 0, 0.4);
      color: white;
      font-size: 16px;
      font-family: inherit;
      line-height: 1.4;
      box-sizing: border-box;
      outline: none;
      width: 100%;
      min-width: 0;
    }
    #dmna-link-modal-input:focus {
      border-color: #0073ff;
    }
    #dmna-link-modal-confirm {
      padding: 10px 0;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: #f0f0f0;
      font-size: 20px;
      font-family: inherit;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      min-height: 36px;
      box-sizing: border-box;
      box-shadow: none;
    }
    #dmna-link-modal-confirm:active {
      background: rgba(74, 158, 255, 0.36);
    }

    /* Color picker (Phase 5, v4.2) — inline modal mounted as a child
       of #dmna-popover, mirroring the link-popover pattern. 14-swatch
       grid (7×2) + HEX input row. z-index above the link modal so the
       two layer cleanly when both are wired (in practice only one is
       shown at a time — the user picks color OR enters a link, not
       both in the same gesture). */
    #dmna-color-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.4);
      border-radius: 9px;
      z-index: 3;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
    }
    #dmna-color-overlay.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-color-modal {
      position: absolute;
      left: 16px;
      right: 16px;
      top: 50%;
      transform: translateY(-50%);
      background: rgba(40, 40, 40, 0.98);
      border: 1px solid rgba(255, 255, 255, 0.28);
      border-radius: 8px;
      padding: 12px;
      z-index: 4;
      box-sizing: border-box;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
    }
    #dmna-color-modal.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-color-swatches {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }
    #dmna-popover .dmna-color-swatch {
      width: 100%;
      aspect-ratio: 1;
      border-radius: 4px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      cursor: pointer;
      padding: 0;
      color: inherit;
      box-sizing: border-box;
      box-shadow: none;
      transition: transform 0.08s ease;
    }
    #dmna-popover .dmna-color-swatch:hover {
      transform: scale(1.08);
      border-color: rgba(255, 255, 255, 0.6);
    }
    #dmna-popover .dmna-color-swatch:active {
      transform: scale(0.92);
    }
    /* Transparent swatch — diagonal red slash on a transparent ground,
       matching the style popover's color-row button. Used as the
       "remove this property" swatch in the BG and Stroke pickers. */
    .dmna-color-swatch-transparent {
      background:
        linear-gradient(
          to top right,
          transparent 47%,
          rgba(255, 80, 80, 0.85) 47%,
          rgba(255, 80, 80, 0.85) 53%,
          transparent 53%
        ) !important;
    }
    /* It stands left of the HEX field, as tall as the field. */
    #dmna-popover .dmna-color-swatch.dmna-color-swatch-transparent {
      flex: none;
      width: 40px;
      aspect-ratio: auto;
      border-radius: 6px;
    }
    #dmna-color-input-row {
      display: flex;
      gap: 8px;
      align-items: stretch;
    }
    #dmna-color-hex {
      flex: 1;
      min-width: 0;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(0, 0, 0, 0.4);
      color: white;
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 16px;
      line-height: 1.4;
      box-sizing: border-box;
      outline: none;
      width: 100%;
      min-width: 0;
    }
    #dmna-color-hex:focus {
      border-color: #0073ff;
    }
    #dmna-color-hex.is-invalid {
      border-color: #e53935;
    }
    #dmna-color-apply {
      flex: none;
      width: 40px;
      padding: 10px 0;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: #f0f0f0;
      font-size: 20px;
      font-family: inherit;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      min-height: 36px;
      box-sizing: border-box;
      box-shadow: none;
    }
    #dmna-color-apply:active {
      background: rgba(74, 158, 255, 0.36);
    }
    #dmna-color-apply:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    /* Stroke picker (Phase 5, v4.2 D19) — same overlay/modal pattern
       as color-picker plus a collapsible Advanced section for thickness
       and per-side controls. Swatch tiles reuse .dmna-color-swatch so
       the two pickers share visual rhythm. */
    #dmna-stroke-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.4);
      border-radius: 9px;
      z-index: 3;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
    }
    #dmna-stroke-overlay.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-stroke-modal {
      position: absolute;
      left: 16px;
      right: 16px;
      top: 50%;
      transform: translateY(-50%);
      background: rgba(40, 40, 40, 0.98);
      border: 1px solid rgba(255, 255, 255, 0.28);
      border-radius: 8px;
      padding: 12px;
      z-index: 4;
      box-sizing: border-box;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
      max-height: calc(100% - 32px);
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    #dmna-stroke-modal.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-stroke-swatches {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }
    #dmna-stroke-input-row {
      display: flex;
      gap: 8px;
      align-items: stretch;
      margin-bottom: 8px;
    }
    #dmna-stroke-hex {
      flex: 1;
      min-width: 0;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(0, 0, 0, 0.4);
      color: white;
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 16px;
      line-height: 1.4;
      box-sizing: border-box;
      outline: none;
      width: 100%;
      min-width: 0;
    }
    #dmna-stroke-hex:focus {
      border-color: #0073ff;
    }
    #dmna-stroke-hex.is-invalid {
      border-color: #e53935;
    }
    #dmna-stroke-apply {
      flex: none;
      width: 40px;
      padding: 10px 0;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: #f0f0f0;
      font-size: 20px;
      font-family: inherit;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      min-height: 36px;
      box-sizing: border-box;
      box-shadow: none;
    }
    #dmna-stroke-apply:active {
      background: rgba(74, 158, 255, 0.36);
    }
    #dmna-stroke-apply:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    #dmna-stroke-advanced-toggle {
      background: transparent;
      border: none;
      color: #4a9eff;
      font-size: 13px;
      font-family: inherit;
      padding: 4px 0;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      text-decoration: none;
      width: 100%;
      text-align: left;
      box-shadow: none;
    }
    #dmna-stroke-advanced-toggle:hover {
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    #dmna-stroke-advanced {
      display: none;
      margin-top: 4px;
      padding-top: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
    }
    #dmna-stroke-advanced.is-open {
      display: block;
    }
    .dmna-stroke-advanced-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 8px;
    }
    .dmna-stroke-advanced-row:last-child {
      margin-bottom: 0;
    }
    .dmna-stroke-custom {
      margin-top: 4px;
      font-size: 13px;
      color: #ffe066;
    }
    .dmna-stroke-custom[hidden] {
      display: none;
    }
    .dmna-stroke-advanced-label {
      flex: 0 0 70px;
      font-size: 13px;
      color: rgba(255, 255, 255, 0.7);
    }
    .dmna-stroke-thickness-group {
      display: flex;
      gap: 4px;
    }
    #dmna-stroke-modal .dmna-stroke-thickness-btn {
      padding: 6px 12px;
      border-radius: 4px;
      border: 1px solid rgba(255, 255, 255, 0.24);
      background: rgba(255, 255, 255, 0.06);
      color: rgba(255, 255, 255, 0.85);
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      touch-action: manipulation;
      box-shadow: none;
    }
    #dmna-stroke-modal .dmna-stroke-thickness-btn.is-active {
      background: rgba(74, 158, 255, 0.28);
      border-color: rgba(74, 158, 255, 0.7);
      color: white;
    }
    .dmna-stroke-sides-group {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 4px 12px;
      flex: 1;
    }
    .dmna-stroke-side-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.85);
      cursor: pointer;
      user-select: none;
    }
    .dmna-stroke-side-label input[type="checkbox"] {
      cursor: pointer;
      margin: 0;
    }

    /* Ruby modal (Phase 5, v4.2) — inline modal mounted as a child of
       #dmna-popover, mirroring link-popover layout (single-line input
       + ✔ Apply button). Collects the reading text (furigana /
       pronunciation gloss) used inside the <rt> annotation. z-index
       5/6 places it above stroke (3/4) and color (3/4); pickers are
       mutually exclusive in practice so the stacking just keeps the
       ordering unambiguous. */
    #dmna-ruby-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.4);
      border-radius: 9px;
      z-index: 5;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
    }
    #dmna-ruby-overlay.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-ruby-modal {
      position: absolute;
      left: 16px;
      right: 16px;
      top: 50%;
      transform: translateY(-50%);
      display: grid;
      grid-template-columns: 1fr 40px;
      gap: 8px;
      align-items: stretch;
      background: rgba(40, 40, 40, 0.98);
      border: 1px solid rgba(255, 255, 255, 0.28);
      border-radius: 8px;
      padding: 10px;
      z-index: 6;
      box-sizing: border-box;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.08s ease;
    }
    #dmna-ruby-modal.show {
      opacity: 1;
      pointer-events: auto;
    }
    #dmna-ruby-modal-input {
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(0, 0, 0, 0.4);
      color: white;
      font-size: 16px;
      font-family: inherit;
      line-height: 1.4;
      box-sizing: border-box;
      outline: none;
      width: 100%;
      min-width: 0;
    }
    #dmna-ruby-modal-input:focus {
      border-color: #0073ff;
    }
    #dmna-ruby-modal-confirm {
      padding: 10px 0;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: #f0f0f0;
      font-size: 20px;
      font-family: inherit;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      min-height: 36px;
      box-sizing: border-box;
      box-shadow: none;
    }
    #dmna-ruby-modal-confirm:active {
      background: rgba(74, 158, 255, 0.36);
    }

    /* Eyedropper of the color and stroke pickers (v6.6, Task 7.28),
       left of the HEX field, as wide as the ✔ beside it. Waiting for
       a tap on the image it is on, like the Embed Color row's. */
    #dmna-popover .dmna-picker-eyedrop {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      min-height: 36px;
      margin: 0;
      padding: 0;
      box-sizing: border-box;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.32);
      background: rgba(255, 255, 255, 0.13);
      color: #f0f0f0;
      cursor: pointer;
      box-shadow: none;
      user-select: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-picker-eyedrop .dmna-eyedrop-icon {
      display: block;
      pointer-events: none;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-picker-eyedrop:not(:disabled):hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-picker-eyedrop:not(:disabled):active {
      background: rgba(74, 158, 255, 0.36);
    }
    #dmna-popover .dmna-picker-eyedrop.is-on {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.16);
      box-shadow: inset 0 0 0 1px #ff9800;
    }
    #dmna-popover .dmna-picker-eyedrop.is-busy {
      cursor: progress;
      opacity: 0.6;
    }
    #dmna-popover .dmna-picker-eyedrop:disabled {
      cursor: not-allowed;
      opacity: 0.4;
    }
`;
