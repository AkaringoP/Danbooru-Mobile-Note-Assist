/**
 * A band with a rippled outer edge, as a CSS mask image. The pending /
 * sent highlight paints its color through it and turns it, so the edge
 * reads as moving water rather than a hard outline. The band is solid
 * down to the button's border: its hole (r = 38 of 100) stays inside
 * the border at both ends of the 1.05 scale pulse, so no gap shows.
 */
function rippledRingMask(): string {
  const steps = 160;
  const points = Array.from({length: steps}, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI;
    const radius = 45.3 + 1.8 * Math.sin(angle * 16);
    const x = 50 + radius * Math.cos(angle);
    const y = 50 + radius * Math.sin(angle);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    `<path fill="#000" fill-rule="evenodd" d="M${points.join('L')}Z ` +
    'M12 50A38 38 0 1 0 88 50A38 38 0 1 0 12 50Z"/></svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** The floating button, its unsent-changes glow and the arc menu. */
export const CHROME_STYLES = `
    .dmna-hidden { display: none !important; }

    #dmna-float-btn {
      position: absolute; left: 0; top: 0;
      width: 40px; height: 40px; border-radius: 50%;
      background: rgba(0, 0, 0, 0.6); color: white; font-size: 21px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      display: flex; align-items: center; justify-content: center;
      z-index: 11000; cursor: pointer; backdrop-filter: blur(2px);
      user-select: none; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
      transform-origin: 0 0; will-change: transform; touch-action: none;
      transition: opacity 0.2s, visibility 0.2s,
          background 0.15s, border-color 0.15s;
    }
    #dmna-float-btn.expanded {
      background: rgba(0, 115, 255, 0.85);
      border-color: white;
      box-shadow: 0 0 12px rgba(0, 115, 255, 0.6);
    }
    #dmna-float-btn.dragging { background: #ff9800 !important; border-color: #ffe0b2 !important; transform: scale(1.2); }
    /* Unsent changes (v5.1): orange glow — not on the server yet.
       Glows like the menu-open state. Menu-open (blue), reposition
       (orange fill) and sending (⏳) win. */
    body.dmna-has-pending:not(.dmna-sending) #dmna-float-btn:not(.expanded):not(.dragging) {
      --dmna-highlight: #ff9800;
      border-color: #ff9800;
      box-shadow: 0 0 12px rgba(255, 152, 0, 0.75), 0 4px 8px rgba(0, 0, 0, 0.3);
    }
    /* Everything was sent: green until the page reloads. Same
       specificity as the pending rule, later in source. */
    body.dmna-send-success:not(.dmna-sending) #dmna-float-btn:not(.expanded):not(.dragging) {
      --dmna-highlight: #43a047;
      border-color: #43a047;
      box-shadow: 0 0 12px rgba(67, 160, 71, 0.85), 0 4px 8px rgba(0, 0, 0, 0.3);
    }
    /* Count of requests Confirm would send. */
    body:not(.dmna-sending) #dmna-float-btn[data-pending-count]:not(.dragging)::after {
      content: attr(data-pending-count);
      position: absolute;
      top: -6px;
      right: -6px;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: 9px;
      box-sizing: border-box;
      background: #ff9800;
      color: #1a1a1a;
      font-size: 11px;
      font-weight: bold;
      line-height: 18px;
      text-align: center;
      pointer-events: none;
    }

    /* Arc Menu */
    #dmna-menu {
      position: absolute; left: 0; top: 0;
      width: 40px; height: 40px;
      z-index: 10999;
      transform-origin: 0 0; will-change: transform;
      pointer-events: none;
    }
    .dmna-menu-item {
      --tx: 0px;
      --ty: 0px;
      position: absolute;
      left: 0; top: 0;
      width: 40px; height: 40px;
      border-radius: 50%;
      background: rgba(31, 35, 43, 0.92);
      border: 1.5px solid rgba(255, 255, 255, 0.25);
      display: flex; align-items: center; justify-content: center;
      font-size: 18px; color: white;
      cursor: pointer; user-select: none;
      box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
      pointer-events: none;
      opacity: 0;
      /* Closed state: stacked on the floating button at small scale. */
      transform: translate(0, 0) scale(0.4);
      transition: transform 0.2s ease-out, opacity 0.18s ease-out,
          background 0.15s;
      touch-action: manipulation;
    }
    #dmna-menu.open .dmna-menu-item {
      opacity: 1;
      /* Open state: slide out to per-item arc position (--tx, --ty). */
      transform: translate(var(--tx), var(--ty)) scale(1);
      pointer-events: auto;
    }
    body.dmna-has-pending .dmna-menu-item[data-action="confirm"] {
      --dmna-highlight: #ff9800;
      border-color: #ff9800;
      box-shadow: 0 0 12px rgba(255, 152, 0, 0.75), 0 4px 8px rgba(0, 0, 0, 0.3);
    }
    body.dmna-send-success .dmna-menu-item[data-action="confirm"] {
      --dmna-highlight: #43a047;
      border-color: #43a047;
      box-shadow: 0 0 12px rgba(67, 160, 71, 0.85), 0 4px 8px rgba(0, 0, 0, 0.3);
    }
    /* Rippled ring around the highlighted button. Only transform is
       animated, so the turn stays on the compositor. */
    body.dmna-has-pending:not(.dmna-sending) #dmna-float-btn:not(.expanded):not(.dragging)::before,
    body.dmna-send-success:not(.dmna-sending) #dmna-float-btn:not(.expanded):not(.dragging)::before,
    body.dmna-has-pending .dmna-menu-item[data-action="confirm"]::before,
    body.dmna-send-success .dmna-menu-item[data-action="confirm"]::before {
      content: '';
      position: absolute;
      /* Sits on the button's own border, so the edge itself ripples. */
      inset: -5px;
      background: var(--dmna-highlight);
      -webkit-mask: ${rippledRingMask()} center / 100% 100% no-repeat;
      mask: ${rippledRingMask()} center / 100% 100% no-repeat;
      pointer-events: none;
      animation: dmna-ripple 8.6s linear infinite;
    }
    /* The menu item's border is 0.5px thinner than the button's. */
    body.dmna-has-pending .dmna-menu-item[data-action="confirm"]::before,
    body.dmna-send-success .dmna-menu-item[data-action="confirm"]::before {
      inset: -4.5px;
    }
    @keyframes dmna-ripple {
      0% { transform: rotate(0deg) scale(1); }
      50% { transform: rotate(180deg) scale(1.05); }
      100% { transform: rotate(360deg) scale(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      #dmna-float-btn::before,
      .dmna-menu-item::before {
        animation: none !important;
      }
      #dmna-note-chooser .dmna-chooser-card {
        transform: none;
        transition: opacity 0.12s linear;
      }
    }
    #dmna-menu.open .dmna-menu-item:active {
      transform: translate(var(--tx), var(--ty)) scale(0.88);
      background: rgba(0, 115, 255, 0.85);
    }
`;
