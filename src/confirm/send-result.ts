/**
 * What a Confirm send returns (Layer 3 — confirm; Task 7.46, split out
 * of `confirm/batch`): the result's types, what the post PUT carries,
 * and the failure list and counts the error modal shows. Pure.
 */

import {ServerNoteResponse} from '../api/notes';
import {TagDelta} from '../types';
import {PendingDelete, PendingPost, PendingPut} from './classify';

export type SuccessfulPost = PendingPost & {
  serverResponse: ServerNoteResponse | null;
};
/**
 * `unverified`: the POST failed without a refusal (network, timeout,
 * 5xx), so the server may have stored the note anyway. The sent state
 * is added to `Note.uncertainPosts`, and every later send looks for it
 * before POSTing the note again.
 */
export type FailedPost = PendingPost & {
  error: string;
  unverified?: boolean;
  skipped?: boolean;
};
/** `skipped`: never sent because an earlier request hit the rate limit. */
export type FailedPut = PendingPut & {error: string; skipped?: boolean};
export type FailedDelete = PendingDelete & {error: string; skipped?: boolean};

/**
 * Outcome of `sendBatch`. Each item in `classified` ends up in either
 * the matching `successful.*` or `failed.*` array — never both, never
 * neither (apart from skipped-by-classification, which never enter
 * sendBatch).
 *
 * `failed.tagPatch` is the error message string when tag PATCH failed,
 * or `null` when it succeeded / wasn't attempted.
 */
export interface SendBatchResult {
  successful: {
    posts: SuccessfulPost[];
    puts: PendingPut[];
    deletes: PendingDelete[];
  };
  failed: {
    posts: FailedPost[];
    puts: FailedPut[];
    deletes: FailedDelete[];
    tagPatch: string | null;
  };
  /** A request got 429; everything after it was skipped (v5.1 Task 4.3). */
  rateLimited?: boolean;
  /** What the post PUT carried, when one was attempted (v6.0). */
  postUpdate?: PostUpdateKind;
}

export type PostUpdateKind = 'tags' | 'flag' | 'both';

/**
 * What a Confirm popover answer changes on the post itself: the tag
 * delta, the Embed notes flag, both, or nothing (`null`).
 */
export function postUpdateKind(delta: TagDelta | null): PostUpdateKind | null {
  if (!delta) {
    return null;
  }
  const tags = delta.tagsToAdd.length > 0 || delta.tagsToRemove.length > 0;
  const flag = delta.hasEmbeddedNotes !== undefined;
  return tags && flag ? 'both' : tags ? 'tags' : flag ? 'flag' : null;
}

export const POST_UPDATE_LABELS: Record<PostUpdateKind, string> = {
  tags: 'Tag PATCH',
  flag: 'Embed notes flag',
  both: 'Tags and Embed notes flag',
};

/**
 * Builds the human-readable failure list for the error modal.
 * Each line: `<METHOD> <id-or-target>: <error>`. Ordered to match
 * sendBatch's send order (deletes → puts → posts → tagPatch).
 */
export function buildFailureLines(result: SendBatchResult): string[] {
  const lines: string[] = [];
  for (const f of result.failed.deletes) {
    lines.push(`DELETE note ${f.serverId}: ${f.error}`);
  }
  for (const f of result.failed.puts) {
    lines.push(`PUT note ${f.serverId}: ${f.error}`);
  }
  for (const f of result.failed.posts) {
    const suffix = f.unverified ? ' (server state unverified)' : '';
    lines.push(`POST new note: ${f.error}${suffix}`);
  }
  if (result.failed.tagPatch) {
    const label = POST_UPDATE_LABELS[result.postUpdate ?? 'tags'];
    lines.push(`${label}: ${result.failed.tagPatch}`);
  }
  return lines;
}

/**
 * Counts successes + failures across all groups for the modal's
 * summary line.
 */
export function countSendResult(result: SendBatchResult): {
  successCount: number;
  failureCount: number;
} {
  const s = result.successful;
  const f = result.failed;
  const successCount = s.posts.length + s.puts.length + s.deletes.length;
  const failureCount =
    f.posts.length + f.puts.length + f.deletes.length + (f.tagPatch ? 1 : 0);
  return {successCount, failureCount};
}

export function emptyResult(): SendBatchResult {
  return {
    successful: {posts: [], puts: [], deletes: []},
    failed: {posts: [], puts: [], deletes: [], tagPatch: null},
  };
}
