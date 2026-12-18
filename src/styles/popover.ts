import {
  POPOVER_ARROW_HALF,
  POPOVER_CORNER_RADIUS,
  POPOVER_WIDTH,
} from '../config';

/** The note popover: frame, arrow, header and the Edit view. */
export const POPOVER_STYLES = `
    /* Popover (v3.0 Phase 3 Wave 3) — anchored under the active box,
       pinch-counter-scaled for mobile readability. */
    #dmna-popover {
      position: absolute;
      left: 0; top: 0;
      width: ${POPOVER_WIDTH}px;
      background: rgba(30, 30, 30, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: ${POPOVER_CORNER_RADIUS}px;
      padding: 10px;
      z-index: 10995;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
      display: none;
      transform-origin: 0 0;
      will-change: transform, opacity;
      box-sizing: border-box;
      transition: opacity 0.15s;
    }
    #dmna-popover.show { display: block; }
    /* While the page scrolls under a gesture that began outside the
       popover (interactions/scroll-fade, Task 7.18) it is all but
       clear, so what it covers can be seen; the transition above
       brings it back when the scrolling stops. */
    body.dmna-page-scrolling #dmna-popover.show { opacity: 0.12; }
    #dmna-popover-arrow {
      position: absolute;
      top: -8px;
      left: ${POPOVER_WIDTH / 2 - POPOVER_ARROW_HALF}px;
      width: 0; height: 0;
      border-style: solid;
      border-width: 0 8px 8px 8px;
      border-color: transparent transparent rgba(30, 30, 30, 0.96) transparent;
      pointer-events: none;
    }
    /* Input row layout: 2-column grid — textarea soaks up the slack,
       sideStack pinned to a fixed width so its buttons stay roughly
       square (height 36 from .dmna-popover-side-btn min-height).
       Earlier this was a calc proportional to the popover width;
       Phase 4 polish widened the popover (POPOVER_WIDTH 260 → 343)
       to match action-row cell widths to the style sub-popover, and
       a proportional side stack would have ballooned into a wide
       rectangle. 40 px is just a hair above the 36 px button square
       so the buttons read as compact icons rather than stretched
       chips. */
    /* Header row (Phase 3, v4.2): hosts the Preview/Edit mode toggle
       on the left. justify-content keeps room for a future close /
       help affordance on the right. */
    #dmna-popover-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 8px;
    }
    /* Body length vs Danbooru's 5000 limit, left of "view help". */
    #dmna-popover-header .dmna-popover-count {
      margin-left: auto;
      color: rgba(255, 255, 255, 0.4);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      user-select: none;
    }
    #dmna-popover-header .dmna-popover-count.is-over {
      color: #ff8b8b;
    }
    /* Mode toggle + "view help" wiki link styled as inline text-links
       rather than chips — mirrors Danbooru's own Editing-note header
       (Preview affordance on the left, "view help" anchor on the
       right). Rest is a muted gray; hover/focus surfaces the blue
       accent + underline, matching Danbooru's native toolbar (icons
       read as recessive at rest, light up on intent).

       Scoped under #dmna-popover-header so the help <a>'s color isn't
       recoloured by Danbooru's own 'a { color: ... }' cascade — a bare
       .dmna-popover-help-link rule (0,1,0) loses to selectors like
       '#wrapper a' (0,1,1). Explicit transparent background +
       'outline: none' on the interactive states silence the UA button
       focus-fill / focus-ring that otherwise paints a white pill
       behind "Preview" once it's been clicked. The hover underline +
       color flip stays as the accessible focus indicator.

       The help link is an <a>, not a button, so :disabled handling is
       mode-toggle-only. */
    #dmna-popover-header .dmna-popover-mode-toggle,
    #dmna-popover-header .dmna-popover-help-link,
    #dmna-popover .dmna-popover-credit .dmna-popover-help-link {
      background: transparent;
      border: none;
      outline: none;
      color: rgba(255, 255, 255, 0.55);
      font-size: 13px;
      font-family: inherit;
      padding: 2px 0;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
      text-decoration: none;
      box-shadow: none;
    }
    #dmna-popover-header .dmna-popover-mode-toggle:hover,
    #dmna-popover-header .dmna-popover-mode-toggle:focus,
    #dmna-popover-header .dmna-popover-mode-toggle:active,
    #dmna-popover-header .dmna-popover-help-link:hover,
    #dmna-popover-header .dmna-popover-help-link:focus,
    #dmna-popover-header .dmna-popover-help-link:active,
    #dmna-popover .dmna-popover-credit .dmna-popover-help-link:hover,
    #dmna-popover .dmna-popover-credit .dmna-popover-help-link:focus,
    #dmna-popover .dmna-popover-credit .dmna-popover-help-link:active {
      background: transparent;
      outline: none;
      color: #6bb6ff;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    #dmna-popover-header .dmna-popover-mode-toggle:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
`;
