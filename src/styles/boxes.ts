import {
  ACTIVE_BOX_Z,
  BOX_Z_BASE,
  CREATE_HINT_Z,
  DRAG_GHOST_Z,
  EMBED_LAYER_Z,
  NOTE_BOX_BORDER_PX,
  PICKED_BOX_Z,
} from '../config';

/**
 * Note boxes, the drag ghost, the create hint, the note chooser, the Embed
 * preview layer and the resize handles.
 */
export const BOX_STYLES = `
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
       active box. NW/SE are resize handles, NE/SW are move-only handles
       (a fine pointer gets eight resize handles instead: below).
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
    .dmna-note-box.is-active .dmna-handle-edge { display: none; }

    /* Mouse handles (v6.1 Task 7.11): with a fine pointer the selected
       box gets eight small resize handles on its border instead of the
       four touch zones — a square on each corner and a strip along each
       side, drawn as a circle at its middle — and the box body moves it.
       Each handle is centred on the visible border, which sits 1 px
       outside the box's padding box. The marks hide during a gesture,
       like the SE triangle they replace. */
    @media (hover: hover) and (pointer: fine) {
      body.dmna-mode-active .dmna-note-box.is-active { cursor: move; }
      .dmna-note-box.is-active::after { display: none; }
      .dmna-note-box.is-active .dmna-handle-edge { display: block; }
      .dmna-handle {
        width: 12px; height: 12px;
        transform-origin: 50% 50%;
      }
      .dmna-handle-nw { top: -7px; left: -7px; }
      .dmna-handle-ne { top: -7px; right: -7px; left: auto; cursor: nesw-resize; }
      .dmna-handle-se { bottom: -7px; right: -7px; top: auto; }
      .dmna-handle-sw { bottom: -7px; left: -7px; top: auto; cursor: nesw-resize; }
      .dmna-handle-n, .dmna-handle-s {
        left: 5px; right: 5px; width: auto; height: 10px;
        cursor: ns-resize;
        transform: scaleY(var(--dmna-handle-scale, 1));
      }
      .dmna-handle-n { top: -6px; }
      .dmna-handle-s { bottom: -6px; }
      .dmna-handle-e, .dmna-handle-w {
        top: 5px; bottom: 5px; height: auto; width: 10px;
        cursor: ew-resize;
        transform: scaleX(var(--dmna-handle-scale, 1));
      }
      .dmna-handle-e { right: -6px; }
      .dmna-handle-w { left: -6px; }
      .dmna-note-box.is-active .dmna-handle::after {
        content: '';
        position: absolute;
        left: 50%; top: 50%;
        width: 7px; height: 7px;
        transform: translate(-50%, -50%);
        box-sizing: border-box;
        background: #fff;
        border: 1px solid #ff9800;
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
        pointer-events: none;
        transition: opacity 0.2s ease;
      }
      .dmna-note-box.is-active .dmna-handle-edge::after { border-radius: 50%; }
      .dmna-note-box.is-active.is-interacting .dmna-handle::after { opacity: 0; }
      .dmna-note-box.is-active .dmna-handle::before {
        content: attr(data-fine-icon);
        font-size: 10px;
      }
    }
`;
