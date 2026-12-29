/**
 * Confirm-time tag popover (v3.0 Phase 4 D9) — surfaces the four
 * translation-status TAG_OPTIONS as toggle switches and resolves a
 * Promise with the add/remove delta on Submit (or null on Cancel).
 *
 * Layer 3 (ui). Module-private state owns:
 *   - the lazily-built popover DOM (`tagPopoverElement`)
 *   - `tagPopoverInitialTags`: the tags the post had at open time
 *     (snapshot used to compute the delta at submit)
 *   - `tagPopoverState`: the live working state of the four toggles
 *     (mutated through `applyTagConstraints` so the four rules stay
 *     invariant across every click)
 *   - `pendingTagPopoverResolver`: the in-flight Promise's resolve
 *     function — null when no popover is open
 *   - the Embed notes switch (v6.0 §3.5): the server's flag and the
 *     switch's value while the popover is open
 *
 * Public surface:
 *   - `showTagPopover(summary, withTags)` — Promise wrapper. Shows the
 *     send summary and, with `withTags`, the toggles pre-set per the
 *     post's current tag_string; waits for the user. Wired into
 *     `confirm/batch.ConfirmFlowHooks.showTagPopover` by main.ts.
 *   - `updateTagPopoverPosition()` — re-pin to the LEFT of the
 *     floating button (anchored to its position via
 *     `floating-button.getButtonMargins`). Called by main.ts's
 *     viewport-update orchestrator on pinch zoom / scroll / resize.
 *
 * Toggle constraint rules (PLAN.md D9):
 *   1. `translated` is exclusive — turning it on flips the other
 *      three off.
 *   2. Any non-`translated` tag turning on flips `translated` off.
 *   3. `check_translation` or `partially_translated` turning on
 *      forces `translation_request` on (and locks it on).
 *   4. Turning `c_t` / `p_t` off does NOT auto-unlock `t_r` — it
 *      stays on until the user explicitly turns it off.
 */

import {
  TAG_LABELS,
  TAG_OPTIONS,
  TAG_POPOVER_GAP,
  TAG_POPOVER_WIDTH,
  BTN_SIZE,
} from '../config';
import {ChangeSummary, TagDelta} from '../types';
import {fetchPostEditBase} from '../api/posts';
import {notes} from '../state/notes-store';
import {
  getEmbedSwitch,
  getServerEmbedded,
  getView,
  setEmbedSwitch,
} from '../state/post-embed';
import {getButtonMargins} from './floating-button';
import {showToast} from './toast';

export const MSG_NOTHING_TO_SUBMIT =
  'Nothing to send — switch Embed notes first';

// ---------------------------------------------------------------------------
// Module-private state
// ---------------------------------------------------------------------------

let tagPopoverElement: HTMLElement | null = null;
let tagPopoverSummaryElement: HTMLElement | null = null;
let tagPopoverTagsSection: HTMLElement[] = [];
let tagPopoverInitialTags: Set<string> | null = null;
let tagPopoverBaseTagString = '';
let tagPopoverState: Record<string, boolean> | null = null;
let pendingTagPopoverResolver: ((result: TagDelta | null) => void) | null =
  null;

let embedSection: HTMLElement | null = null;
let embedRow: HTMLElement | null = null;
let embedNotice: HTMLElement | null = null;
let lastSummary: ChangeSummary | null = null;
let submitButton: HTMLButtonElement | null = null;
/** The switch while the popover is open: the server's flag and its value. */
let embed: {base: boolean; on: boolean; shown: boolean} | null = null;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Confirm popover entry point. Always shows the send summary (v5.1
 * Task 2.4). With `withTags` (Phase 4 D9) it first fetches the post's
 * current `tag_string` and shows the toggles pre-set per existing
 * tags; without it (a move-only batch) there is no fetch and no
 * toggles. Resolves with the add/remove delta on Submit (empty without
 * tags) or `null` on Cancel.
 *
 * Tag-string fetch failure → resolves to `null` after a toast.
 * `runConfirmFlow` treats `null` as user-cancel and aborts the entire
 * send, which is the correct UX when the network's down: opening the
 * popover with all toggles OFF (v3.1.1's behavior) was misleading
 * because the user couldn't see their existing tag state, and any
 * downstream PATCH would also fail. Abort + toast + stay in active
 * mode is cleaner.
 */
export async function showTagPopover(
  summary: ChangeSummary,
  withTags: boolean,
): Promise<TagDelta | null> {
  let tagString = '';
  let serverEmbedded = getServerEmbedded();
  // With no note changes the flag is all this send can change, so it
  // is read afresh rather than trusted from entry.
  const flagOnly = !hasNoteChanges(summary);
  if (
    withTags ||
    (embedSwitchWanted(summary) && (serverEmbedded === null || flagOnly))
  ) {
    try {
      const base = await fetchPostEditBase();
      tagString = withTags ? base.tagString : '';
      serverEmbedded = base.hasEmbeddedNotes ?? serverEmbedded;
    } catch (err) {
      showToast(
        withTags
          ? "⚠️ Couldn't load tags — try again"
          : "⚠️ Couldn't load the post — try again",
        'error',
        err,
      );
      return null;
    }
  }
  embed = embedSwitchState(summary, serverEmbedded ?? false);
  const initialTags = new Set(
    tagString.split(/\s+/).filter(t => TAG_OPTIONS.includes(t)),
  );
  return new Promise<TagDelta | null>(resolve => {
    // Defensive: if a previous popover somehow stayed open, cancel
    // it before opening a new one.
    if (pendingTagPopoverResolver) {
      const stale = pendingTagPopoverResolver;
      pendingTagPopoverResolver = null;
      stale(null);
    }
    pendingTagPopoverResolver = resolve;
    tagPopoverBaseTagString = tagString;
    openTagPopover(initialTags, summary, withTags);
  });
}

/**
 * Re-projects the tag popover to the LEFT of the floating button,
 * with its bottom edge aligned to the button's bottom edge so the
 * popover extends UPWARD. The arrow (CSS-positioned at popover's
 * bottom-right with `bottom:12px`) lines up with the button's
 * vertical center. Called on open and every visualViewport change
 * so the popover follows the floating button under pinch zoom /
 * scroll.
 *
 * Bottom-anchoring (vs. vertical-centering on the button) is what
 * keeps the popover's Submit/Cancel row visible: with the floating
 * button typically near the bottom of the viewport, a centered
 * popover overflows below the fold.
 */
export function updateTagPopoverPosition(): void {
  if (!tagPopoverElement) {
    return;
  }
  const vv = window.visualViewport;
  const scale = vv ? vv.scale : 1;
  const invScale = 1 / scale;
  const vvWidth = vv ? vv.width : window.innerWidth;
  const vvHeight = vv ? vv.height : window.innerHeight;
  const vvPageLeft = vv ? vv.pageLeft : window.pageXOffset;
  const vvPageTop = vv ? vv.pageTop : window.pageYOffset;

  const {marginX, marginY} = getButtonMargins();

  // Floating button center in viewport CSS pixels (counter-scaled).
  const btnCenterX = vvWidth - (marginX + BTN_SIZE / 2) * invScale;
  const btnCenterY = vvHeight - (marginY + BTN_SIZE / 2) * invScale;

  // Horizontal: arrow tip sits TAG_POPOVER_GAP visual pixels left of
  // the floating button's left edge. Popover extends left from there.
  // Vertical: popover bottom = button bottom; popover extends up.
  const btnVisualHalf = (BTN_SIZE / 2) * invScale;
  const arrowW = 8; // CSS px (intrinsic, scaled by invScale visually)
  const popW = TAG_POPOVER_WIDTH;
  const popH = tagPopoverElement.offsetHeight;
  const arrowTipX = btnCenterX - btnVisualHalf - TAG_POPOVER_GAP * invScale;
  const popoverRightX = arrowTipX - arrowW * invScale;
  const popoverLeftX = popoverRightX - popW * invScale;
  const popoverBottomY = btnCenterY + btnVisualHalf;
  const popoverTopY = popoverBottomY - popH * invScale;

  // transform-origin is 0 0; convert viewport coords to page coords.
  const tx = vvPageLeft + popoverLeftX;
  const ty = vvPageTop + popoverTopY;
  tagPopoverElement.style.transform = `translate(${tx}px, ${ty}px) scale(${invScale})`;
}

// ---------------------------------------------------------------------------
// Embed notes switch (v6.0 §3.5)
// ---------------------------------------------------------------------------

/**
 * Whether the switch has a reason to be shown before the server's flag
 * is known: work that turns it on, a value the user set, or the Embed
 * view.
 */
function embedSwitchWanted(summary: ChangeSummary): boolean {
  return (
    summary.embedWork || getEmbedSwitch() !== null || getView() === 'embed'
  );
}

/**
 * The switch as the popover opens. A value the user set stands. Left
 * alone, it shows the server's flag, and on a post that isn't embedded
 * it starts on when this send does embed work (D5); it never starts
 * off on an embedded post. It is shown on an embedded post, with
 * embed work, with a value the user set, or in the Embed view — a
 * plain Edit send on a plain post looks as it did in v5.3.2.
 */
function embedSwitchState(
  summary: ChangeSummary,
  serverEmbedded: boolean,
): {base: boolean; on: boolean; shown: boolean} {
  const set = getEmbedSwitch();
  return {
    base: serverEmbedded,
    on: set ?? (serverEmbedded || summary.embedWork),
    shown: serverEmbedded || embedSwitchWanted(summary),
  };
}

function hasNoteChanges(summary: ChangeSummary): boolean {
  return (
    summary.created +
      summary.textEdited +
      summary.boxAdded +
      summary.movedOnly +
      summary.deleted >
    0
  );
}

/** Notes the post keeps after this send that it doesn't create. */
function keptServerNotes(): number {
  let n = 0;
  for (const note of notes.values()) {
    if (note.isServerNote && !note.isDeleted) {
      n++;
    }
  }
  return n;
}

function renderEmbedSwitch(): void {
  if (!embedSection || !embedRow || !embedNotice) {
    return;
  }
  embedSection.style.display = embed?.shown ? '' : 'none';
  if (!embed) {
    return;
  }
  embedRow.classList.toggle('is-on', embed.on);
  embedRow
    .querySelector('.dmna-tag-switch-btn')
    ?.setAttribute('aria-checked', String(embed.on));
  // Turning the flag on draws every note of the post on the image,
  // other people's included.
  const kept = keptServerNotes();
  const turningOn = embed.on && !embed.base;
  embedNotice.hidden = !turningOn || kept === 0;
  if (turningOn && kept > 0) {
    const total = kept + (lastSummary?.created ?? 0);
    embedNotice.textContent =
      total === 1
        ? 'The note on this post will be drawn on the image'
        : `All ${total} notes on this post will be drawn on the image`;
  }
}

function toggleEmbedSwitch(): void {
  if (!embed) {
    return;
  }
  embed.on = !embed.on;
  setEmbedSwitch(embed.on);
  renderEmbedSwitch();
  if (lastSummary) {
    renderSummary(lastSummary);
  }
}

// ---------------------------------------------------------------------------
// Constraint logic (private — pure helpers)
// ---------------------------------------------------------------------------

/**
 * Applies the four constraint rules when a single toggle changes.
 * Pure: returns a new state object, doesn't mutate the input.
 *
 * Exported for unit tests; module-internal otherwise.
 */
export function applyTagConstraints(
  state: Record<string, boolean>,
  changedTag: string,
  newValue: boolean,
): Record<string, boolean> {
  const next = {...state};
  next[changedTag] = newValue;
  if (newValue) {
    // Turning ON.
    if (changedTag === 'translated') {
      // Rule 1: translated is exclusive — all others OFF.
      next.translation_request = false;
      next.check_translation = false;
      next.partially_translated = false;
    } else {
      // Rule 2: any non-translated tag ON → translated OFF.
      next.translated = false;
      // Rule 3: c_t / p_t turning ON forces t_r ON.
      if (
        changedTag === 'check_translation' ||
        changedTag === 'partially_translated'
      ) {
        next.translation_request = true;
      }
    }
  } else {
    // Turning OFF.
    if (
      changedTag === 'translation_request' &&
      (next.check_translation || next.partially_translated)
    ) {
      // Rule 3 lock: t_r can't go OFF while c_t or p_t is ON.
      next.translation_request = true;
    }
    // Other tags: just turn off, no implications. Rule 4 — turning
    // c_t/p_t off doesn't force t_r off (it stays ON unless the user
    // explicitly turns it off later).
  }
  return next;
}

/**
 * Whether a toggle should be `disabled` (visually + non-interactive).
 * Currently only `translation_request` locks (rule 3); the other
 * three are always toggleable.
 *
 * Exported for unit tests; module-internal otherwise.
 */
export function isTagToggleDisabled(
  state: Record<string, boolean>,
  tag: string,
): boolean {
  if (tag === 'translation_request') {
    return state.check_translation || state.partially_translated;
  }
  return false;
}

/**
 * Re-applies `tagPopoverState` to each toggle's class + disabled
 * attribute. Called after every click and on initial open.
 */
function renderTagToggles(): void {
  if (!tagPopoverElement || !tagPopoverState) {
    return;
  }
  const state = tagPopoverState;
  TAG_OPTIONS.forEach(tag => {
    const row = tagPopoverElement!.querySelector(
      `.dmna-tag-row[data-tag="${tag}"]`,
    );
    if (!(row instanceof HTMLElement)) {
      return;
    }
    const switchBtn = row.querySelector('.dmna-tag-switch-btn');
    const disabled = isTagToggleDisabled(state, tag);
    row.classList.toggle('is-on', !!state[tag]);
    row.classList.toggle('is-disabled', disabled);
    if (switchBtn instanceof HTMLButtonElement) {
      switchBtn.disabled = disabled;
    }
  });
}

// ---------------------------------------------------------------------------
// DOM build / open / close (private)
// ---------------------------------------------------------------------------

/**
 * Builds the tag popover DOM (idempotent). Toggle click handlers
 * run `applyTagConstraints` and re-render. Submit/Cancel call
 * `submitTagPopover`.
 */
function createTagPopover(): void {
  if (tagPopoverElement) {
    return;
  }
  const root = document.createElement('div');
  root.id = 'dmna-tag-popover';
  // Stop click bubbling so a tap inside the popover doesn't reach
  // the document-level outside-click handlers (defensive — none of
  // ours fire in this state, but the active-note popover's pattern
  // is the same).
  root.addEventListener('click', e => {
    e.stopPropagation();
  });

  const arrow = document.createElement('div');
  arrow.id = 'dmna-tag-popover-arrow';
  root.appendChild(arrow);

  const summary = document.createElement('div');
  summary.className = 'dmna-tag-popover-summary';
  root.appendChild(summary);
  tagPopoverSummaryElement = summary;

  const embedBox = document.createElement('div');
  embedBox.className = 'dmna-tag-popover-embed';
  const row = document.createElement('div');
  row.className = 'dmna-tag-row dmna-embed-switch-row';
  const rowLabel = document.createElement('span');
  rowLabel.className = 'dmna-tag-label';
  rowLabel.textContent = 'Embed notes';
  row.appendChild(rowLabel);
  const embedBtn = document.createElement('button');
  embedBtn.type = 'button';
  embedBtn.className = 'dmna-tag-switch-btn';
  embedBtn.setAttribute('role', 'switch');
  embedBtn.setAttribute('aria-label', 'Embed notes');
  const track = document.createElement('span');
  track.className = 'dmna-tag-switch';
  const knob = document.createElement('span');
  knob.className = 'dmna-tag-switch-thumb';
  track.appendChild(knob);
  embedBtn.appendChild(track);
  embedBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    toggleEmbedSwitch();
  });
  row.appendChild(embedBtn);
  embedBox.appendChild(row);
  const notice = document.createElement('div');
  notice.className = 'dmna-tag-popover-embed-notice';
  notice.hidden = true;
  embedBox.appendChild(notice);
  root.appendChild(embedBox);
  embedSection = embedBox;
  embedRow = row;
  embedNotice = notice;

  const header = document.createElement('div');
  header.className = 'dmna-tag-popover-header';
  header.textContent = 'Translation tags';
  root.appendChild(header);

  const list = document.createElement('div');
  list.id = 'dmna-tag-popover-toggles';
  TAG_OPTIONS.forEach(tag => {
    const row = document.createElement('div');
    row.className = 'dmna-tag-row';
    row.dataset.tag = tag;

    const label = document.createElement('span');
    label.className = 'dmna-tag-label';
    label.textContent = TAG_LABELS[tag];
    row.appendChild(label);

    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'dmna-tag-switch-btn';
    switchBtn.dataset.tag = tag;

    const sw = document.createElement('span');
    sw.className = 'dmna-tag-switch';
    const thumb = document.createElement('span');
    thumb.className = 'dmna-tag-switch-thumb';
    sw.appendChild(thumb);
    switchBtn.appendChild(sw);
    row.appendChild(switchBtn);

    switchBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (switchBtn.disabled || !tagPopoverState) {
        return;
      }
      const currentlyOn = !!tagPopoverState[tag];
      tagPopoverState = applyTagConstraints(tagPopoverState, tag, !currentlyOn);
      renderTagToggles();
    });
    list.appendChild(row);
  });
  root.appendChild(list);
  tagPopoverTagsSection = [header, list];

  const buttons = document.createElement('div');
  buttons.id = 'dmna-tag-popover-buttons';
  // Danbooru convention: primary action (Submit) before Cancel
  // (`reference_danbooru_dialog_button_order`).
  const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.className = 'dmna-tag-popover-btn';
  submitBtn.dataset.action = 'submit';
  submitBtn.textContent = 'Submit';
  submitBtn.addEventListener('click', () => submitTagPopover(false));
  submitButton = submitBtn;

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'dmna-tag-popover-btn';
  cancelBtn.dataset.action = 'cancel';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => submitTagPopover(true));

  buttons.appendChild(submitBtn);
  buttons.appendChild(cancelBtn);
  root.appendChild(buttons);

  document.body.appendChild(root);
  tagPopoverElement = root;
}

/**
 * Reveals the tag popover with the given initial-on tags. Pre-
 * positions with `visibility: hidden` so the user never sees a
 * one-frame flash at the popover's stale transform (same trick the
 * active-note popover uses on first show).
 */
function openTagPopover(
  initialTags: Set<string>,
  summary: ChangeSummary,
  withTags: boolean,
): void {
  createTagPopover();
  if (!tagPopoverElement) {
    return;
  }
  lastSummary = summary;
  renderSummary(summary);
  renderEmbedSwitch();
  for (const el of tagPopoverTagsSection) {
    el.style.display = withTags ? '' : 'none';
  }
  tagPopoverInitialTags = initialTags;
  const initState: Record<string, boolean> = {};
  TAG_OPTIONS.forEach(t => {
    initState[t] = initialTags.has(t);
  });
  // Self-heal a rule-3 violation in the loaded state: if c_t or p_t
  // is ON but t_r is OFF (e.g., another editor stripped t_r), pull
  // t_r back ON. The user sees it locked-on; submitting then adds
  // t_r to the server tag_string.
  if (initState.check_translation || initState.partially_translated) {
    initState.translation_request = true;
  }
  tagPopoverState = initState;
  renderTagToggles();
  document.body.classList.add('dmna-tag-popover-open');
  // Pre-position trick: render hidden, measure, position, then
  // reveal.
  tagPopoverElement.style.visibility = 'hidden';
  tagPopoverElement.classList.add('show');
  updateTagPopoverPosition();
  tagPopoverElement.style.visibility = '';
  document.addEventListener('keydown', tagPopoverKeyHandler, true);
}

/** `Box added: 12 notes`; the label takes the color of `kind`. */
function summaryNotesLine(
  text: string,
  kind: 'box' | 'edited',
  n: number,
): HTMLElement {
  const line = document.createElement('div');
  line.className = 'dmna-tag-popover-summary-flag';
  const label = document.createElement('span');
  label.className = `dmna-tag-popover-summary-${kind}`;
  label.textContent = text;
  const count = document.createElement('span');
  count.className = 'dmna-tag-popover-summary-count';
  count.textContent = `${n} ${n === 1 ? 'note' : 'notes'}`;
  line.append(label, ': ', count);
  return line;
}

/**
 * Fills the summary line: `New 3 · Edited 2 · Moved 1 · Deleted 4`,
 * zero buckets left out. Each label has its own color; the counts
 * stay in the popover's text color. Under it, each on a line of its
 * own: `Box added: 12 notes` (notes that only got a box settings
 * element), `Tags closed: 2 notes` and the Embed notes flag when it changes.
 */
function renderSummary(summary: ChangeSummary): void {
  const el = tagPopoverSummaryElement;
  if (!el) {
    return;
  }
  const parts: Array<[string, number]> = [
    ['New', summary.created],
    ['Edited', summary.textEdited],
    ['Moved', summary.movedOnly],
    ['Deleted', summary.deleted],
  ];
  el.textContent = '';
  parts
    .filter(([, n]) => n > 0)
    .forEach(([label, n], i) => {
      if (i > 0) {
        el.append(' · ');
      }
      const count = document.createElement('span');
      count.className = 'dmna-tag-popover-summary-count';
      count.textContent = String(n);
      const span = document.createElement('span');
      span.className = `dmna-tag-popover-summary-${label.toLowerCase()}`;
      span.append(`${label} `, count);
      el.append(span);
    });
  if (summary.boxAdded > 0) {
    // A line of its own: these are notes whose text was not edited,
    // and `Apply to others` makes many at once.
    el.append(summaryNotesLine('Box added', 'box', summary.boxAdded));
  }
  if (summary.tagsClosed > 0) {
    // Text the user did not type: said before it goes out.
    el.append(summaryNotesLine('Tags closed', 'edited', summary.tagsClosed));
  }
  if (!hasNoteChanges(summary)) {
    const none = document.createElement('span');
    none.className = 'dmna-tag-popover-summary-none';
    none.textContent = 'No note changes';
    el.append(none);
  }
  refreshSubmit();
  if (embed && embed.on !== embed.base) {
    const line = document.createElement('div');
    line.className = 'dmna-tag-popover-summary-flag';
    const label = document.createElement('span');
    label.className = 'dmna-tag-popover-summary-embed';
    label.textContent = 'Embed notes';
    const change = document.createElement('span');
    change.className = 'dmna-tag-popover-summary-count';
    change.textContent = embed.on ? 'Off → On' : 'On → Off';
    line.append(label, ': ', change);
    el.append(line);
  }
}

/**
 * Whether Submit would send nothing: no note changes and the Embed
 * notes switch where the server has it. Such a popover opens only for
 * the switch (the Embed view, or a value set earlier), and without
 * note changes there are no translation tags to change.
 */
function nothingToSubmit(): boolean {
  return (
    lastSummary !== null &&
    !hasNoteChanges(lastSummary) &&
    !(embed && embed.on !== embed.base)
  );
}

/**
 * Dims Submit while it would send nothing (v6.6). `aria-disabled`, not
 * `disabled`, so a press still says why.
 */
function refreshSubmit(): void {
  if (!submitButton) {
    return;
  }
  const off = nothingToSubmit();
  submitButton.classList.toggle('is-disabled', off);
  if (off) {
    submitButton.setAttribute('aria-disabled', 'true');
  } else {
    submitButton.removeAttribute('aria-disabled');
  }
}

/**
 * Hides the tag popover without destroying it. Keeps the singleton
 * for the next Confirm.
 */
function closeTagPopover(): void {
  document.body.classList.remove('dmna-tag-popover-open');
  if (tagPopoverElement) {
    tagPopoverElement.classList.remove('show');
  }
  document.removeEventListener('keydown', tagPopoverKeyHandler, true);
  tagPopoverInitialTags = null;
  tagPopoverState = null;
  embed = null;
  lastSummary = null;
}

/**
 * Resolves the in-flight `showTagPopover()` promise:
 *   - canceled=true  → null (caller aborts the Confirm flow)
 *   - canceled=false → {tagsToAdd, tagsToRemove, baseTagString} delta.
 */
function submitTagPopover(canceled: boolean): void {
  const resolver = pendingTagPopoverResolver;
  if (!resolver) {
    return;
  }
  if (canceled) {
    pendingTagPopoverResolver = null;
    closeTagPopover();
    resolver(null);
    return;
  }
  if (nothingToSubmit()) {
    showToast(MSG_NOTHING_TO_SUBMIT, 'info');
    return;
  }
  const flag = embed && embed.on !== embed.base ? embed.on : undefined;
  const initial = tagPopoverInitialTags || new Set<string>();
  const state = tagPopoverState || {};
  const tagsToAdd: string[] = [];
  const tagsToRemove: string[] = [];
  TAG_OPTIONS.forEach(tag => {
    const wasOn = initial.has(tag);
    const isOn = !!state[tag];
    if (isOn && !wasOn) {
      tagsToAdd.push(tag);
    } else if (!isOn && wasOn) {
      tagsToRemove.push(tag);
    }
  });
  pendingTagPopoverResolver = null;
  closeTagPopover();
  resolver({
    tagsToAdd,
    tagsToRemove,
    baseTagString: tagPopoverBaseTagString,
    ...(flag !== undefined && {hasEmbeddedNotes: flag}),
  });
}

/**
 * PC keyboard shortcuts inside the tag popover. Capture-phase so it
 * preempts any other Esc handler (e.g., the active-note popover's
 * dismiss path, though those don't co-exist with this modal).
 */
function tagPopoverKeyHandler(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    submitTagPopover(true);
  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    submitTagPopover(false);
  }
}
