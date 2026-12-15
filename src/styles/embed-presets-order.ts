/** Embed Box tab rows: Presets and Order. */
export const EMBED_PRESET_ORDER_STYLES = `
    /* Box › Presets (ui/embed-presets): four slots (Recent and three of
       the user's) over Save · Clear · Copy · Apply to others.
       2 + 76 + 12 + 44 in the 150px pane. */
    #dmna-popover.is-embed[data-embed-row="presets"] .dmna-embed-pane[data-row="presets"],
    #dmna-popover.is-embed .dmna-embed-pane[data-row="presets"].dmna-leaving {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-top: 2px;
    }
    #dmna-popover .dmna-preset-slots,
    #dmna-popover .dmna-preset-actions {
      display: flex;
      gap: 8px;
    }
    #dmna-popover .dmna-preset-slot,
    #dmna-popover .dmna-preset-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      line-height: 1;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    /* Four slots fill the line; with more, each is 58 px, the fifth
       shows its edge and the line scrolls sideways (Task 6.32). The
       line is its own scroller, so it pans inside the pane, which
       doesn't. */
    #dmna-popover .dmna-preset-slots {
      overflow-x: auto;
      overscroll-behavior: contain;
      touch-action: pan-x pinch-zoom;
      scrollbar-width: none;
    }
    #dmna-popover .dmna-preset-slots::-webkit-scrollbar { display: none; }
    /* A mouse drag scrolling the line (utils/strip-scroll), Task 7.10. */
    #dmna-popover .dmna-preset-slots.is-drag-scrolling,
    #dmna-popover .dmna-preset-slots.is-drag-scrolling .dmna-preset-slot {
      cursor: grabbing;
    }
    #dmna-popover .dmna-preset-slots.is-drag-scrolling .dmna-preset-slot:not(:disabled) {
      background: rgba(255, 255, 255, 0.06);
    }
    #dmna-popover .dmna-preset-slot {
      flex: 1 0 58px;
      flex-direction: column;
      -webkit-user-select: none;
      user-select: none;
      -webkit-touch-callout: none;
      gap: 6px;
      height: 76px;
      padding: 4px 2px;
    }
    #dmna-popover .dmna-preset-btn {
      flex: auto;
      height: 44px;
      padding: 0 6px;
      font-size: 13px;
      white-space: nowrap;
    }
    #dmna-popover .dmna-preset-thumb {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 52px;
      height: 38px;
      box-sizing: border-box;
      padding: 2px 4px;
      border: 1px solid rgba(255, 255, 255, 0.5);
      overflow: hidden;
    }
    #dmna-popover .dmna-preset-thumb.is-empty {
      border-style: dashed;
      background: transparent;
    }
    #dmna-popover .dmna-preset-thumb.is-empty .dmna-preset-aa { display: none; }
    /* Readable on any box color, like the Order row's. */
    #dmna-popover .dmna-preset-aa {
      font-size: 11px;
      font-weight: bold;
      line-height: 1;
      color: white;
      mix-blend-mode: difference;
    }
    #dmna-popover .dmna-preset-name {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12px;
      color: #ccc;
    }
    #dmna-popover .dmna-preset-slot.is-current {
      border-color: #ff9800;
    }
    #dmna-popover .dmna-preset-btn.is-on {
      border-color: #ff9800;
      background: rgba(255, 152, 0, 0.2);
      color: #ffb74d;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-preset-slot:not(:disabled):hover {
        background: rgba(74, 158, 255, 0.18);
      }
      #dmna-popover .dmna-preset-btn:not(:disabled):not(.is-on):hover {
        background: rgba(74, 158, 255, 0.18);
      }
    }
    #dmna-popover .dmna-preset-slot:not(:disabled):active,
    #dmna-popover .dmna-preset-btn:not(:disabled):active {
      background: rgba(74, 158, 255, 0.3);
    }
    #dmna-popover .dmna-preset-slot:disabled,
    #dmna-popover .dmna-preset-btn:disabled {
      cursor: default;
      opacity: 0.35;
    }
    /* Box › Order (ui/embed-order): 52px rows with 44px buttons, two
       whole and most of a third in the 150px pane; the list scrolls,
       not the pane. */
    #dmna-popover .dmna-order-list {
      position: relative;
      height: 100%;
      overflow-y: auto;
      overscroll-behavior: contain;
      touch-action: pan-y;
    }
    #dmna-popover .dmna-order-list[hidden],
    #dmna-popover .dmna-order-empty[hidden] { display: none; }
    #dmna-popover .dmna-order-row {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 52px;
      box-sizing: border-box;
      padding: 0 2px 0 4px;
      border-left: 3px solid transparent;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      cursor: pointer;
      /* A row is held to drag it (Task 7.4): no text selection, no
         callout under the finger. */
      -webkit-user-select: none;
      user-select: none;
      -webkit-touch-callout: none;
    }
    /* The lifted row follows the pointer over the others, opaque, and
       picked or not (the list in the selector outranks .is-picked). */
    #dmna-popover .dmna-order-list .dmna-order-row.is-lifted {
      position: relative;
      z-index: 1;
      background: rgb(30, 30, 30);
      box-shadow: inset 0 0 0 2px #ff9800, 0 4px 12px rgba(0, 0, 0, 0.6);
      cursor: grabbing;
    }
    #dmna-popover .dmna-order-list .dmna-order-row.is-self.is-lifted {
      background: linear-gradient(rgba(255, 152, 0, 0.12), rgba(255, 152, 0, 0.12)),
        rgb(30, 30, 30);
    }
    #dmna-popover .dmna-order-list.is-sorting .dmna-order-row:not(.is-lifted) {
      transition: transform 150ms ease;
    }
    @media (prefers-reduced-motion: reduce) {
      #dmna-popover .dmna-order-list.is-sorting .dmna-order-row:not(.is-lifted) {
        transition: none;
      }
    }
    #dmna-popover .dmna-order-row.is-self {
      border-left-color: #ff9800;
      background: rgba(255, 152, 0, 0.12);
    }
    #dmna-popover .dmna-order-row.is-picked {
      background: rgba(255, 200, 0, 0.24);
    }
    #dmna-popover .dmna-order-slot {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 26px;
    }
    #dmna-popover .dmna-order-thumb {
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      border: 1px solid rgba(255, 255, 255, 0.5);
    }
    /* Readable on any box color. */
    #dmna-popover .dmna-order-aa {
      font-size: 10px;
      font-weight: bold;
      line-height: 1;
      color: white;
      mix-blend-mode: difference;
    }
    #dmna-popover .dmna-order-text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13px;
    }
    #dmna-popover .dmna-order-warn {
      margin-right: 4px;
      color: var(--dmna-warn);
    }
    /* ▲ ▼ are one joined pair (the row's 8px gap taken back). */
    #dmna-popover .dmna-order-move {
      width: 44px;
      padding: 0;
      border-radius: 6px 0 0 6px;
    }
    #dmna-popover .dmna-order-move + .dmna-order-move {
      margin-left: -9px;
      border-radius: 0 6px 6px 0;
    }
    #dmna-popover .dmna-order-empty {
      padding-top: 10px;
      font-size: 13px;
      color: #aaa;
    }
`;
