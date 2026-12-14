/**
 * Where a selection ends up after its text was rewritten (Layer 1 —
 * utils, v6.0).
 *
 * The Embed popover's rows rewrite the textarea's whole text: a box
 * settings element grows by a declaration, the text gets wrapped in a
 * `div`. Kept as raw offsets, a selection then sat on other characters
 * — `world` selected, `No wrap` pressed, and the selection covered
 * part of the new tag, so the next Size press took it for no selection
 * and resized the whole note.
 *
 * The rewrite is read as one replaced stretch between the texts'
 * common start and end. An offset outside the stretch moves with its
 * side. Inside it, the offset is kept when the old stretch survives
 * whole in the new one (text that got wrapped) or the other way round
 * (unwrapped); otherwise it goes to the nearer end of the new stretch.
 * Linear in the texts' length apart from one `indexOf`.
 */

export function mapSelectionThroughEdit(
  before: string,
  after: string,
  start: number,
  end: number,
): [number, number] {
  if (before === after) {
    return [start, end];
  }
  const limit = Math.min(before.length, after.length);
  let head = 0;
  while (head < limit && before[head] === after[head]) {
    head++;
  }
  let tail = 0;
  while (
    tail < limit - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  const oldMid = before.slice(head, before.length - tail);
  const newMid = after.slice(head, after.length - tail);
  // Where the old stretch's characters sit in the new one, when one
  // holds the other whole.
  let shift: number | null = null;
  if (oldMid && newMid.includes(oldMid)) {
    shift = newMid.indexOf(oldMid);
  } else if (newMid && oldMid.includes(newMid)) {
    shift = -oldMid.indexOf(newMid);
  }
  const midEnd = before.length - tail;
  const grown = after.length - before.length;
  const map = (offset: number, preferTail: boolean): number => {
    if (offset < head) {
      return offset;
    }
    if (offset > midEnd) {
      return offset + grown;
    }
    if (shift !== null) {
      const at = offset - head + shift;
      return head + Math.max(0, Math.min(newMid.length, at));
    }
    if (offset === head && offset === midEnd) {
      // Text was put in right here: a selection that starts here
      // starts after it, one that ends here ends before it.
      return preferTail ? offset + grown : offset;
    }
    if (offset === head) {
      return head;
    }
    if (offset === midEnd) {
      return offset + grown;
    }
    return (offset - head) * 2 < oldMid.length ? head : head + newMid.length;
  };
  const a = map(start, start !== end);
  const b = map(end, false);
  return [Math.min(a, b), Math.max(a, b)];
}
