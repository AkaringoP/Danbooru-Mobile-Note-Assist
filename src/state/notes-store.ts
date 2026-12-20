/**
 * Multi-note state store (Layer 2 — state).
 *
 * Owns the high-level mode flag, the view switch and the active-note
 * pointer, and everything that changes them. Exposes:
 *   - data: `notes` Map (read), `actionLog` Map (read), `getMode()`,
 *           `getActiveNoteId()`, `getActiveModeGen()`
 *   - mutators: `setMode`, `setActiveNote`, `popover{Confirm, Cancel,
 *               Delete, Undo}`, `hardDeleteNote`, `addServerNote`,
 *               `createTempNote`, `discardAll`, `toggleEditMode`,
 *               `selectView`
 *   - lifecycle: `initNotesStore(hooks)`
 *
 * Two parts are their own modules (Task 7.44): `note-collection`
 * below it (the `notes` and `actionLog` Maps, the undo-log writes and
 * what a note's own state says about it — re-exported here, so the
 * rest of the script imports from this module) and `draft-snapshot`
 * above it (the collection to a draft and back).
 *
 * All UI side-effects (renderNoteBox, showPopover, showToast, …) are
 * delegated to `NotesStoreHooks` injected by `main.ts` at boot.
 * Cross-module reads from `confirm/classify` (`hasPendingChanges`)
 * also come via the hooks bag — preserves the Z5 layer rule
 * (state ← confirm, never state → confirm).
 */

import {
  asServerNoteId,
  Mode,
  Note,
  NoteId,
  NoteState,
  Rect,
  TextSnapshot,
  ToastLevel,
} from '../types';
import {fetchPostMeta} from '../api/posts';
import {fetchServerNotes, ServerNoteDescriptor} from '../api/notes';
import {getIsNativeActive} from './native-conflict';
import {getView, NoteView, setEmbedSwitch, setView} from './post-embed';
import {getCoverRadius} from './embed-presets';
import {
  COVER_BACKGROUND,
  MSG_COVER_OVER_TEXT,
  MSG_IMAGE_INFO_FAILED,
  MSG_NATIVE_UI_ACTIVE,
  NOTE_BODY_MAX_LENGTH,
} from '../config';
import {coverText, hasNoteText} from '../utils/box-look';
import {overlaps} from '../utils/layer-order';
import {readBoxSettings} from '../utils/note-box-attrs';
import {serverNoteBodyLength} from '../utils/note-body';
import {
  actionLog,
  clearTextActionsForNote,
  commitCheckpoint,
  differsFromConfirmed,
  freshNoteHasWork,
  genNoteId,
  hasPendingOthers,
  isCover,
  isFreshNote,
  notes,
  pushAction,
  restoreNoteTexts,
  setNoteVisualsListener,
} from './note-collection';

export {
  actionLog,
  clearTextActionsForNote,
  genNoteId,
  isCover,
  isDirty,
  isUntouchedCover,
  notes,
  pushAction,
  pushTextAction,
  rewriteNoteTexts,
} from './note-collection';

const MSG_OVER_LENGTH_LIMIT = `⚠️ Over ${NOTE_BODY_MAX_LENGTH} characters — shorten and Commit, or Cancel / Delete`;

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/**
 * Side-effect hooks the store fires into. The store stays in Layer 2;
 * `main.ts` wires concrete implementations (from ui/, confirm/, …) at
 * boot via `initNotesStore`.
 *
 * Each callback documents who is expected to subscribe so the wire-up
 * in `main.ts` is mechanical.
 */
export interface NotesStoreHooks {
  /**
   * Active selection changed. Subscribers:
   *   - ui/note-box: `updateNoteVisuals(prev)` and `updateNoteVisuals(next)`
   *     (so the orange `is-active` class moves between boxes).
   *   - ui/popover: `next !== null ? showPopover(next) : hidePopover()`.
   */
  onActiveChanged: (prev: NoteId | null, next: NoteId | null) => void;

  /**
   * A single note's geometry/text changed → re-render its box.
   * Subscribers:
   *   - ui/note-box: `renderNoteBox(id)`
   *   - ui/popover: when `id === activeNoteId`, sync textarea from
   *     `notes.get(id).current.text`, then `updatePopoverForActiveNote()`
   *     (re-evaluates disabled state) and `updatePopoverPosition()`.
   */
  onNoteRenderRequested: (id: NoteId) => void;

  /**
   * A single note's metadata changed (e.g. `isDeleted` flag flipped)
   * without geometry change. Subscribers:
   *   - ui/note-box: `updateNoteVisuals(id)`
   */
  onNoteVisualsChanged: (id: NoteId) => void;

  /**
   * The note is being removed from the collection (DOM cleanup only —
   * the store handles the Map deletion itself). Subscribers:
   *   - ui/note-box: `removeNoteBoxDOM(id)`
   */
  onNoteRemoved: (id: NoteId) => void;

  /**
   * High-level mode transitioned. Subscribers:
   *   - ui/floating-button: swap the icon (📝 ↔ ✏️).
   *
   * The body classList toggles (`dmna-mode-active` and the defensive
   * `.note-container.hide-notes` reset) stay inline in `setMode`
   * since they're document-level globals, not bound to any one
   * UI module.
   */
  onModeChanged: (mode: Mode) => void;

  /**
   * Active mode switched between the Edit and Embed views (v6.0 §3.1).
   * Entering and leaving active mode fire `onModeChanged` instead;
   * its subscribers read the view with `getView()`. Subscribers:
   *   - ui/floating-button: swap the icon (✏️ ↔ 🎨).
   *   - ui/note-chooser: close it.
   */
  onViewChanged: (view: NoteView) => void;

  /** Status notification. Subscribers: ui/toast.showToast. */
  onToast: (message: string, level: ToastLevel, err?: unknown) => void;

  /**
   * Discard-confirm declined → reopen the arc menu so the user can
   * pick Confirm (or per-note ↶) instead. Subscribers:
   *   - ui/arc-menu: `openMenu()`.
   */
  onReopenMenuRequested: () => void;

  /**
   * Pull from `confirm/classify`. Resolves the `state → confirm`
   * reverse-dependency that v3.1.1's monolithic IIFE hid via shared
   * closure. Subscribers:
   *   - confirm/classify: `hasPendingChanges()`.
   */
  hasPendingChanges: () => boolean;

  /**
   * popoverUndo popped a `'text'` action — restore the textarea value
   * and selection from the snapshot. The state layer can't poke the
   * DOM directly (Z5 layer 2 → layer 3 would invert), so the
   * concrete restore lives in ui/popover via this hook. Subscribers:
   *   - ui/popover: `applyTextUndoSnapshot(noteId, snapshot)`.
   */
  onTextUndo: (noteId: NoteId, snapshot: TextSnapshot) => void;

  /**
   * A batch of notes entered the collection without being rendered
   * (edit-mode entry, draft restore). Rendering them one by one read
   * the image rect per note between style writes — 9 s of layout for
   * 1000 notes on a throttled phone (v5.1 Task 3.5). Subscribers:
   *   - ui/note-box: `updateAllNoteBoxPositions()` (one rect read)
   *   - ui/popover: `refreshActivePopover()`
   */
  onNotesAdded: (ids: NoteId[]) => void;
}

let hooks: NotesStoreHooks | null = null;

/** Wire side-effect hooks; `main.ts` calls this once at boot. */
/**
 * The hooks, for the store's parts above it (`state/draft-snapshot`),
 * which fire the same side effects. Only after `initNotesStore`.
 */
export function notesStoreHooks(): NotesStoreHooks {
  return hooks!;
}

export function initNotesStore(h: NotesStoreHooks): void {
  hooks = h;
  setNoteVisualsListener(h.onNoteVisualsChanged);
}

// ---------------------------------------------------------------------------
// State (closure → module-level)
// ---------------------------------------------------------------------------

let mode: Mode = 'idle';
let activeNoteId: NoteId | null = null;
/** See `setSelectionLocked`. */
let selectionLocked = false;
/**
 * On from the active-mode entry until the post's notes are in (or their
 * load failed): no note can be made meanwhile (Task 7.14). A tap right
 * after turning a view on made a box before the notes under it showed.
 */
let notesLoading = false;
/** See `setNotePick`. */
let pickHandler: ((id: NoteId) => void) | null = null;
/**
 * A mouse press picks on `pointerdown`; its trailing click asks for the
 * same note again and must not select it.
 */
let lastPick: {id: NoteId; at: number} | null = null;
const PICK_TRAILING_MS = 500;
let activeModeGen = 0;

export function getMode(): Mode {
  return mode;
}

export function getActiveNoteId(): NoteId | null {
  return activeNoteId;
}

/**
 * Generation counter, incremented on every active-mode entry/exit.
 * Async fetches inside `enterActiveMode` capture the value at start
 * and bail out on return if it no longer matches — prevents stale
 * server notes from being injected after the user toggled off.
 */
export function getActiveModeGen(): number {
  return activeModeGen;
}

// ---------------------------------------------------------------------------
// Mode + active-note transitions
// ---------------------------------------------------------------------------

/**
 * Empties the collection + actionLog + clears active selection. Used
 * by `setMode('idle')` and the discard-confirm path; also exposed
 * for the debug surface.
 */
export function discardAll(): void {
  for (const id of [...notes.keys()]) {
    hooks!.onNoteRemoved(id);
  }
  notes.clear();
  actionLog.clear();
  setActiveNote(null);
  // The Confirm popover's switch goes with the changes it was set for.
  setEmbedSwitch(null);
}

/**
 * Switches the high-level mode. Idempotent on same-mode input.
 *
 * Native conflict gate (Phase 1, v4.2): an 'active' entry is dropped
 * when Danbooru's own translation mode or edit dialog is open — see
 * `state/native-conflict`. A toast tells the user to close native
 * first. Idle entries (deactivation) are never gated. The check sits
 * here, not in `toggleEditMode`, so all three Edit-toggle paths plus
 * `applyDraftSnapshot`'s restore-time setMode are gated by one rule.
 *
 * Side effects:
 *   - 'active': fires `onModeChanged` (the floating-button hook
 *     swaps the icon to ✏️), toggles the `dmna-mode-active` body
 *     class (which surfaces e.g. crosshair cursor on the image),
 *     bumps `activeModeGen`, and fires the async server-note fetch
 *     (`enterActiveMode`).
 *   - 'idle': bumps `activeModeGen` (implicitly cancels any in-flight
 *     `enterActiveMode`), runs `discardAll`, fires `onModeChanged`
 *     (the floating-button hook restores 📝), removes the body class,
 *     and defensively resets `.note-container.hide-notes` (see below).
 */
export function setMode(newMode: Mode): void {
  if (mode === newMode) {
    return;
  }
  if (newMode === 'active' && getIsNativeActive()) {
    hooks!.onToast(MSG_NATIVE_UI_ACTIVE, 'info');
    return;
  }
  mode = newMode;
  if (newMode === 'idle') {
    setView('note');
  }
  hooks!.onModeChanged(newMode);
  if (newMode === 'active') {
    document.body.classList.add('dmna-mode-active');
    activeModeGen++;
    notesLoading = true;
    // Fire-and-forget — setMode returns synchronously while the
    // post-meta + server-notes fetches run, gated by `activeModeGen`
    // so a fast off-toggle invalidates them on resolve.
    void enterActiveMode(activeModeGen);
  } else {
    activeModeGen++;
    notesLoading = false;
    discardAll();
    document.body.classList.remove('dmna-mode-active');
    // Defensive: Danbooru's notes.js binds a mousedown on
    // `#image-container` that, on a short tap, toggles `.hide-notes`
    // on `.note-container` (its own native show/hide flag). Even with
    // our capture-phase blocker, a stray prior interaction can have
    // left that class on. Without this reset, native notes stay
    // hidden after we go idle and the user has to refresh.
    const noteContainer = document.querySelector('.note-container');
    if (noteContainer) {
      noteContainer.classList.remove('hide-notes');
    }
  }
}

/**
 * Async tail of the active-mode transition: fetches post metadata (for
 * the image-space ↔ display-space scale) and then the existing notes,
 * populating the collection. Both steps gate on `gen === activeModeGen`
 * so a fast off-toggle (or another active entry) cleanly cancels
 * whatever's still in flight without leaving stale boxes around.
 */
async function enterActiveMode(gen: number): Promise<void> {
  try {
    await loadPostNotes(gen);
  } finally {
    if (gen === activeModeGen) {
      notesLoading = false;
    }
  }
}

async function loadPostNotes(gen: number): Promise<void> {
  try {
    await fetchPostMeta();
  } catch (err) {
    if (gen !== activeModeGen) {
      return;
    }
    hooks!.onToast(MSG_IMAGE_INFO_FAILED, 'error', err);
    return;
  }
  if (gen !== activeModeGen || mode !== 'active') {
    return;
  }

  let serverNotes: ServerNoteDescriptor[];
  try {
    serverNotes = await fetchServerNotes();
  } catch (err) {
    if (gen !== activeModeGen) {
      return;
    }
    hooks!.onToast("⚠️ Couldn't load notes — try again", 'error', err);
    return;
  }
  if (gen !== activeModeGen || mode !== 'active') {
    return;
  }

  const added = serverNotes.flatMap(sn => {
    const id = insertServerNote(sn);
    return id ? [id] : [];
  });
  if (added.length > 0) {
    hooks!.onNotesAdded(added);
  }
}

/**
 * Single entry point for the three Edit-mode toggle paths (arc-menu
 * ✏️, floating-button double-tap, Shift+N hotkey). Decides direction
 * from the current mode, dispatches to `tryDeactivate` / `setMode`,
 * and emits the matching toast — only after `tryDeactivate` actually
 * succeeded (the dirty-confirm prompt can decline and leave us in
 * active mode, in which case no toast).
 */
export function toggleEditMode(): void {
  // Read via the getter so TS doesn't narrow `mode` across the
  // `tryDeactivate()` call (which can mutate it transitively via
  // `setMode`).
  if (getMode() === 'active') {
    turnOff();
  } else {
    turnOn('note');
  }
}

const VIEW_LABEL: Record<NoteView, string> = {note: 'Edit', embed: 'Embed'};

/**
 * The arc menu's Edit and Embed items (v6.0 §3.1). From idle, enters
 * active mode in that view; Embed has no entry condition, a post
 * without notes included (D18). The current view's item turns editing
 * off like `toggleEditMode`; the other item only switches the view.
 */
export function selectView(next: NoteView): void {
  if (getMode() !== 'active') {
    turnOn(next);
  } else if (getView() === next) {
    turnOff();
  } else {
    switchView(next);
  }
}

function turnOn(next: NoteView): void {
  setView(next);
  setMode('active');
  if (getMode() === 'active') {
    hooks!.onToast(`${VIEW_LABEL[next]} mode on`, 'info');
  } else {
    setView('note');
  }
}

function turnOff(): void {
  const label = VIEW_LABEL[getView()];
  tryDeactivate();
  if (getMode() === 'idle') {
    hooks!.onToast(`${label} mode off`, 'info');
  }
}

/**
 * Notes, undo stacks and the draft stay as they are. The selection is
 * left the way selecting another note leaves it — a fresh new box
 * settled, edits kept, refused while the note is over the length
 * limit — and then cleared, since each view opens its own popover.
 */
function switchView(next: NoteView): void {
  const prev = activeNoteId;
  if (prev !== null) {
    if (isOverLengthLimit(prev)) {
      hooks!.onToast(MSG_OVER_LENGTH_LIMIT, 'warning');
      return;
    }
    settleFreshNoteOnSwitch(prev);
    activeNoteId = null;
    hooks!.onActiveChanged(prev, null);
  }
  setView(next);
  hooks!.onViewChanged(next);
  hooks!.onToast(`${VIEW_LABEL[next]} mode on`, 'info');
}

/**
 * The Z11 off-attempt: if there are any pending changes (notes that
 * Confirm would actually send), prompts the user with
 * `window.confirm('Discard all changes and turn off?')`. Acceptance
 * runs `setMode('idle')`; cancellation re-opens the arc menu (via
 * hook) so the user can pick Confirm instead (or per-note ↶ from
 * the popover). With no pending changes, off happens immediately.
 *
 * The "pending" check (vs. a naive `isDirty` count) excludes fresh-
 * new uncommitted temps and soft-deleted ✔'d temps — both are silent-
 * drop at Confirm time, so deactivating in their presence is a server
 * no-op and shouldn't pop a dialog.
 *
 * `hasPendingChanges` lives in `confirm/classify`; the hook bag
 * surfaces it back into the store so the Z5 dependency direction
 * stays state ← confirm.
 */
function tryDeactivate(): void {
  if (hooks!.hasPendingChanges()) {
    // window.confirm is a deliberately simple Phase 3 choice (the v3.1
    // backlog has a custom-modal upgrade). It blocks the page until
    // dismissed, which is fine for a destructive action.
    const ok = window.confirm('Discard all changes and turn off?');
    if (ok) {
      setMode('idle');
    } else {
      hooks!.onReopenMenuRequested();
    }
  } else {
    setMode('idle');
  }
}

/**
 * Sets the active note (the one currently being worked on). Pass null
 * to clear. Fires `onActiveChanged` with both the previous and new id
 * so subscribers can update visuals on each side and show/hide the
 * popover in one step.
 *
 * Switching straight from a fresh new box (never ✔'d) to another note
 * settles that box first, so no un-committed new box is left behind
 * without its popover — Confirm would silently drop it (v5.1 Task
 * 1.6). Clearing the selection (`null`) is left to the callers, which
 * already route fresh new boxes (✔ / ✖ / 🗑 / outside tap / Esc).
 *
 * A note over the server's length limit keeps the selection: switching
 * would auto-commit a fresh box, or leave an edited note's text for
 * Confirm to send, and Danbooru rejects it whole. Commit (after
 * shortening), Cancel, Delete, outside tap and Esc still close it.
 */
export function setActiveNote(noteId: NoteId | null): void {
  if (activeNoteId === noteId) {
    return;
  }
  if (noteId !== null && selectionLocked) {
    return;
  }
  if (activeNoteId !== null && noteId !== null) {
    if (
      lastPick?.id === noteId &&
      Date.now() - lastPick.at < PICK_TRAILING_MS
    ) {
      return;
    }
    if (pickHandler) {
      const handler = pickHandler;
      pickHandler = null;
      lastPick = {id: noteId, at: Date.now()};
      handler(noteId);
      return;
    }
    if (isOverLengthLimit(activeNoteId)) {
      hooks!.onToast(MSG_OVER_LENGTH_LIMIT, 'warning');
      return;
    }
    settleFreshNoteOnSwitch(activeNoteId);
  }
  const prev = activeNoteId;
  activeNoteId = noteId;
  hooks!.onActiveChanged(prev, noteId);
}

/**
 * While on, no note can be selected or made (v6.0). The Confirm flow
 * turns it on once it has read what it will send: the summary and the
 * send work on that reading, so a note opened behind the Confirm
 * popover was edited for nothing — neither sent nor kept as pending.
 */
export function setSelectionLocked(on: boolean): void {
  selectionLocked = on;
}

export function isSelectionLocked(): boolean {
  return selectionLocked;
}

/** The post's notes are still loading: see `notesLoading`. */
export function areNotesLoading(): boolean {
  return notesLoading;
}

/**
 * The next note the user selects is handed to `handler` instead
 * (the Presets row's Copy, v6.0); the selection stays. Every path that
 * selects another note — a box tap, a mouse press, the chooser — goes
 * through `setActiveNote`, so all of them pick. `null` stops picking.
 */
export function setNotePick(handler: ((id: NoteId) => void) | null): void {
  pickHandler = handler;
  if (handler) {
    lastPick = null;
  }
}

export function isPickingNote(): boolean {
  return pickHandler !== null;
}

function isOverLengthLimit(id: NoteId): boolean {
  const note = notes.get(id);
  return (
    !!note &&
    !note.isDeleted &&
    serverNoteBodyLength(note.current.text) > NOTE_BODY_MAX_LENGTH
  );
}

/**
 * Work in it → checkpoint it exactly like ✔ (undoable with ↶). None →
 * remove the box, the same as an outside tap.
 */
function settleFreshNoteOnSwitch(id: NoteId): void {
  const note = notes.get(id);
  if (!note || note.isServerNote || note.everConfirmed) {
    return;
  }
  if (freshNoteHasWork(note)) {
    commitCheckpoint(id, note);
  } else {
    discardFreshNote(id);
  }
}

/**
 * An outside tap (v6.0.1): the note closes and keeps what was done in
 * it, as ✔ would — text, box settings, moves, other notes an Order
 * move rewrote. Until v6.0.0 it reverted like Cancel, which threw away
 * whatever was not ✔'d. A fresh note goes the way selecting another
 * note leaves it: kept as a checkpoint once worked on, removed while
 * blank or untouched. A note over the length limit stays open (the
 * server would refuse it whole). Esc and Cancel still revert. Returns
 * whether anything was committed.
 */
export function keepActiveNoteEdits(): boolean {
  const id = activeNoteId;
  if (id === null) {
    return false;
  }
  const note = notes.get(id);
  if (!note) {
    setActiveNote(null);
    return false;
  }
  if (isOverLengthLimit(id)) {
    hooks!.onToast(MSG_OVER_LENGTH_LIMIT, 'warning');
    return false;
  }
  let kept = false;
  if (isFreshNote(note)) {
    kept = freshNoteHasWork(note);
    settleFreshNoteOnSwitch(id);
  } else if (
    !note.isDeleted &&
    (differsFromConfirmed(note) || hasPendingOthers(id))
  ) {
    commitCheckpoint(id, note);
    kept = true;
  } else {
    // Nothing to keep: the 'text' steps (if any) net to no change.
    clearTextActionsForNote(id);
  }
  setActiveNote(null);
  return kept;
}

/**
 * Esc on a fresh cover: kept as a checkpoint once
 * it was changed, removed while it is as it was made (TASK 3.2). A
 * fresh text box is removed either way, as in v5.3.2 (an outside tap
 * goes through `keepActiveNoteEdits` instead).
 */
export function settleFreshCover(id: NoteId): void {
  const note = notes.get(id);
  if (!note || !isFreshNote(note) || !isCover(note)) {
    return;
  }
  settleFreshNoteOnSwitch(id);
  setActiveNote(null);
}

// ---------------------------------------------------------------------------
// Per-note popover commands
// ---------------------------------------------------------------------------

/**
 * Per-note Undo (popover ↶). Pops the latest entry from this note's
 * stack and reverses it.
 *
 * - 'create'    — hard-delete (cancel creation). `hardDeleteNote` also
 *                 wipes this note's stack via `actionLog.delete`, which
 *                 is a no-op now that the create entry was popped + the
 *                 empty stack was cleaned above. Either way idempotent.
 * - 'edit'      — restore both `current` AND `confirmedState` to the
 *                 prior snapshot (✔ commits both, so undo reverts both).
 * - 'delete'    — flip `isDeleted=false`, restore `current` defensively,
 *                 then re-render: the popover may currently be open and
 *                 bound to this note (the user re-tapped the red-dashed
 *                 box, then pressed ↶), so the disabled/highlighted
 *                 state needs to flip back to "live."
 * - 'transform' — geometry-only revert (drag/resize gesture). Restoring
 *                 `text` or `confirmedState` would clobber unrelated
 *                 typing or a prior ✔ that happened before the drag.
 *
 * Replaces the global Undo arc-menu item that was a Phase 5 stub
 * (Wave 3.5 simplified v3.0 scope to per-note only).
 */
export function popoverUndo(noteId: NoteId): void {
  const stack = actionLog.get(noteId);
  if (!stack || stack.length === 0) {
    hooks!.onToast('Nothing to undo for this note', 'info');
    return;
  }
  const entry = stack.pop()!;
  if (stack.length === 0) {
    actionLog.delete(noteId);
  }
  if (entry.type === 'create') {
    hardDeleteNote(noteId);
    return;
  }
  const note = notes.get(noteId);
  if (!note) {
    return;
  }
  if (entry.type === 'edit') {
    note.current = {...entry.prevState};
    note.confirmedState = {...entry.prevState};
    if (entry.others) {
      restoreNoteTexts(entry.others);
    }
    hooks!.onNoteRenderRequested(noteId);
  } else if (entry.type === 'delete') {
    note.isDeleted = false;
    // Restore current to the state at delete-time. Defensive: with
    // drag/resize disabled on soft-deleted boxes (and the popover's
    // editing controls all disabled), current shouldn't have drifted
    // — but if a future change ever lets it, this keeps undo
    // deterministic.
    note.current = {...entry.prevState};
    hooks!.onNoteRenderRequested(noteId);
  } else if (entry.type === 'transform') {
    // Geometry-only revert: restoring text or confirmedState here
    // would also undo unrelated typing / clobber a prior ✔ that
    // happened before the drag.
    note.current.x = entry.prevState.x;
    note.current.y = entry.prevState.y;
    note.current.w = entry.prevState.w;
    note.current.h = entry.prevState.h;
    hooks!.onNoteRenderRequested(noteId);
  } else if (entry.type === 'text') {
    // Sync the in-memory `current.text` so the next ✔ commits the
    // restored value (and any draft snapshot captured before the user
    // re-types). The textarea's own value + caret is restored by the
    // ui-side hook below.
    note.current.text = entry.prevState.text;
    if (entry.others) {
      restoreNoteTexts(entry.others);
    }
    if (entry.at) {
      note.current.x = entry.at.x;
      note.current.y = entry.at.y;
      hooks!.onNoteRenderRequested(noteId);
    }
    hooks!.onTextUndo(noteId, entry.prevState);
  }
}

/**
 * ✔ — Commit the current geometry and text as the new checkpoint
 * (`confirmedState`). Push an 'edit' action to the log so the popover
 * ↶ button can roll back to the previous checkpoint.
 *
 * `setActiveNote(null)` already triggers `onActiveChanged(prev=noteId,
 * null)` whose subscriber updates visuals on `prev`. The trailing
 * `onNoteVisualsChanged` mirrors v3.1.1's redundant-but-defensive
 * second call (preserved for behavior parity in Phase 1; Phase 2 may
 * collapse).
 */
export function popoverConfirm(noteId: NoteId): void {
  const note = notes.get(noteId);
  if (!note) {
    return;
  }
  commitCheckpoint(noteId, note);
  // setActiveNote(null) fires onActiveChanged(prev=noteId, null),
  // whose main.ts subscriber refreshes the prev box's visuals.
  // v3.1.1 had a redundant `onNoteVisualsChanged(noteId)` here too —
  // collapsed in v4.1 Phase 4 (B4) since the visual transition is
  // fully handled by the active-change path.
  setActiveNote(null);
}

/**
 * ✖ — Two cases:
 *   1. Fresh-new note (`!isServerNote && !everConfirmed`): no prior
 *      checkpoint to revert to, so ✖ behaves like 🗑 next to it —
 *      hard-delete (cancel the creation entirely). Mirrors Esc and
 *      outside-tap dismissal.
 *   2. Confirmed temp / server note: revert `current` to the latest
 *      `confirmedState`. The note stays in the collection — ✖ here
 *      is "discard pending edits," not "delete the note." Use 🗑 to
 *      delete (which on a confirmed note soft-deletes for undo).
 */
export function popoverCancel(noteId: NoteId): void {
  const note = notes.get(noteId);
  if (!note) {
    return;
  }
  const isFreshNew = !note.isServerNote && !note.everConfirmed;
  if (isFreshNew) {
    discardFreshNote(noteId);
    return;
  }
  note.current = {...note.confirmedState};
  // Drop accumulated 'text' snapshots — current text just rolled back
  // to confirmedState, so any in-progress style-mutation history is
  // now unreachable and would otherwise let a later ↶ resurrect a
  // markup the user just canceled (Phase 5-h Task 5.22).
  clearTextActionsForNote(noteId);
  hooks!.onNoteRenderRequested(noteId);
  setActiveNote(null);
}

/**
 * 🗑 — Routing depends on whether the note has a state worth keeping
 * around for undo:
 *   - Fresh-new (`!isServerNote && !everConfirmed`): no committed state
 *     exists — hard-delete (DOM + Map gone, actionLog stripped).
 *   - Confirmed temp OR server note: soft-delete (red dashed, kept in
 *     the collection so the popover ↶ can restore it). Pushes a
 *     'delete' action with the prior `current` as the prevState.
 *     Phase 4 Confirm-time will route soft-deleted server notes to
 *     DELETE and silently drop soft-deleted temps (never persisted).
 */
export function popoverDelete(noteId: NoteId): void {
  const note = notes.get(noteId);
  if (!note) {
    return;
  }
  const isFreshNew = !note.isServerNote && !note.everConfirmed;
  if (isFreshNew) {
    discardFreshNote(noteId);
  } else {
    pushAction(noteId, 'delete', {...note.current});
    note.isDeleted = true;
    // Same B4 collapse as popoverConfirm — setActiveNote(null) fires
    // onActiveChanged(prev=noteId, null) whose subscriber refreshes
    // the prev box's visuals (now showing the red-dashed soft-delete
    // styling). No redundant onNoteVisualsChanged call.
    setActiveNote(null);
  }
}

/**
 * Throws away a new note that was never ✔'d (Cancel, Delete, outside
 * tap): other notes its edits rewrote go back first. Not for the send
 * paths, which drop a note whose edits were sent — those stay.
 */
export function discardFreshNote(id: NoteId): void {
  clearTextActionsForNote(id);
  hardDeleteNote(id);
}

/**
 * Removes a note from existence: clears the selection if it was the
 * active one, drops its DOM (via hook), its Map entry and its action
 * log. It puts nothing back in other notes — the send paths call it
 * after a POST or DELETE went through. A fresh note that goes away
 * unsent leaves through `discardFreshNote`.
 */
export function hardDeleteNote(id: NoteId): void {
  if (activeNoteId === id) {
    setActiveNote(null);
  }
  hooks!.onNoteRemoved(id);
  notes.delete(id);
  actionLog.delete(id);
}

// ---------------------------------------------------------------------------
// Server / temp note creation
// ---------------------------------------------------------------------------

/**
 * Adds a server-loaded note to the collection (idempotent on duplicate
 * id) and renders its DOM. Called by `enterActiveMode` after
 * `fetchServerNotes` resolves.
 */
export function addServerNote(sn: ServerNoteDescriptor): void {
  const id = insertServerNote(sn);
  if (id) {
    hooks!.onNoteRenderRequested(id);
  }
}

/**
 * Puts a server note into the collection without rendering it.
 * Returns its id, or null when the id is already present (a restored
 * draft wins over the server copy).
 */
function insertServerNote(sn: ServerNoteDescriptor): NoteId | null {
  const id = asServerNoteId(sn.id);
  if (notes.has(id)) {
    return null;
  }
  const state: NoteState = {
    x: sn.x,
    y: sn.y,
    w: sn.width,
    h: sn.height,
    text: sn.body || '',
  };
  const note: Note = {
    current: {...state},
    initialState: {...state},
    confirmedState: {...state},
    isDeleted: false,
    isServerNote: true,
    everConfirmed: false,
    domElement: null,
  };
  notes.set(id, note);
  return id;
}

/**
 * Creates the note a tap or drag on the image makes over `rect` (image
 * px) and selects it: a blank text box in the Edit view, a cover in the
 * Embed view (white, with the corners last written in this page).
 * Returns null, with nothing left behind, when the selected note can't
 * be left (over the length limit) or the selection is locked. Ends a
 * note pick (`setNotePick`).
 */
export function createNewNote(rect: Rect): NoteId | null {
  if (selectionLocked || notesLoading) {
    return null;
  }
  // A new note is not a pick: selecting it would hand the Presets
  // row's Copy a blank cover to copy from and leave nothing made.
  pickHandler = null;
  const text =
    getView() === 'embed' ? coverText(COVER_BACKGROUND, getCoverRadius()) : '';
  const id = createTempNote({...rect, text});
  setActiveNote(id);
  if (activeNoteId !== id) {
    hardDeleteNote(id);
    return null;
  }
  if (text && coversTextNote(id)) {
    hooks!.onToast(MSG_COVER_OVER_TEXT, 'info');
  }
  return id;
}

/**
 * Whether the new cover `id` is drawn over a note with text: one it
 * overlaps on its own level or below (on one level, the newer note is
 * drawn on top).
 */
function coversTextNote(id: NoteId): boolean {
  const cover = notes.get(id);
  if (!cover) {
    return false;
  }
  const level = readBoxSettings(cover.current.text).level;
  for (const [otherId, other] of notes) {
    if (
      otherId !== id &&
      !other.isDeleted &&
      overlaps(cover.current, other.current) &&
      hasNoteText(other.current.text) &&
      readBoxSettings(other.current.text).level <= level
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Creates a new temp note with the given image-space state and renders
 * it. Pushes a 'create' entry to actionLog so per-note Undo (popover ↶)
 * can roll it back. Returns the generated noteId.
 */
export function createTempNote(state: NoteState): NoteId {
  const id = genNoteId();
  const note: Note = {
    current: {...state},
    initialState: {...state},
    confirmedState: {...state},
    isDeleted: false,
    isServerNote: false,
    everConfirmed: false,
    domElement: null,
  };
  notes.set(id, note);
  pushAction(id, 'create', null);
  hooks!.onNoteRenderRequested(id);
  return id;
}
