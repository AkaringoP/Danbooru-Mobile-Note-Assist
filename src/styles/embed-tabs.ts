import {EMBED_HEADER_HEIGHT, EMBED_INPUT_ROW_HEIGHT} from '../config';

/** The Embed view of the note popover: header, tabs, row names and panes. */
export const EMBED_TAB_STYLES = `
    /* Embed view (v6.0, TASK 3.2, ui/popover-tabs): the same popover
       with tabs for a header and one row of controls where the
       textarea is. Its size is the same for every tab and row: the
       Edit popover's width, a ${EMBED_HEADER_HEIGHT}px header (the Edit
       header follows the page's line height: 19px by these rules,
       21.5px on Danbooru) so the tabs can be hit, and a taller input
       row. Every rule is
       under .is-embed (or switched off without it), so the Edit view
       is laid out exactly as before. */
    /* Outlines of the script's controls. Brighter in the Embed view
       (3:1 on the popover, Task 6.32); the Edit view keeps its own. */
    #dmna-popover {
      --dmna-ctl-line: rgba(255, 255, 255, 0.15);
      /* Warnings: yellow, apart from the orange of what is selected. */
      --dmna-warn: #ffe066;
    }
    #dmna-popover.is-embed { --dmna-ctl-line: rgba(255, 255, 255, 0.34); }
    #dmna-popover-embed-header {
      display: none;
      align-items: center;
      gap: 6px;
      height: ${EMBED_HEADER_HEIGHT}px;
      margin-bottom: 8px;
    }
    #dmna-popover.is-embed #dmna-popover-embed-header { display: flex; }
    #dmna-popover.is-embed #dmna-popover-header { display: none; }
    #dmna-popover .dmna-tab-seg {
      position: relative;
      display: flex;
      flex: none;
      height: 100%;
      box-sizing: border-box;
      border: 1px solid rgba(255, 255, 255, 0.28);
      border-radius: 6px;
    }
    /* Tab buttons are script buttons: id in the selector and their own
       background / color / cursor / box-shadow, so Danbooru's button
       rules don't repaint them (v5.3.2). ::after stretches the hit
       area into the popover's padding above and the gap below, to
       about 44px; nothing may clip it. */
    #dmna-popover .dmna-tab-btn,
    #dmna-popover .dmna-row-tab {
      position: relative;
      height: 100%;
      margin: 0;
      border: none;
      background: transparent;
      color: rgba(255, 255, 255, 0.6);
      font-family: inherit;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      box-shadow: none;
      outline: none;
    }
    #dmna-popover .dmna-tab-btn::after,
    #dmna-popover .dmna-row-tab::after {
      content: "";
      position: absolute;
      inset: -8px 0;
    }
    #dmna-popover .dmna-tab-btn {
      padding: 0 7px;
      min-width: 38px;
      font-size: 13px;
    }
    #dmna-popover .dmna-tab-btn:first-of-type { border-radius: 5px 0 0 5px; }
    #dmna-popover .dmna-tab-btn:last-of-type { border-radius: 0 5px 5px 0; }
    /* The marks under the picked names are thumbs that slide from
       name to name (popover-tabs.placeThumbs sets their place and
       width); the names stand over them. */
    #dmna-popover .dmna-tab-thumb,
    #dmna-popover .dmna-row-thumb {
      position: absolute;
      top: 0;
      left: 0;
      height: 100%;
      pointer-events: none;
    }
    #dmna-popover .dmna-tab-thumb {
      background: #ff9800;
      border-radius: 5px 0 0 5px;
    }
    #dmna-popover .dmna-tab-thumb[data-at="text"] {
      border-radius: 0 5px 5px 0;
    }
    #dmna-popover .dmna-row-thumb {
      background: rgba(255, 255, 255, 0.16);
      border-radius: 5px;
    }
    #dmna-popover .dmna-tab-btn[aria-selected="true"] {
      color: #111;
    }
    /* Row names fill the rest of the header and share the spare width
       (wider targets). Items overflow to the right, so
       popover-tabs.fitEmbedTabs can tell by scrollWidth and step the
       font size down (the --dmna-row-font-* variables). */
    #dmna-popover .dmna-row-strip {
      position: relative;
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      height: 100%;
      gap: 2px;
    }
    #dmna-popover .dmna-row-tab {
      flex: none;
      padding: 0 3px;
      border-radius: 5px;
    }
    #dmna-popover .dmna-row-tab[data-of="box"] {
      flex: 1 0 auto;
      font-size: var(--dmna-row-font-box, 12px);
    }
    #dmna-popover .dmna-row-tab[data-of="text"] {
      flex: 1 0 auto;
      font-size: var(--dmna-row-font-text, 12px);
    }
    #dmna-popover .dmna-row-tab[aria-selected="true"] {
      color: white;
    }
    #dmna-popover .dmna-row-tab:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
    @media (hover: hover) {
      #dmna-popover .dmna-tab-btn:not([aria-selected="true"]):hover,
      #dmna-popover .dmna-row-tab:not([aria-selected="true"]):not(:disabled):hover {
        color: white;
      }
    }
    #dmna-popover .dmna-tab-btn:focus-visible,
    #dmna-popover .dmna-row-tab:focus-visible {
      outline: 2px solid #6bb6ff;
      outline-offset: 1px;
    }
    #dmna-popover[data-embed-tab="box"] .dmna-row-tab[data-of="text"],
    #dmna-popover[data-embed-tab="text"] .dmna-row-tab[data-of="box"] {
      display: none;
    }
    /* The input row is pinned, whatever the open row holds: taller
       than the Edit view's (Task 6.32), so controls can be 44px. */
    #dmna-popover.is-embed #dmna-popover-input-row {
      height: ${EMBED_INPUT_ROW_HEIGHT}px;
    }
    #dmna-popover.is-embed:not([data-embed-row="text"]) #dmna-popover-input,
    #dmna-popover.is-embed:not([data-embed-row="text"]) #dmna-popover-highlight {
      display: none;
    }
    /* One pane per row, in the textarea's grid cell. A row's controls
       must fit: what doesn't is cut off, never grows the popover. */
    #dmna-popover .dmna-embed-pane {
      display: none;
      grid-column: 1;
      grid-row: 1;
      min-width: 0;
      min-height: 0;
      box-sizing: border-box;
      overflow: hidden;
      color: white;
      font-size: 13px;
      /* A drag that starts in a row never scrolls the page (Task 6.32):
         a slider's thumb missed by a few px moved the page, and the
         popover with it. Two fingers still zoom. */
      touch-action: pinch-zoom;
    }
    #dmna-popover.is-embed[data-embed-row="color"] .dmna-embed-pane[data-row="color"],
    #dmna-popover.is-embed[data-embed-row="corners"] .dmna-embed-pane[data-row="corners"],
    #dmna-popover.is-embed[data-embed-row="rotate"] .dmna-embed-pane[data-row="rotate"],
    #dmna-popover.is-embed[data-embed-row="order"] .dmna-embed-pane[data-row="order"],
    #dmna-popover.is-embed[data-embed-row="presets"] .dmna-embed-pane[data-row="presets"],
    #dmna-popover.is-embed[data-embed-row="size"] .dmna-embed-pane[data-row="size"],
    #dmna-popover.is-embed[data-embed-row="shape"] .dmna-embed-pane[data-row="shape"],
    #dmna-popover.is-embed[data-embed-row="align"] .dmna-embed-pane[data-row="align"],
    #dmna-popover.is-embed[data-embed-row="font"] .dmna-embed-pane[data-row="font"],
    #dmna-popover.is-embed[data-embed-row="shadow"] .dmna-embed-pane[data-row="shadow"] {
      display: block;
    }
    /* The row a tap left, while it slides out (popover-tabs.slide). A
       row laid out as a flexbox says so for its leaving state too, or
       its controls stack for the length of the slide. */
    #dmna-popover.is-embed .dmna-embed-pane.dmna-leaving,
    #dmna-popover.is-embed #dmna-popover-input.dmna-leaving {
      display: block;
      z-index: -1;
      pointer-events: none;
    }
    /* Changes fade instead of jumping (Task 6.32): the thumbs slide,
       names and the controls in a row change color, side buttons give
       under the finger and the original-view icon crossfades. Outlines
       that mark a pick are there, transparent, while not picked, so
       their color can fade too. */
    @media (prefers-reduced-motion: no-preference) {
      #dmna-popover .dmna-tab-thumb,
      #dmna-popover .dmna-row-thumb {
        transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
          width 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
          border-radius 0.3s ease;
      }
      #dmna-popover .dmna-tab-btn,
      #dmna-popover .dmna-row-tab {
        transition: color 0.25s ease, opacity 0.25s ease;
      }
      #dmna-popover .dmna-embed-pane button {
        transition: background-color 0.25s ease, border-color 0.25s ease,
          color 0.25s ease, outline-color 0.25s ease, opacity 0.25s ease;
      }
      #dmna-popover .dmna-box-swatch:not(.is-current),
      #dmna-popover .dmna-shadow-swatch:not(.is-on) {
        outline: 2px solid transparent;
        outline-offset: 2px;
      }
      #dmna-popover .dmna-pos-cell:not(.is-on),
      #dmna-popover .dmna-shadow-cell:not(.is-on) {
        outline: 2px solid transparent;
        outline-offset: -2px;
      }
      #dmna-popover.is-embed .dmna-popover-side-btn {
        transition: background-color 0.26s ease, border-color 0.26s ease,
          opacity 0.26s ease, transform 0.16s ease;
      }
      #dmna-popover.is-embed .dmna-popover-side-btn:not(:disabled):active {
        transform: scale(0.94);
      }
      #dmna-popover-orig .dmna-orig-covered,
      #dmna-popover-orig .dmna-orig-plain {
        transition: opacity 0.26s ease;
      }
    }
`;
