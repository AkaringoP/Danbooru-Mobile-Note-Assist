/**
 * The post's embedded-notes state (Layer 2 — state, v6.0).
 *
 *   - `serverEmbedded` — the post's `has_embedded_notes` flag as the
 *     server last reported it (`null` until a request has read it).
 *     Set by `api/posts` from `bit_flags` and after a successful PUT.
 *   - `embedSwitch` — what the user set the Confirm popover's Embed
 *     notes switch to; `null` while they haven't touched it, in which
 *     case the switch follows the batch (TASK 3.5). Kept by drafts.
 *   - `view` — which view active mode shows: `'note'` (Edit) or
 *     `'embed'`. A view, not a mode: notes, undo and drafts don't
 *     depend on it.
 */

export type NoteView = 'note' | 'embed';

let serverEmbedded: boolean | null = null;
let embedSwitch: boolean | null = null;
let view: NoteView = 'note';

export function getServerEmbedded(): boolean | null {
  return serverEmbedded;
}

export function setServerEmbedded(value: boolean): void {
  serverEmbedded = value;
}

export function getEmbedSwitch(): boolean | null {
  return embedSwitch;
}

export function setEmbedSwitch(value: boolean | null): void {
  embedSwitch = value;
}

export function getView(): NoteView {
  return view;
}

export function setView(next: NoteView): void {
  view = next;
}

/** Back to the state of a fresh page. */
export function resetPostEmbedForTest(): void {
  serverEmbedded = null;
  embedSwitch = null;
  view = 'note';
}
