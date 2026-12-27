/**
 * Bootstrap orchestrator (entry point) — replaces v3.1.1's monolithic
 * IIFE. Three responsibilities:
 *
 *   1. Pre-build singleton DOM (floating button, arc menu, popover) so
 *      first interactions never race a layout pass.
 *   2. Inject the three Hook bags that resolve Z5 layer inversions
 *      (state→ui via NotesStoreHooks, confirm→ui via ConfirmFlowHooks,
 *      ui→interactions via NoteBoxHooks).
 *   3. Compose v3.1.1's monolithic `updateVisualViewportPositions` from
 *      each ui module's per-element helper (the Task 1.4 split's
 *      composition site), then bind the visualViewport / window
 *      listeners that drive it.
 *
 * Module-load runs `init()` synchronously — vite-plugin-monkey injects
 * us at document-end so `document.body` exists. Image-dependent paths
 * (note-box re-projection, image pointer handlers) self-defer via
 * `bindImageHandlers`'s setTimeout retry and the img.load listener.
 *
 * No `src/debug.ts` import yet — the v3.1.1 `__dmna3` debug surface
 * (Phase 1.1's `import.meta.env.DEV`-gated DEV affordance) is deferred
 * to a later Phase 1 task; this file leaves the slot open without
 * referencing a module that doesn't exist (which would break the build).
 */

import {APP_VERSION} from './version';
import {STYLES} from './styles';

import {clearDraft, loadDraft, sweepExpiredDrafts} from './state/draft';
import {applyDraftSnapshot} from './state/draft-snapshot';
import {
  getMode,
  initNotesStore,
  type NotesStoreHooks,
} from './state/notes-store';
import {getView} from './state/post-embed';
import {
  setSanitizedHtmlHooks,
  type SanitizedHtmlHooks,
} from './state/sanitized-html';

import {
  getIsNativeActive,
  initNativeConflictWatch,
  onNativeStateChanged,
} from './state/native-conflict';

import {hasPendingChanges} from './confirm/classify';
import {
  initConfirmFlow,
  runConfirmFlow,
  type ConfirmFlowHooks,
} from './confirm/batch';

import {
  closeMenu,
  createArcMenu,
  initArcMenu,
  openMenu,
  updateArcMenuPosition,
  type ArcMenuHooks,
} from './ui/arc-menu';
import {
  createFloatingButton,
  setFloatingButtonIcon,
  setFloatingButtonIconForMode,
  setNativeActiveHide,
  updateFloatingButtonPosition,
} from './ui/floating-button';
import {hideCreateHint, updateCreateHintPosition} from './ui/create-hint';
import {hideNoteChooser, updateNoteChooserPosition} from './ui/note-chooser';
import {
  applySanitizedResult,
  flushPreviewRequest,
  hideEmbedPreview,
  rebuildEmbedPreview,
  removePreview,
  showEmbedPreview,
  syncPreviewBox,
  updateEmbedFontScale,
} from './ui/embed-preview';
import {
  initNoteBox,
  removeNoteBoxDOM,
  renderNoteBox,
  syncNoteBoxesToImage,
  updateActiveHandleScales,
  updateAllNoteBoxPositions,
  updateNoteVisuals,
  type NoteBoxHooks,
} from './ui/note-box';
import {createColorPicker} from './ui/color-picker';
import {createLinkPopover} from './ui/link-popover';
import {createRubyPopover} from './ui/ruby-popover';
import {createStrokePicker} from './ui/stroke-picker';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  refreshActivePopover,
  showPopover,
  updatePopoverPosition,
} from './ui/popover';
import {
  createStylePopover,
  updateStylePopoverPosition,
} from './ui/style-popover';
import {showTagPopover, updateTagPopoverPosition} from './ui/tag-popover';
import {showToast, showToastWithActions, updateToastPosition} from './ui/toast';

import {
  attachBodyDragListener,
  attachHandleListeners,
  consumeBoxClickSuppression,
} from './interactions/drag-resize';
import {bindImageHandlers} from './interactions/image-pointer';
import {bindLayoutWatch} from './interactions/layout-watch';
import {bindLifecycleSave} from './interactions/lifecycle';
import {schedulePendingRefresh} from './interactions/pending-indicator';
import {bindGlobalHotkeys} from './interactions/keyboard';
import {bindNativeBlockers} from './interactions/native-block';
import {bindScrollFade} from './interactions/scroll-fade';

import {scheduleVisualViewportUpdate} from './utils/visual-viewport';

// ---------------------------------------------------------------------------
// Hook bags (Z5 inversions wired here)
// ---------------------------------------------------------------------------

const notesStoreHooks: NotesStoreHooks = {
  onActiveChanged: (prev, next) => {
    // The hint belongs to the selection a near-miss tap just made; the
    // chooser was asking which note to select.
    hideCreateHint();
    hideNoteChooser();
    // Toggle the orange `is-active` ring off the previous box and onto
    // the next one (whichever sides are non-null).
    if (prev !== null) {
      updateNoteVisuals(prev);
      // Commit, Cancel or any other way out: the preview stops waiting
      // for a typing pause.
      flushPreviewRequest(prev);
    }
    if (next !== null) {
      updateNoteVisuals(next);
      showPopover(next);
    } else {
      hidePopover();
    }
  },
  onNoteRenderRequested: id => {
    renderNoteBox(id);
    // refreshActivePopover internally checks `id === getActiveNoteId()`,
    // so calling it for a render of a non-active note is a safe no-op.
    refreshActivePopover();
  },
  onNoteVisualsChanged: id => updateNoteVisuals(id),
  onNoteRemoved: id => {
    removeNoteBoxDOM(id);
    removePreview(id);
    schedulePendingRefresh();
  },
  onModeChanged: mode => {
    hideNoteChooser();
    setFloatingButtonIconForMode();
    applyEmbedView();
    schedulePendingRefresh();
    // Entering idle is the user's explicit "I'm done with this
    // session" signal — discard the persisted draft so a future
    // page entry doesn't surface a misleading restore prompt
    // (PLAN D4, v4.1).
    if (mode === 'idle') {
      clearDraft();
    }
  },
  onViewChanged: () => {
    hideNoteChooser();
    setFloatingButtonIconForMode();
    applyEmbedView();
  },
  onToast: (msg, level, err) => showToast(msg, level, err),
  onReopenMenuRequested: () => openMenu(),
  hasPendingChanges: () => hasPendingChanges(),
  onTextUndo: (id, snapshot) => applyTextUndoSnapshot(id, snapshot),
  onNotesAdded: () => {
    rebuildEmbedPreview();
    updateAllNoteBoxPositions();
    refreshActivePopover();
  },
};

const confirmFlowHooks: ConfirmFlowHooks = {
  onSendStart: () => {
    closeMenu();
    hideNoteChooser();
    // Hourglass icon is the documented contract from
    // floating-button.ts's setFloatingButtonIcon doc — main.ts owns
    // the literal so the in-flight visual is configurable from the
    // boot site without touching the ui module.
    setFloatingButtonIcon('⏳');
  },
  onSendEnd: () => {
    setFloatingButtonIconForMode();
    schedulePendingRefresh();
  },
  onNoteRenderRequested: id => renderNoteBox(id),
  onNoteVisualsChanged: id => updateNoteVisuals(id),
  onToast: (msg, level, err) => showToast(msg, level, err),
  // A switch the user flipped and canceled stays pending (v6.0).
  showTagPopover: (summary, withTags) =>
    showTagPopover(summary, withTags).finally(schedulePendingRefresh),
};

const noteBoxHooks: NoteBoxHooks = {
  attachBodyDrag: (el, noteId) => attachBodyDragListener(el, noteId),
  attachHandle: (el, position, noteId) =>
    attachHandleListeners(el, position, noteId),
  consumeBoxClickSuppression: () => consumeBoxClickSuppression(),
  onVisualsUpdated: id => {
    schedulePendingRefresh();
    syncPreviewBox(id);
  },
};

const sanitizedHtmlHooks: SanitizedHtmlHooks = {
  onResult: (id, outcome) => applySanitizedResult(id, outcome),
  onPaused: () =>
    showToast('⚠️ Too many previews — paused for a minute', 'warning'),
};

/** Body class of the Embed view (v6.0): MNA's boxes turn into outlines. */
const EMBED_VIEW_CLASS = 'dmna-view-embed';

/**
 * Puts the Embed preview up or down to match mode and view. Runs on
 * every mode and view change; entering active mode in the Embed view
 * shows an empty layer until the notes arrive (`onNotesAdded`).
 */
function applyEmbedView(): void {
  const embed = getMode() === 'active' && getView() === 'embed';
  document.body.classList.toggle(EMBED_VIEW_CLASS, embed);
  if (embed) {
    showEmbedPreview();
  } else {
    hideEmbedPreview();
  }
}

const arcMenuHooks: ArcMenuHooks = {
  onConfirm: () => void runConfirmFlow(),
};

// ---------------------------------------------------------------------------
// Viewport update orchestrator (Task 1.4 composition site)
// ---------------------------------------------------------------------------

/**
 * Composition replacing v3.1.1's monolithic
 * `updateVisualViewportPositions`. Called for every visualViewport
 * resize / scroll (RAF-batched via `scheduleVisualViewportUpdate`) and
 * once synchronously at boot for the initial paint.
 *
 * Each helper is responsible for its own "is this element relevant?"
 * guard — toast/popover/tag-popover return early when their element
 * hasn't been built yet, popover/handle-scale also gate on activeNoteId.
 *
 * Note boxes are in page coords anchored to the image's page-coord
 * rect, which pinch-zoom and scrolling don't change, so
 * `syncNoteBoxesToImage` re-projects them only when that rect has
 * moved. It runs first: it is the one read-then-write-everything step.
 * The page can shift without a window event (Danbooru's mobile nav),
 * which `bindLayoutWatch` reports by calling this same function.
 */
function runViewportUpdate(): void {
  if (syncNoteBoxesToImage()) {
    updateEmbedFontScale();
  }
  updateFloatingButtonPosition();
  updateArcMenuPosition();
  updateToastPosition();
  updatePopoverPosition();
  updateStylePopoverPosition();
  updateActiveHandleScales();
  updateTagPopoverPosition();
  updateCreateHintPosition();
  updateNoteChooserPosition();
}

function scheduleViewportUpdate(): void {
  scheduleVisualViewportUpdate(runViewportUpdate);
}

// ---------------------------------------------------------------------------
// Draft restore prompt (Phase 3, v4.1)
// ---------------------------------------------------------------------------

/**
 * Boot-time check for a persisted draft (Phase 3, v4.1). When a
 * valid draft exists for the current post, surfaces a two-button
 * toast: Restore (primary) applies the snapshot via
 * applyDraftSnapshot — which enters active mode, populates notes /
 * actionLog from the draft, and lets the resulting setMode-driven
 * enterActiveMode fetch supplement with any newly server-side
 * notes (the `insertServerNote` `notes.has` guard makes draft win for
 * shared ids; PLAN D6 deferred to that natural ordering).
 *
 * Discard removes the key. The draft is otherwise left in place
 * after Restore (Q2 = A, 2026-05-12) — the lifecycle handlers will
 * overwrite it the next time the user pauses, and an explicit
 * idle-toggle clears it via onModeChanged.
 *
 * Defensive `mode === 'active'` guard mirrors hasContentToSave's
 * save-side filter — idle drafts shouldn't exist in normal flow,
 * but if one does it has no useful restore semantics.
 */
function checkAndPromptRestore(): void {
  const draft = loadDraft();
  if (!draft) {
    return;
  }
  if (draft.mode !== 'active' || draft.notes.length === 0) {
    return;
  }
  const n = draft.notes.length;
  const message = `Saved draft found (${n} note${n === 1 ? '' : 's'}).\nRestore your work?`;
  showToastWithActions(message, [
    {
      label: 'Restore',
      primary: true,
      onClick: () => {
        void applyDraftSnapshot(draft);
      },
    },
    {
      label: 'Discard',
      onClick: () => clearDraft(),
    },
  ]);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

let initialized = false;

function init(): void {
  if (initialized) {
    return;
  }
  initialized = true;

  // 1. Inject the stylesheet. Must run before `create*` so the first
  //    paint applies the rules (otherwise the button DOM appears
  //    invisible — width:0/height:0/no positioning). v3.1.1 did this
  //    inline at IIFE entry, before init().
  const styleElement = document.createElement('style');
  styleElement.textContent = STYLES;
  document.head.appendChild(styleElement);

  // 2. Pre-build singleton DOM. Each `create*` is idempotent (checks
  //    for an existing element first), so a stray re-call is safe.
  createFloatingButton();
  createArcMenu();
  createPopover();
  createStylePopover();
  createLinkPopover();
  createColorPicker();
  createStrokePicker();
  createRubyPopover();

  // 3. Wire the four Hook bags. Must happen before any state mutation
  //    or send-flow trigger — the `hooks!` non-null asserts inside
  //    notes-store / confirm-batch / note-box / arc-menu rely on this
  //    ordering.
  initNotesStore(notesStoreHooks);
  initConfirmFlow(confirmFlowHooks);
  initNoteBox(noteBoxHooks);
  initArcMenu(arcMenuHooks);
  setSanitizedHtmlHooks(sanitizedHtmlHooks);

  // 4. Bind document-level interactions. `bindImageHandlers` self-
  //    retries on a 1 s timer if the post image isn't in the DOM yet.
  //    `bindNativeBlockers` installs capture-phase blockers for the
  //    `#translate` link + bare-N keydown so they can't fire while
  //    our active mode is on.
  //    `bindScrollFade` clears the popover while the page scrolls.
  bindImageHandlers();
  bindGlobalHotkeys();
  bindNativeBlockers();
  bindScrollFade();

  // 5. Danbooru native conflict watch (Phase 1, v4.2). Subscribes the
  //    floating-button auto-hide branch to body.mode-translation and
  //    the note edit dialog signals; the MutationObserver only
  //    fires on edge changes, so a final manual fanout propagates the
  //    initial state captured inside `initNativeConflictWatch`.
  initNativeConflictWatch();
  onNativeStateChanged(setNativeActiveHide);
  setNativeActiveHide(getIsNativeActive());

  // 6. Initial position pass — pins the floating button / menu to
  //    their persisted edges before the first frame paints.
  runViewportUpdate();

  // 7. visualViewport pinch-zoom / scroll. RAF-batched so multiple
  //    events in one frame coalesce into one DOM-write pass.
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleViewportUpdate);
    window.visualViewport.addEventListener('scroll', scheduleViewportUpdate);
    window.addEventListener('scroll', scheduleViewportUpdate);
  }

  // 8. Re-project note boxes whenever document layout could shift (the
  //    rendered image's page-coord rect changes). The layout watch
  //    covers shifts that fire no window event; it runs the update
  //    synchronously so boxes move in the same frame as the image.
  bindLayoutWatch(runViewportUpdate);
  window.addEventListener('resize', updateAllNoteBoxPositions);
  window.addEventListener('resize', updateEmbedFontScale);
  window.addEventListener('orientationchange', updateAllNoteBoxPositions);
  window.addEventListener('resize', updateCreateHintPosition);
  window.addEventListener('orientationchange', updateCreateHintPosition);

  // 9. Reload / navigate-away guard + draft persist on the page
  //    lifecycle events (see interactions/lifecycle).
  bindLifecycleSave();

  // 10. Force-quit recovery prompt. Surfaces the restore toast when
  //    a valid draft is found for the current post (Phase 3 entry
  //    point). Runs last in init so any earlier failure short-
  //    circuits before the user sees a misleading prompt.
  checkAndPromptRestore();

  // 11. Drop expired drafts of other posts once the page is idle.
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => sweepExpiredDrafts());
  } else {
    setTimeout(() => sweepExpiredDrafts(), 2000);
  }
}

console.log(`[MobileNoteAssist v${APP_VERSION}] loaded`);
init();
