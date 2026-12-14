/**
 * Sanitized note HTML for the Embed preview (Layer 2 — state, v6.0).
 *
 * The preview draws text only as Danbooru's sanitizer returned it,
 * never the body itself: other users wrote most of it (TASK 3.4). The
 * sanitized HTML depends on the body alone, so it is kept by body:
 *
 *   1. the page's `#notes article`s — each holds a note's stored body
 *      (`data-body`) and its sanitized HTML (the content), the same
 *      pair Danbooru draws from. A body matches once both sides have
 *      LF line breaks (the HTML parser turned the stored CRLF into LF
 *      in `data-body`; TASK 1.6);
 *   2. `/notes/preview.json` answers, for every other body (edited,
 *      new, restored from a draft, or newer than the page). Their
 *      `sanitized_body` has no CR (Task 6.3) and is used as it is.
 *
 * Preview requests go out one at a time, at most one per
 * `PREVIEW_MIN_INTERVAL_MS`, a note's newer body replacing its queued
 * one; a body already known is never asked again. A 429 stops them
 * for `PREVIEW_RATE_LIMIT_PAUSE_MS`; queued ones then go on. A request
 * that failed without a refusal (network, timeout, 5xx) is reported
 * and asked once more after `PREVIEW_RETRY_MS` — once for each time
 * the note's text was asked about, never in a loop.
 */

import {
  NOTE_BODY_MAX_LENGTH,
  PREVIEW_CACHE_MAX,
  PREVIEW_MIN_INTERVAL_MS,
  PREVIEW_RATE_LIMIT_PAUSE_MS,
  PREVIEW_RETRY_MS,
} from '../config';
import {NoteId, NoteState} from '../types';
import {ApiError} from '../api/csrf';
import {apiPreviewNote} from '../api/notes';
import {normalizeLineBreaks, serverNoteBodyLength} from '../utils/note-body';

export type SanitizedOutcome =
  | {kind: 'html'; body: string; html: string}
  | {kind: 'failed'; body: string; error: unknown};

export interface SanitizedHtmlHooks {
  /**
   * A queued request for note `id` ended. `body` is the body it asked
   * about, which may no longer be the note's: callers drop answers for
   * a body they no longer show.
   */
  onResult(id: NoteId, outcome: SanitizedOutcome): void;
  /** A 429 stopped the requests until `until` (`Date.now()` ms). */
  onPaused(until: number): void;
}

const articleHtml = new Map<string, string>();
const previewHtml = new Map<string, string>();
const queue = new Map<NoteId, NoteState>();

let hooks: SanitizedHtmlHooks | null = null;
let inFlight = false;
let generation = 0;
let lastStart = -Infinity;
let pausedUntil = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Notes whose failed request waits to be asked once more. */
const retryTimers = new Map<NoteId, ReturnType<typeof setTimeout>>();
/** Notes whose queued request is that second ask: not retried again. */
const retrying = new Set<NoteId>();

export function setSanitizedHtmlHooks(next: SanitizedHtmlHooks | null): void {
  hooks = next;
}

/**
 * Reads the page's `#notes article`s into the body → HTML table. The
 * content is read as Danbooru's `Note.load_all` reads it (`.html()`).
 */
export function readArticles(): void {
  articleHtml.clear();
  for (const article of document.querySelectorAll<HTMLElement>(
    '#notes article[data-id]',
  )) {
    const body = article.getAttribute('data-body');
    if (body === null) {
      continue;
    }
    const key = normalizeLineBreaks(body);
    if (!articleHtml.has(key)) {
      articleHtml.set(key, article.innerHTML);
    }
  }
}

/** The sanitized HTML of `body` if it is known, without a request. */
export function knownSanitizedHtml(body: string): string | null {
  const key = normalizeLineBreaks(body);
  return articleHtml.get(key) ?? previewHtml.get(key) ?? null;
}

/**
 * Asks for the sanitized HTML of note `id` as `state` has it. A known
 * body answers at once, through `onResult` like a request. The
 * geometry goes along because notes#preview validates the whole note.
 */
export function requestSanitizedHtml(id: NoteId, state: NoteState): void {
  dropRetry(id);
  const html = knownSanitizedHtml(state.text);
  if (html !== null) {
    queue.delete(id);
    hooks?.onResult(id, {kind: 'html', body: state.text, html});
    return;
  }
  if (serverNoteBodyLength(state.text) > NOTE_BODY_MAX_LENGTH) {
    queue.delete(id);
    hooks?.onResult(id, {
      kind: 'failed',
      body: state.text,
      error: new Error('Note body over the length limit'),
    });
    return;
  }
  queue.delete(id);
  queue.set(id, {...state});
  pump();
}

/**
 * Drops every queued request. One already sent still fills the table,
 * but its result is not reported.
 */
export function cancelSanitizedRequests(): void {
  queue.clear();
  generation++;
  for (const pendingTimer of retryTimers.values()) {
    clearTimeout(pendingTimer);
  }
  retryTimers.clear();
  retrying.clear();
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

export function isPreviewPaused(): boolean {
  return Date.now() < pausedUntil;
}

function pump(): void {
  if (inFlight || timer !== null || queue.size === 0) {
    return;
  }
  const now = Date.now();
  const wait = Math.max(
    pausedUntil - now,
    lastStart + PREVIEW_MIN_INTERVAL_MS - now,
  );
  if (wait > 0) {
    timer = setTimeout(() => {
      timer = null;
      pump();
    }, wait);
    return;
  }
  const [id, state] = queue.entries().next().value as [NoteId, NoteState];
  queue.delete(id);
  const isRetry = retrying.delete(id);
  const html = knownSanitizedHtml(state.text);
  if (html !== null) {
    hooks?.onResult(id, {kind: 'html', body: state.text, html});
    pump();
    return;
  }
  void send(id, state, isRetry);
}

/** The note is asked about afresh: its earlier failure is not followed up. */
function dropRetry(id: NoteId): void {
  clearTimeout(retryTimers.get(id));
  retryTimers.delete(id);
  retrying.delete(id);
}

/** Whether the request may work if sent again: the server didn't refuse it. */
function worthRetrying(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.kind !== 'http' || (error.status ?? 0) >= 500)
  );
}

function retryLater(id: NoteId, state: NoteState): void {
  dropRetry(id);
  retryTimers.set(
    id,
    setTimeout(() => {
      retryTimers.delete(id);
      retrying.add(id);
      queue.set(id, state);
      pump();
    }, PREVIEW_RETRY_MS),
  );
}

async function send(
  id: NoteId,
  state: NoteState,
  isRetry: boolean,
): Promise<void> {
  const myGeneration = generation;
  inFlight = true;
  lastStart = Date.now();
  let outcome: SanitizedOutcome;
  try {
    const res = await apiPreviewNote(state);
    remember(state.text, res.sanitized_body);
    outcome = {kind: 'html', body: state.text, html: res.sanitized_body};
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      pausedUntil = Date.now() + PREVIEW_RATE_LIMIT_PAUSE_MS;
      if (myGeneration === generation && !queue.has(id)) {
        queue.set(id, state);
        if (isRetry) {
          retrying.add(id);
        }
      }
      inFlight = false;
      if (myGeneration === generation) {
        hooks?.onPaused(pausedUntil);
      }
      pump();
      return;
    }
    outcome = {kind: 'failed', body: state.text, error};
    if (!isRetry && myGeneration === generation && worthRetrying(error)) {
      retryLater(id, state);
    }
  }
  inFlight = false;
  if (myGeneration === generation) {
    hooks?.onResult(id, outcome);
  }
  pump();
}

function remember(body: string, html: string): void {
  const key = normalizeLineBreaks(body);
  previewHtml.delete(key);
  previewHtml.set(key, html);
  if (previewHtml.size > PREVIEW_CACHE_MAX) {
    const oldest = previewHtml.keys().next().value as string;
    previewHtml.delete(oldest);
  }
}
