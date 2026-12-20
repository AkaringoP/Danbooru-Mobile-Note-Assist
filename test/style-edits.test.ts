/**
 * Unit tests for `ui/style-edits` (Task 7.38): the style panel's writes
 * to the note's text, on their own — the textarea, the active note and
 * the shadow warning are mocks, and no panel is built. The panel's own
 * tests (`test/style-popover.test.ts`) press its buttons; these cover
 * what a press can't reach: calls with no textarea, no note or a
 * selection nothing can be styled in, and the `onStyleEdit` listeners.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

const m = vi.hoisted(() => ({
  ta: null as HTMLTextAreaElement | null,
  activeId: 'temp-se-1' as string | null,
  pushTextAction: vi.fn(),
  warnIfShadowHidden: vi.fn(),
}));

vi.mock('../src/ui/popover', () => ({
  getPopoverInputElement: () => m.ta,
}));
vi.mock('../src/state/notes-store', () => ({
  getActiveNoteId: () => m.activeId,
  pushTextAction: m.pushTextAction,
}));
vi.mock('../src/ui/embed-text-shadow', () => ({
  warnIfShadowHidden: m.warnIfShadowHidden,
}));

type Edits = typeof import('../src/ui/style-edits');

/** A four-sided 1 px stroke in `color`, as the Strk picker writes it. */
const stroke = (color: string): string =>
  `1px 1px 0 ${color}, -1px -1px 0 ${color}, 1px -1px 0 ${color}, -1px 1px 0 ${color}`;

let edits: Edits;
let listener: ReturnType<typeof vi.fn<() => void>>;

function textarea(text: string, start: number, end: number) {
  const ta = document.createElement('textarea');
  document.body.appendChild(ta);
  ta.value = text;
  ta.setSelectionRange(start, end);
  m.ta = ta;
  return ta;
}

/** A textarea holding `text` with `part` (its first place) selected. */
function on(text: string, part: string) {
  const at = text.indexOf(part);
  return textarea(text, at, at + part.length);
}

beforeEach(async () => {
  vi.resetModules();
  m.ta = null;
  m.activeId = 'temp-se-1';
  m.pushTextAction.mockClear();
  m.warnIfShadowHidden.mockClear();
  edits = await import('../src/ui/style-edits');
  listener = vi.fn<() => void>();
  edits.onStyleEdit(listener);
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('with no textarea', () => {
  it('every write does nothing and tells no listener', () => {
    edits.applySpanStyle('color', 'red');
    edits.removeSpanStyle('color');
    edits.applyStrokePick({
      color: '#ff0000',
      textShadow: stroke('#ff0000'),
      shapeChanged: false,
    });
    edits.writeStrokePick(null, false);
    edits.applyWrap('b');
    edits.applyUnwrap('b');
    edits.applyRubyWrap(0, 1, 'x');
    edits.applyRubyUnwrap();
    edits.applyLinkWrap(0, 1, 'https://example.com');
    expect(listener).not.toHaveBeenCalled();
    expect(m.pushTextAction).not.toHaveBeenCalled();
  });

  it('reads no stroke and an empty snapshot', () => {
    expect(edits.selectionStroke()).toBeNull();
    const snap = edits.getActiveStyleSnapshot();
    expect(snap.spanProps.size).toBe(0);
    expect(snap.divProps.size).toBe(0);
  });
});

describe('with a selection nothing can be styled in', () => {
  // The `<b>` opens between two pieces of selected text and closes
  // after the selection: no style control may act on it.
  const text = 'x<b>y z</b>';

  it('has no panel selection', () => {
    const ta = textarea(text, 0, 5);
    expect(edits.panelSelection(ta)).toBeNull();
  });

  it('writes nothing', () => {
    const ta = textarea(text, 0, 5);
    edits.applySpanStyle('color', 'red');
    edits.removeSpanStyle('color');
    edits.applyStrokePick(null);
    edits.applyWrap('i');
    edits.applyUnwrap('b');
    edits.applyRubyUnwrap();
    expect(ta.value).toBe(text);
    expect(edits.selectionStroke()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it('the snapshot reads around the raw selection', () => {
    // Around `x<b>y` is no whole element: nothing to read.
    textarea('<span style="color: red">x<b>y z</b></span>', 25, 30);
    expect(edits.getActiveStyleSnapshot().spanProps.size).toBe(0);
  });

  it('a collapsed selection has an empty snapshot', () => {
    textarea('<span style="color: red">hello</span>', 27, 27);
    expect(edits.getActiveStyleSnapshot().spanProps.size).toBe(0);
  });
});

describe('writes', () => {
  it('tell every listener, once per write, changed or not', () => {
    const second = vi.fn<() => void>();
    edits.onStyleEdit(second);
    on('hello world', 'hello');
    edits.applyWrap('b');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    // No span carries the color: nothing changes, the listeners still run.
    edits.removeSpanStyle('color');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('make one undo step per change, none without an active note', () => {
    const ta = on('hello world', 'hello');
    edits.applyWrap('b');
    expect(m.pushTextAction).toHaveBeenCalledTimes(1);
    expect(m.pushTextAction).toHaveBeenCalledWith('temp-se-1', {
      text: 'hello world',
      selectionStart: 0,
      selectionEnd: 5,
    });
    m.activeId = null;
    edits.applyWrap('i');
    expect(ta.value).toBe('<b><i>hello</i></b> world');
    expect(m.pushTextAction).toHaveBeenCalledTimes(1);
  });

  it('a value goes into a span with no style attribute, its others kept', () => {
    const ta = on('<span class="x">hello</span> world', 'hello');
    edits.applySpanStyle('color', 'red');
    expect(ta.value).toBe(
      '<span class="x" style="color: red">hello</span> world',
    );
  });

  it('unwrapping a tag that is not there writes nothing', () => {
    const ta = on('<i>hello</i> world', 'hello');
    edits.applyUnwrap('b');
    edits.applyRubyUnwrap();
    expect(ta.value).toBe('<i>hello</i> world');
    expect(listener).not.toHaveBeenCalled();
  });

  it('a ruby comes off with every reading in it', () => {
    const ta = on(
      '<ruby>漢<rt>かん</rt>字<rt>じ</rt></ruby>',
      '漢<rt>かん</rt>字<rt>じ</rt>',
    );
    edits.applyRubyUnwrap();
    expect(ta.value).toBe('漢字');
    expect(ta.value.slice(ta.selectionStart, ta.selectionEnd)).toBe('漢字');
  });

  it('a ruby reading and a link are written where the selection was', () => {
    const ta = textarea('ab cd', 0, 0);
    edits.applyRubyWrap(0, 2, 'r<e>"x');
    expect(ta.value).toBe('<ruby>ab<rt>rex</rt></ruby> cd');
    edits.applyLinkWrap(ta.value.length - 2, ta.value.length, '/posts/1');
    expect(ta.value).toBe(
      '<ruby>ab<rt>rex</rt></ruby> <a href="/posts/1">cd</a>',
    );
  });
});

describe('stroke picks', () => {
  it('the same color, written live, leaves the focus where it is', () => {
    const ta = on(
      `<span style="text-shadow: ${stroke('#ff0000')}">hello</span> world`,
      'hello',
    );
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.focus();
    edits.writeStrokePick(
      {color: '#ff0000', textShadow: stroke('#ff0000'), shapeChanged: false},
      true,
    );
    expect(document.activeElement).toBe(field);
    expect(ta.value).toContain(stroke('#ff0000'));
    expect(listener).not.toHaveBeenCalled();
  });

  it('a pick with a value that is no shadow writes no stroke', () => {
    const ta = on('hello world', 'hello');
    edits.applyStrokePick({
      color: '#ff0000',
      textShadow: 'not a shadow',
      shapeChanged: true,
    });
    expect(ta.value).toBe('hello world');
  });

  it('a pick warns when a shadow would hide the stroke, Remove does not', () => {
    on('hello world', 'hello');
    edits.applyStrokePick({
      color: '#ff0000',
      textShadow: stroke('#ff0000'),
      shapeChanged: false,
    });
    expect(m.warnIfShadowHidden).toHaveBeenCalledTimes(1);
    edits.applyStrokePick(null);
    expect(m.warnIfShadowHidden).toHaveBeenCalledTimes(1);
    m.activeId = null;
    edits.applyStrokePick({
      color: '#00ff00',
      textShadow: stroke('#00ff00'),
      shapeChanged: false,
    });
    expect(m.warnIfShadowHidden).toHaveBeenCalledTimes(1);
  });

  it('Remove under an outer stroke and shadow keeps the shadow on a span', () => {
    const ta = on(
      `<div style="text-shadow: ${stroke('#ff0000')}, 2px 2px 3px #333333">hello world</div>`,
      'hello',
    );
    edits.applyStrokePick(null);
    expect(ta.value).toBe(
      '<div style="text-shadow: 1px 1px 0 #ff0000, -1px -1px 0 #ff0000, 1px -1px 0 #ff0000, -1px 1px 0 #ff0000, 2px 2px 3px #333333">' +
        '<span style="text-shadow: 2px 2px 3px #333333">hello</span> world</div>',
    );
  });

  it('the picker reads the stroke the selection has', () => {
    on(`<span style="text-shadow: ${stroke('#ff0000')}">hello</span>`, 'hello');
    expect(edits.selectionStroke()).not.toBeNull();
    on('<span style="text-shadow: 2px 2px 3px #333333">hello</span>', 'hello');
    expect(edits.selectionStroke()).toBeNull();
  });

  it('writes after the first in one opening merge into its step, until reset', () => {
    on('hello world', 'hello');
    edits.resetStrokeWrites();
    edits.writeStrokePick(
      {color: '#ff0000', textShadow: stroke('#ff0000'), shapeChanged: false},
      true,
    );
    edits.writeStrokePick(
      {color: '#00ff00', textShadow: stroke('#00ff00'), shapeChanged: false},
      true,
    );
    expect(m.pushTextAction).toHaveBeenCalledTimes(1);
    edits.resetStrokeWrites();
    edits.writeStrokePick(
      {color: '#0000ff', textShadow: stroke('#0000ff'), shapeChanged: false},
      false,
    );
    expect(m.pushTextAction).toHaveBeenCalledTimes(2);
  });
});
