import {
  ACTIVE_BOX_Z,
  BOX_Z_BASE,
  CREATE_HINT_Z,
  DEFAULT_NOTE_BACKGROUND,
  DRAG_GHOST_Z,
  EYEDROP_LAYER_Z,
  EMBED_HEADER_HEIGHT,
  EMBED_LAYER_Z,
  NOTE_BOX_BORDER_PX,
  PICKED_BOX_Z,
  POPOVER_ARROW_HALF,
  POPOVER_CORNER_RADIUS,
  EMBED_INPUT_ROW_HEIGHT,
  POPOVER_WIDTH,
  TAG_POPOVER_WIDTH,
} from './config';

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

/**
 * Inlined CSS for all MobileNoteAssist UI surfaces. Injected into a
 * <style> element by main.ts at boot.
 */
export const STYLES = `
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

    /* Note Boxes (v3.0 Phase 2) — color priority is encoded by source order:
       active (orange) > deleted (red dashed) > dirty (green) > default (blue).
       Multiple state classes can coexist on a box; later rules override
       earlier ones. */
    .dmna-note-box {
      position: absolute;
      /* Same box model as Danbooru's own div.note-box (content-box,
         1px border): the border sits outside the note's rectangle. As a
         border-box, a box looked 2 px narrower and shorter here than the
         saved note does on the page, which read as the note having
         moved after Confirm. */
      border: ${NOTE_BOX_BORDER_PX}px solid #0073ff;
      background-color: rgba(0, 115, 255, 0.15);
      /* Per-box, set by renderNoteBox: smaller boxes stack higher.
         The whole on-image stack stays in the range of Danbooru's own
         notes (see BOX_Z_BASE in config). */
      z-index: var(--dmna-box-z, ${BOX_Z_BASE});
      box-sizing: content-box;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.4);
      pointer-events: none;
      transition: border-color 0.15s, background-color 0.15s,
          border-style 0s;
    }
    .dmna-note-box.is-dirty {
      border-color: #43a047;
      background-color: rgba(67, 160, 71, 0.15);
    }
    .dmna-note-box.is-deleted {
      border-style: dashed;
      border-color: #e53935;
      background-color: rgba(229, 57, 53, 0.10);
    }
    .dmna-note-box.is-active {
      z-index: ${ACTIVE_BOX_Z};
      border-style: solid;
      border-color: #ff9800;
      background-color: rgba(255, 152, 0, 0.15);
    }
    /* When a deleted box is also active (re-tapped to reveal the undo
       affordance), keep the red-dashed visual — masking it as orange
       would hide the very state the popover is asking the user to act on. */
    .dmna-note-box.is-deleted.is-active {
      border-style: dashed;
      border-color: #e53935;
      background-color: rgba(229, 57, 53, 0.18);
    }

    /* Active-mode cursor cue: tapping the image creates a new note. */
    body.dmna-mode-active #image { cursor: crosshair; }

    /* In active mode boxes accept their own click (to swap active selection)
       and stop propagation, so the underlying image handler doesn't also
       fire and spawn a duplicate note over the existing box.
       touch-action: only the selected box takes touch drags (none —
       otherwise the browser turns them into pan/scroll and pointermove
       never fires); on every other box a swipe scrolls the page and a
       tap selects it (v5.1). */
    body.dmna-mode-active .dmna-note-box {
      pointer-events: auto;
      cursor: pointer;
      touch-action: manipulation;
    }
    body.dmna-mode-active .dmna-note-box.is-active {
      touch-action: none;
    }

    /* Embed view (v6.0, ui/embed-preview): the preview layer shows the
       notes, so MNA's boxes keep taking taps but draw nothing, except
       the selected one — its unrotated rectangle (the saved x/y/w/h)
       with the handles. The state colors are outlines on the preview
       boxes, which follow their corners and rotation. */
    body.dmna-mode-active.dmna-view-embed .dmna-note-box {
      border-color: transparent;
      background-color: transparent;
      box-shadow: none;
    }
    body.dmna-mode-active.dmna-view-embed .dmna-note-box.is-active {
      border-style: dashed;
      border-color: #ff9800;
    }

    /* Drag-to-create ghost rect (PC mouse only). Shown while the user
       is dragging on the image; converted to a real note on pointerup.
       Dashed accent border + faint fill to read as "in progress". */
    #dmna-drag-ghost {
      position: absolute;
      border: 2px dashed rgba(255, 200, 0, 0.85);
      background: rgba(255, 200, 0, 0.12);
      pointer-events: none;
      z-index: ${DRAG_GHOST_Z};
      box-sizing: border-box;
    }

    /* "Create here" hint, left where a tap just missed a box. The
       outline takes no taps and sits below every box (100 and up), so
       a box it overlaps is still selected by tapping it. Only the "+"
       is a target; --dmna-hint-scale (1 / pinch scale) keeps it and the
       dashes a constant size on screen. */
    #dmna-create-hint {
      position: absolute;
      z-index: ${CREATE_HINT_Z};
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: calc(2px * var(--dmna-hint-scale, 1)) dashed rgba(255, 200, 0, 0.9);
      background: rgba(255, 200, 0, 0.12);
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    #dmna-create-hint .dmna-create-hint-target {
      width: min(100%, calc(44px * var(--dmna-hint-scale, 1)));
      height: min(100%, calc(44px * var(--dmna-hint-scale, 1)));
      display: flex;
      align-items: center;
      justify-content: center;
      color: rgba(255, 200, 0, 0.95);
      font-size: calc(24px * var(--dmna-hint-scale, 1));
      font-weight: bold;
      line-height: 1;
      text-shadow: 0 0 calc(2px * var(--dmna-hint-scale, 1)) rgba(0, 0, 0, 0.9);
      pointer-events: auto;
      cursor: pointer;
      user-select: none;
      touch-action: manipulation;
    }
    #dmna-create-hint[hidden],
    body:not(.dmna-mode-active) #dmna-create-hint {
      display: none;
    }

    /* Note chooser: lists the notes near an ambiguous tap. Docked and
       counter-scaled by JS (transform), like the toast. */
    #dmna-note-chooser {
      position: absolute;
      left: 0;
      top: 0;
      z-index: 11001;
      transform-origin: 0 0;
      will-change: transform;
      /* Taps go through while it slides out. */
      pointer-events: none;
    }
    #dmna-note-chooser.is-open {
      pointer-events: auto;
    }
    #dmna-note-chooser.is-dock-top {
      --dmna-chooser-from: -24px;
    }
    /* Slides in from the screen edge it docks to. The card moves inside
       the counter-scaled panel, so the slide is 24 px on screen at any
       zoom. Closing reverses it (image-pointer waits for it before
       setting [hidden]). */
    #dmna-note-chooser .dmna-chooser-card {
      opacity: 0;
      transform: translateY(var(--dmna-chooser-from, 24px));
      transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
      box-sizing: border-box;
      width: 320px;
      max-width: calc(100vw - 24px);
      padding: 8px;
      border-radius: 12px;
      /* Opaque: it can sit over the toast and the floating button. */
      background: #1e1e1e;
      border: 1px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      color: #fff;
      font-size: 14px;
      line-height: 1.35;
      text-align: left;
      user-select: none;
    }
    #dmna-note-chooser.is-open .dmna-chooser-card {
      opacity: 1;
      transform: none;
    }
    #dmna-note-chooser[hidden],
    body:not(.dmna-mode-active) #dmna-note-chooser {
      display: none;
    }
    #dmna-note-chooser .dmna-chooser-title {
      padding: 4px 8px 8px;
      color: rgba(255, 255, 255, 0.55);
      font-size: 12px;
    }
    #dmna-note-chooser .dmna-chooser-item {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
      box-sizing: border-box;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid transparent;
      cursor: pointer;
      touch-action: manipulation;
    }
    #dmna-note-chooser .dmna-chooser-item + .dmna-chooser-item {
      margin-top: 2px;
    }
    #dmna-note-chooser .dmna-chooser-item:active {
      background: rgba(255, 255, 255, 0.08);
    }
    #dmna-note-chooser .dmna-chooser-item.is-picked {
      background: rgba(255, 200, 0, 0.16);
      border-color: rgba(255, 200, 0, 0.9);
    }
    /* Same colors as the boxes: blue on the server, green new, red deleted. */
    #dmna-note-chooser .dmna-chooser-dot {
      flex: none;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #0073ff;
    }
    #dmna-note-chooser .dmna-chooser-dot.is-new { background: #43a047; }
    #dmna-note-chooser .dmna-chooser-dot.is-deleted { background: #e53935; }
    #dmna-note-chooser .dmna-chooser-text {
      flex: 1;
      min-width: 0;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    #dmna-note-chooser .dmna-chooser-again {
      display: none;
      flex: none;
      color: rgba(255, 200, 0, 0.95);
      font-size: 12px;
    }
    #dmna-note-chooser .dmna-chooser-item.is-picked .dmna-chooser-again {
      display: block;
    }
    #dmna-note-chooser .dmna-chooser-new {
      margin-top: 6px;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 0 0 8px 8px;
      color: rgba(255, 200, 0, 0.95);
      font-weight: bold;
    }
    /* The box whose row is picked in the chooser or the Order list.
       Above the other boxes so a covering neighbour can't hide it. */
    body.dmna-mode-active .dmna-note-box.is-chooser-pick {
      z-index: ${PICKED_BOX_Z};
      outline: 3px solid rgba(255, 200, 0, 0.95);
      outline-offset: 2px;
      box-shadow: 0 0 10px 4px rgba(255, 200, 0, 0.75);
    }
    body.dmna-mode-active .dmna-note-box.is-order-pick {
      z-index: ${PICKED_BOX_Z};
      outline: 3px solid rgba(255, 200, 0, 0.95);
      outline-offset: 2px;
      box-shadow: 0 0 10px 4px rgba(255, 200, 0, 0.75);
    }

    /* Hide Danbooru's native note overlay while our active mode is on.
       The script renders its own boxes on top of the same notes (loaded
       via fetchServerNotes) and clicking through to native popups would
       just be visual noise. The native UI returns when the user toggles
       back to idle (the body class drops).

       NB: do NOT hide .note-container — it is the wrapper that also
       contains the post image element itself, so hiding it nukes the
       image. Only the per-note overlays should disappear. The Embed
       preview boxes (.dmna-embed-box) carry the native class names on
       purpose and stay. */
    body.dmna-mode-active .note-box:not(.dmna-embed-box),
    body.dmna-mode-active .note-body { display: none !important; }

    /* Embed preview layer (v6.0, ui/embed-layer): inside .note-container
       like Danbooru's div.embedded-notes, clipped to the image the same
       way. Its boxes take no taps — MNA's own boxes on <body> do. */
    #dmna-embed-layer {
      position: absolute;
      inset: 0;
      overflow: hidden;
      contain: paint;
      pointer-events: none;
      z-index: ${EMBED_LAYER_Z};
    }
    /* Danbooru hides every .note-box while notes are toggled off
       (.note-container.hide-notes) and fades them to 0.4 while its own
       editor is open (.editing on every .note-box). The preview shows
       the note being edited, so neither applies. */
    #dmna-embed-layer > .note-box.dmna-embed-box {
      visibility: visible;
      opacity: 1;
      pointer-events: none;
    }
    /* Unconfirmed: the body's plain text, drawn while Danbooru's
       sanitized HTML for it is not known (TASK 3.4). Dimmed so it does
       not pass for the final look. */
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-unconfirmed > .note-box-inner-border {
      opacity: 0.6;
    }
    /* Note states, in the Edit view's colors and order (active >
       deleted > dirty > clean; a deleted note stays red when
       selected). Dashed except the selected note, so they don't read
       as the bubble's own border. Drawn over the box's 1px border
       ring, where Danbooru draws a hovered note's border. */
    #dmna-embed-layer > .dmna-embed-box {
      outline: ${NOTE_BOX_BORDER_PX}px dashed #0073ff;
      outline-offset: -${NOTE_BOX_BORDER_PX}px;
    }
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-dirty {
      outline-color: #43a047;
    }
    /* Deleted: the cover goes and the text fades; the red outline
       stays. The background is the copied inline style, hence the
       !important. */
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-deleted {
      outline-color: #e53935;
      background-color: transparent !important;
    }
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-deleted > .note-box-inner-border {
      opacity: 0.35;
    }
    /* Original view (D17): the selected note draws neither cover nor
       text, so the image shows through its outline. */
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-original {
      background-color: transparent !important;
    }
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-original > .note-box-inner-border {
      visibility: hidden;
    }
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-active {
      outline-style: solid;
      outline-color: #ff9800;
    }
    #dmna-embed-layer > .dmna-embed-box.dmna-embed-deleted.dmna-embed-active {
      outline-style: dashed;
      outline-color: #e53935;
    }

    /* Resize/Move handles (v3.0 Phase 3 Wave 3) — only shown on the
       active box. NW/SE are resize handles, NE/SW are move-only handles.
       Each handle is a 32×32 invisible touch zone, counter-scaled per
       active frame against visualViewport.scale via the
       --dmna-handle-scale CSS custom property set on the active note
       element by updateActiveHandleScales in JS. At vv.scale=1 the
       handle fills its full 32 CSS px footprint; at higher pinch zoom
       the inverse-scale transform shrinks the CSS bounding box (and
       pointer-event hit region) while the visual/device-px size stays
       constant — so boxes can shrink below 32 CSS px without handle
       collision.

       Per-corner transform-origin anchors each handle to the box's
       actual corner so scale() collapses the handle TOWARD that corner.
       The anchor must be the point on the handle's bounding box that
       coincides with the box corner — which is NOT a CSS keyword corner
       for SE/SW because those handles are shifted up by half (their
       y-center is the box's bottom edge):

         NW  top:-32 left:-32   → bottom right (100% 100%) → box top-left
         NE  top:-32 right:-32  → bottom left  (0% 100%)   → box top-right
         SE  bottom:-16 right:-32 → left center  (0% 50%)  → box bottom-right
         SW  bottom:-16 left:-32  → right center (100% 50%) → box bottom-left

       NW/NE (top): fully outside the box at vv.scale=1, never collide
       with the popover (which is below).

       SE/SW (bottom): shifted UP by half — bottom:-16 instead of -32.
       Matches v2.6's pattern (a 15px shift on a 30px touch-outer): with
       POPOVER_OFFSET=12, the bottom 16px outside still has 12px visible
       above the popover top (4px hidden behind the popover, accepted).
       The other 16px sits INSIDE the box at vv.scale=1; at higher pinch
       zoom the inside extent shrinks proportionally with the handle. */
    .dmna-handle {
      display: none;
      position: absolute;
      width: 32px; height: 32px;
      box-sizing: border-box;
      background-color: transparent;
      border: 1px dashed transparent;
      pointer-events: auto;
      z-index: 1;
      touch-action: none;
      transform: scale(var(--dmna-handle-scale, 1));
      /* Fade-in/out for the debug-zone overlay (v2.6 carry-over pattern).
         Baseline is fully transparent so toggling the debug-zones body
         class only flips colors — transition then animates the swap.
         The 1px dashed border is reserved at baseline (transparent) so
         border-color can transition smoothly; switching border-style
         mid-animation would snap instead of fade. */
      transition: background-color 0.3s ease, border-color 0.3s ease;
    }
    .dmna-note-box.is-active .dmna-handle { display: block; }
    .dmna-handle-nw { top: -32px; left: -32px; cursor: nwse-resize; transform-origin: 100% 100%; }
    .dmna-handle-ne { top: -32px; right: -32px; cursor: move; transform-origin: 0% 100%; }
    .dmna-handle-se { bottom: -16px; right: -32px; cursor: nwse-resize; transform-origin: 0% 50%; }
    .dmna-handle-sw { bottom: -16px; left: -32px; cursor: move; transform-origin: 100% 50%; }

    /* SE corner triangle: visual resize affordance on active box. Color
       tracks the active border (orange). Fades out during drag/resize
       (.is-interacting set in onInteractionMove) so the user's view of
       the underlying art isn't obscured by chrome they're not aiming at —
       v2.6 carry-over pattern.
       Border-width is driven by --dmna-triangle-size (CSS px), set on
       the active note element by renderNoteBox in JS (proportional to
       box display: min(width,height) / 6, capped at 8 CSS px to match
       the v3.0 / v3.1.1 baseline visual). Pinch zoom is
       NOT counter-scaled here — the triangle is a fraction of the
       box's CSS-px size, so its on-screen device-px size scales with
       the box itself (smaller box → smaller triangle, bigger box →
       bigger triangle), constant ratio across pinch zoom levels. v3.1.1
       attempted to counter-scale the triangle by vv.scale (constant 8
       device px on screen); v3.1.4 swaps to box-proportional per user
       request — at MIN_BOX_SIZE_DISPLAY=48 device px the triangle is
       8 device px, matching the v3.1.1 default visual. */
    .dmna-note-box.is-active::after {
      content: '';
      position: absolute;
      bottom: 0; right: 0;
      width: 0; height: 0;
      border-style: solid;
      border-width: 0 0 var(--dmna-triangle-size, 8px) var(--dmna-triangle-size, 8px);
      border-color: transparent transparent #ff9800 transparent;
      pointer-events: none;
      opacity: 1;
      transition: opacity 0.2s ease;
    }
    .dmna-note-box.is-active.is-interacting::after {
      opacity: 0;
    }

    /* Touch-zone debug overlay: while the user holds the popover's zone
       button, paint each (otherwise invisible) corner handle in red so
       they can see exactly where the touch zones extend past the visible
       border. Only renders for the active box's handles since those are
       the only ones that actually receive input.

       The icon pseudo-element is always present (so its color can fade
       smoothly via transition); it just stays transparent until the
       debug-zones class flips on. The .dmna-handle baseline above
       handles the background/border fade. */
    .dmna-note-box.is-active .dmna-handle::before {
      content: attr(data-icon);
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      color: transparent;
      text-shadow: none;
      pointer-events: none;
      transition: color 0.3s ease, text-shadow 0.3s ease;
    }
    body.dmna-show-debug-zones .dmna-note-box.is-active .dmna-handle {
      background-color: rgba(229, 57, 53, 0.30);
      border-color: rgba(255, 120, 120, 0.95);
    }
    body.dmna-show-debug-zones .dmna-note-box.is-active .dmna-handle::before {
      color: white;
      text-shadow: 0 0 3px black;
    }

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
    #dmna-popover.is-embed[data-embed-row="mirror"] .dmna-embed-pane[data-row="mirror"],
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
    /* Box › Color (ui/embed-color): chip and HEX field, then up to two
       rows of seven swatches with the default color last in the first.
       Sized to the 150px input row: 2 + 44 + 12 + 32 + 12 + 32.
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
    #dmna-popover .dmna-box-swatch-row {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 12px 0;
      justify-items: center;
      margin-top: 12px;
    }
    #dmna-popover .dmna-box-swatch {
      position: relative;
      width: 32px;
      height: 32px;
      min-width: 0;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid rgba(255, 255, 255, 0.4);
      border-radius: 50%;
      background: transparent;
      color: inherit;
      cursor: pointer;
      box-shadow: none;
    }
    /* A 39 x 44 target, as far as the cells go: wider would overlap
       the neighbours or leave the pane. */
    #dmna-popover .dmna-box-swatch::after {
      content: "";
      position: absolute;
      inset: -6px -3.5px;
    }
    #dmna-popover .dmna-box-swatch.dmna-box-swatch-default {
      grid-column: 7;
      grid-row: 1;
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
      font-size: 12px;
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
      height: 36px;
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
    /* Text › Size & align (ui/embed-text-size): the font size, line
       alignment and No wrap on the left, the position grid on the
       right. Left: 14 + 4 + 44 + 4 + 28 + 4 + 44; right: 14 + 4 + 124.
       The grid's cells are 33 x 40, side by side: 44 wide would leave
       the size controls too little room. */
    #dmna-popover.is-embed[data-embed-row="size"] .dmna-embed-pane[data-row="size"],
    #dmna-popover.is-embed .dmna-embed-pane[data-row="size"].dmna-leaving {
      display: flex;
      gap: 12px;
      padding-top: 2px;
    }
    #dmna-popover .dmna-size-left {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    #dmna-popover .dmna-size-head,
    #dmna-popover .dmna-pos-title {
      display: flex;
      align-items: center;
      gap: 6px;
      height: 14px;
      font-size: 11px;
      line-height: 14px;
      color: #ccc;
      white-space: nowrap;
      overflow: hidden;
    }
    #dmna-popover .dmna-size-target {
      padding: 0 5px;
      border-radius: 7px;
      background: rgba(255, 152, 0, 0.25);
      color: #ffb74d;
      font-weight: 600;
    }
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
    /* Text › Mirror (ui/embed-text-mirror): a title, three joined
       buttons with the letter as each leaves it, and a line that says
       what they act on. 2 + 14 + 8 + 68 + 12 + 28. */
    #dmna-popover.is-embed[data-embed-row="mirror"] .dmna-embed-pane[data-row="mirror"],
    #dmna-popover.is-embed .dmna-embed-pane[data-row="mirror"].dmna-leaving {
      padding-top: 2px;
    }
    #dmna-popover .dmna-mirror-title {
      height: 14px;
      font-size: 11px;
      line-height: 14px;
      color: #ccc;
    }
    #dmna-popover .dmna-mirror-group {
      display: flex;
      margin-top: 8px;
    }
    #dmna-popover .dmna-mirror-btn {
      position: relative;
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-width: 0;
      height: 68px;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      border: 1px solid var(--dmna-ctl-line);
      border-radius: 0;
      background: rgba(255, 255, 255, 0.06);
      color: white;
      font-size: 12px;
      line-height: 14px;
      cursor: pointer;
      box-shadow: none;
      touch-action: manipulation;
    }
    #dmna-popover .dmna-mirror-btn + .dmna-mirror-btn { margin-left: -1px; }
    #dmna-popover .dmna-mirror-btn:first-child { border-radius: 6px 0 0 6px; }
    #dmna-popover .dmna-mirror-btn:last-child { border-radius: 0 6px 6px 0; }
    #dmna-popover .dmna-mirror-btn svg {
      display: block;
      width: 28px;
      height: 28px;
      stroke: currentColor;
      stroke-width: 2.2;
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
    #dmna-popover .dmna-mirror-note {
      margin-top: 12px;
      font-size: 11px;
      line-height: 14px;
      color: rgba(255, 255, 255, 0.6);
    }
    #dmna-popover .dmna-mirror-note.is-warn { color: var(--dmna-warn); }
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
    #dmna-popover .dmna-shadow-slider {
      flex: 1;
      min-width: 0;
      height: 28px;
      margin: 0;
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
      display: flex;
      flex: none;
      flex-direction: column;
      gap: 4px;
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
       the textarea in the Embed view's text row, which lays a block of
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
       by default, light on Danbooru's two light themes. "auto" never
       reaches here, Danbooru resolves it to light or dark on the body.
       Every label color keeps 4.5:1 on its background. */
    body[data-current-user-theme="light"] #dmna-tag-popover,
    body[data-current-user-theme="pumpkin_spice"] #dmna-tag-popover {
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

    /* Toast (v5.3). Dark on every site theme, like the note popover.
       The width is capped in on-screen px (the toast is counter-scaled,
       so 100vw is the screen at any zoom): a long message wraps with a
       margin on both sides instead of running edge to edge. The border
       and shadow are its only edge on Danbooru's dark background.
       It takes taps while it is up (a tap closes it), so it stacks
       below the floating button and its menu: a long toast reaches the
       button's corner and must not take the button's taps. */
    #dmna-toast {
      visibility: hidden; box-sizing: border-box;
      min-width: 160px; max-width: min(380px, calc(100vw - 32px));
      background-color: rgba(30, 30, 30, 0.97); color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 22px; padding: 10px 20px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
      text-align: center; text-wrap: balance;
      position: absolute; left: 0; top: 0; z-index: 10998;
      font-size: 14px; line-height: 1.4; opacity: 0;
      transition: opacity 0.3s ease-in, visibility 0.3s ease-in;
      pointer-events: none; transform-origin: 0 0;
      will-change: transform, opacity;
    }
    #dmna-toast.show {
      visibility: visible; opacity: 1;
      pointer-events: auto; cursor: pointer;
      transition: opacity 0.15s ease-out, visibility 0s;
    }
    /* Level accents: the whole border takes the level's color, so the
       severity reads without the text. A left-only accent turned into
       a crescent on the rounded shape. */
    #dmna-toast.dmna-toast-success {
      border-color: rgba(46, 204, 113, 0.9);
    }
    #dmna-toast.dmna-toast-warning {
      border-color: rgba(240, 180, 50, 0.9);
    }
    #dmna-toast.dmna-toast-error {
      border-color: rgba(235, 90, 90, 0.95);
      background-color: rgba(60, 28, 28, 0.97);
    }
    /* Two-button variant (v4.1, restore-draft prompt). The has-actions
       modifier reshapes the alarm-pill into a left-aligned card so the
       button row reads naturally beneath the message, and re-enables
       pointer events so the buttons are tappable. */
    .dmna-toast-actions { display: none; }
    #dmna-toast.has-actions {
      border-radius: 14px; text-align: left; padding: 14px 16px;
      cursor: default; min-width: 240px;
      max-width: min(340px, calc(100vw - 32px));
    }
    #dmna-toast.has-actions .dmna-toast-msg {
      margin-bottom: 12px; text-align: left;
      white-space: pre-line;
    }
    #dmna-toast.has-actions .dmna-toast-actions {
      display: flex; gap: 8px; justify-content: flex-end;
    }
    #dmna-toast .dmna-toast-btn {
      background: rgba(255, 255, 255, 0.12); color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.18);
      min-height: 40px; padding: 0 16px; border-radius: 6px;
      font-size: 14px; font-family: inherit;
      cursor: pointer; touch-action: manipulation;
      box-shadow: none;
    }
    #dmna-toast .dmna-toast-btn:hover, #dmna-toast .dmna-toast-btn:focus {
      background: rgba(255, 255, 255, 0.2);
    }
    #dmna-toast .dmna-toast-btn:focus-visible {
      outline: 2px solid #4a9eff; outline-offset: 2px;
    }
    #dmna-toast .dmna-toast-btn.is-primary {
      background: rgba(46, 204, 113, 0.55);
      border-color: rgba(46, 204, 113, 0.7);
    }
    #dmna-toast .dmna-toast-btn.is-primary:hover,
    #dmna-toast .dmna-toast-btn.is-primary:focus {
      background: rgba(46, 204, 113, 0.75);
    }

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
    .dmna-style-row-1 { grid-template-columns: 1fr; }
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
    /* The Embed view sets sizes with the Size & align row (D20). */
    body.dmna-view-embed #dmna-style-popover .dmna-style-labeled-select-row[data-control="size"] {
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
    #dmna-color-input-row {
      display: grid;
      grid-template-columns: 1fr 40px;
      gap: 8px;
      align-items: stretch;
    }
    #dmna-color-hex {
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
      display: grid;
      grid-template-columns: 1fr 40px;
      gap: 8px;
      align-items: stretch;
      margin-bottom: 8px;
    }
    #dmna-stroke-hex {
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
  `;
