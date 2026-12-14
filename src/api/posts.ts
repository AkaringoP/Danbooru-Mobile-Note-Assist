/**
 * Danbooru `/posts/{id}.json` API surface (Layer 2 — api).
 *
 * Three functions, all gated by `getPostId()` which returns null on
 * non-post pages:
 *   - `fetchPostMeta` — image dimensions and the embedded-notes flag;
 *     populates `state/image-state.ts` and `state/post-embed.ts`, and
 *     dedupes concurrent calls via the in-flight promise stored in
 *     image-state.
 *   - `fetchPostEditBase` — the post's current tag_string and flag;
 *     not cached (the Confirm popover must start from live values).
 *   - `apiUpdatePost` — one PUT carrying the tag delta (with
 *     `old_tag_string`, so Danbooru merges it), the flag, or both.
 */

import {TagDelta} from '../types';
import {apiCall, getJson} from './csrf';
import {
  getOriginalHeight,
  getOriginalWidth,
  getPostMetaPromise,
  setPostMeta,
  setPostMetaPromise,
} from '../state/image-state';
import {setServerEmbedded} from '../state/post-embed';
import {getPostId} from '../utils/coords';

/**
 * `has_embedded_notes` from the post's `bit_flags` (bit 0), or `null`
 * when the value isn't a flag word.
 */
function embeddedFromBitFlags(bitFlags: unknown): boolean | null {
  const n = typeof bitFlags === 'string' ? Number(bitFlags) : bitFlags;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) {
    return null;
  }
  return (n & 1) === 1;
}

function noteEmbedded(bitFlags: unknown): boolean | null {
  const embedded = embeddedFromBitFlags(bitFlags);
  if (embedded !== null) {
    setServerEmbedded(embedded);
  }
  return embedded;
}

/**
 * Fetches the post's image dimensions (`/posts/{id}.json?only=...`)
 * and writes them into `state/image-state.ts`, and the embedded-notes
 * flag into `state/post-embed.ts`. Idempotent on cached
 * dimensions; concurrent calls dedupe via the in-flight promise stored
 * in image-state.
 *
 * On failure the in-flight promise is cleared (so the next entry can
 * retry) but any prior cached dimensions stay intact — once known,
 * dimensions stay known for the page lifetime. Matches v3.1.1.
 */
export function fetchPostMeta(): Promise<{width: number; height: number}> {
  const cachedW = getOriginalWidth();
  const cachedH = getOriginalHeight();
  if (cachedW && cachedH) {
    return Promise.resolve({width: cachedW, height: cachedH});
  }
  const inFlight = getPostMetaPromise();
  if (inFlight) {
    return inFlight;
  }
  const id = getPostId();
  if (!id) {
    return Promise.reject(new Error('No post id in URL'));
  }
  const p = getJson<{
    image_width?: unknown;
    image_height?: unknown;
    bit_flags?: unknown;
  }>(`/posts/${id}.json?only=image_width,image_height,bit_flags`)
    .then(data => {
      const w = Number(data.image_width) || 0;
      const h = Number(data.image_height) || 0;
      if (!w || !h) {
        throw new Error('Image dimensions missing in response');
      }
      noteEmbedded(data.bit_flags);
      setPostMeta(w, h);
      return {width: w, height: h};
    })
    .catch(err => {
      setPostMetaPromise(null);
      throw err;
    });
  setPostMetaPromise(p);
  return p;
}

export interface PostEditBase {
  tagString: string;
  /** `null` when the response carried no usable `bit_flags`. */
  hasEmbeddedNotes: boolean | null;
}

/**
 * Fetches the post's current `tag_string` and embedded-notes flag.
 * Used by the Confirm popover (Phase 4 D9) to seed its toggles — a
 * TAG_OPTIONS entry already on the post starts out checked, so the
 * user computes a delta against the live state at open time. The flag
 * also lands in `state/post-embed.ts`.
 *
 * Not cached: notes the user took a few minutes ago shouldn't pin
 * a stale tag set, and the request is small.
 */
export function fetchPostEditBase(): Promise<PostEditBase> {
  const id = getPostId();
  if (!id) {
    return Promise.reject(new Error('No post id in URL'));
  }
  return getJson<{tag_string?: unknown; bit_flags?: unknown}>(
    `/posts/${id}.json?only=tag_string,bit_flags`,
  ).then(data => ({
    tagString: String(data.tag_string || ''),
    hasEmbeddedNotes: noteEmbedded(data.bit_flags),
  }));
}

export interface PostUpdate {
  tags?: TagDelta;
  hasEmbeddedNotes?: boolean;
}

/**
 * Sends the Confirm popover's post changes in one PUT, like Danbooru's
 * own edit form: the tag delta, the embedded-notes flag, or both.
 *
 * Tags go with `old_tag_string`, the tag string the user saw; Danbooru
 * (PostEdit) adds and removes only what changed relative to it, so
 * tags another editor changed in the meantime are kept. Replaces the
 * earlier re-fetch + overwrite, which cost an extra GET and still raced
 * with concurrent edits (v5.1). Without tags the PUT carries no tag
 * fields, so the tags aren't touched. The flag is not recorded in the
 * post's versions, which is why it only ever goes out from the Confirm
 * summary. A PUT is safe to repeat.
 */
export async function apiUpdatePost({
  tags,
  hasEmbeddedNotes,
}: PostUpdate): Promise<unknown> {
  const post: Record<string, string | boolean> = {};
  if (tags) {
    const next = new Set(tags.baseTagString.split(/\s+/).filter(Boolean));
    tags.tagsToAdd.forEach(t => next.add(t));
    tags.tagsToRemove.forEach(t => next.delete(t));
    post.old_tag_string = tags.baseTagString;
    post.tag_string = [...next].join(' ');
  }
  if (hasEmbeddedNotes !== undefined) {
    post.has_embedded_notes = hasEmbeddedNotes;
  }
  if (Object.keys(post).length === 0) {
    throw new Error('Nothing to update');
  }
  const response = await apiCall<{bit_flags?: unknown}>(
    'PUT',
    `/posts/${getPostId()}.json`,
    {post},
  );
  if (hasEmbeddedNotes !== undefined) {
    // Danbooru answers with the post; trust what it says it stored.
    if (noteEmbedded(response?.bit_flags) === null) {
      setServerEmbedded(hasEmbeddedNotes);
    }
  }
  return response;
}
