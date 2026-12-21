/**
 * Unit tests for src/ui/embed-presets.ts — the Embed popover's Box ›
 * Presets row (v6.0 Task 6.21), driven through the popover it lives
 * in: slots, Recent, Save, Clear, Copy and Apply to others.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
  apiPreviewNote: vi.fn(),
}));
vi.mock('../src/ui/embed-preview', () => ({
  flushPreviewRequest: vi.fn(),
  setPreviewOriginal: vi.fn(),
  setPreviewPatch: vi.fn(),
  setPreviewWholePatch: vi.fn(),
}));
vi.mock('../src/ui/toast', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/toast')>()),
  showToast: vi.fn(),
  showToastWithActions: vi.fn(() => closePromptSpy),
}));

const closePromptSpy = vi.fn();

import {PRESET_SAVED_MAX} from '../src/config';
import {
  addSavedLook,
  getRecentLook,
  getSavedLooks,
  removeSavedLook,
  resetPresetCacheForTest,
  setRecentLook,
} from '../src/state/embed-presets';
import {
  NotesStoreHooks,
  getActiveNoteId,
  initNotesStore,
  isPickingNote,
  notes,
  popoverCancel,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {ToastAction, showToast, showToastWithActions} from '../src/ui/toast';
import {readBoxSettings, readWholeNoteStyle} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const C = asServerNoteId('3');
const D = asServerNoteId('4');
const ATTRS = (style: string, cls = '') =>
  `<div class="note-box-attributes${cls}" style="${style}"></div>`;

const root = () => document.getElementById('dmna-popover')!;
const q = <T extends HTMLElement>(s: string) => root().querySelector<T>(s)!;
const slot = (k: 'recent' | number | `s${number}`) =>
  q<HTMLButtonElement>(`.dmna-preset-slot[data-slot="${k}"]`);
const names = () =>
  [...root().querySelectorAll('.dmna-preset-name')].map(n => n.textContent);
const action = (a: 'save' | 'clear' | 'copy' | 'apply') =>
  q<HTMLButtonElement>(`.dmna-preset-btn[data-action="${a}"]`);
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const box = (id: NoteId = A) => readBoxSettings(text(id)).values;
const input = () => q<HTMLTextAreaElement>('#dmna-popover-input');

function addNote(id: NoteId, body: string, isDeleted = false): void {
  const s: NoteState = {x: 0, y: 0, w: 100, h: 100, text: body};
  notes.set(id, {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted,
    isServerNote: true,
    everConfirmed: true,
    domElement: null,
  });
}

function open(id: NoteId = A): void {
  setActiveNote(id);
  showPopover(id);
}

function click(b: HTMLElement): void {
  b.dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

/** The prompt's message and buttons, from the latest call. */
function prompt(): {msg: string; actions: ToastAction[]} {
  const calls = vi.mocked(showToastWithActions).mock.calls;
  const [msg, actions] = calls[calls.length - 1];
  return {msg, actions};
}

function answer(label: string): void {
  prompt()
    .actions.find(a => a.label === label)!
    .onClick();
}

function commit(): void {
  click(q('.dmna-popover-btn[data-action="confirm"]'));
}

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  notes.clear();
  localStorage.clear();
  resetPresetCacheForTest();
  initNotesStore({
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: applyTextUndoSnapshot,
    onNotesAdded: vi.fn(),
  } as NotesStoreHooks);
  setActiveNote(null);
  setView('embed');
  selectEmbedRow('presets');
  vi.mocked(showToast).mockClear();
  vi.mocked(showToastWithActions).mockClear();
  closePromptSpy.mockClear();
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('slots', () => {
  it('four slots: Recent (empty, off) and the three defaults', () => {
    addNote(A, 'Hi');
    open();
    expect(names()).toEqual(['Recent', 'Bubble', 'Round', 'Square']);
    expect(slot('recent').disabled).toBe(true);
    expect(
      slot('recent')
        .querySelector('.dmna-preset-thumb')!
        .classList.contains('is-empty'),
    ).toBe(true);
    expect(slot(0).disabled).toBe(false);
  });

  it('a slot puts its look on the note as one ↶ step', () => {
    addNote(A, '<div style="font-size: 140%">Hi</div>');
    open();
    click(slot(0));
    expect(box()).toEqual({
      'background-color': '#ffffff',
      'border-radius': '25px',
    });
    expect(input().value).toBe(text());
    // A default sets the box only: the size stays.
    expect(readWholeNoteStyle(text()).fontPercent).toBe(140);
    popoverUndo(A);
    expect(text()).toBe('<div style="font-size: 140%">Hi</div>');
  });

  it('the slot the note already matches is marked', () => {
    addNote(A, `Hi${ATTRS('background-color: #ffffff; border-radius: 50%')}`);
    open();
    expect(slot(1).classList.contains('is-current')).toBe(true);
    expect(slot(0).classList.contains('is-current')).toBe(false);
    click(slot(2));
    expect(slot(2).classList.contains('is-current')).toBe(true);
    expect(slot(1).classList.contains('is-current')).toBe(false);
  });

  it('a slot drawing shows its look: color, corners, place, size', () => {
    addNote(
      A,
      `<div style="font-size: 200%">Hi</div>${ATTRS('background-color: #123456; border-radius: 50%; justify-content: flex-start; align-items: flex-end')}`,
    );
    open();
    commit();
    const thumb =
      slot('recent').querySelector<HTMLElement>('.dmna-preset-thumb')!;
    expect(thumb.classList.contains('is-empty')).toBe(false);
    expect(thumb.style.backgroundColor).toBe('#123456');
    expect(thumb.style.borderRadius).toMatch(/^\d[\d.]*px/);
    expect(thumb.style.justifyContent).toBe('flex-start');
    expect(thumb.style.alignItems).toBe('flex-end');
    expect(
      thumb.querySelector<HTMLElement>('.dmna-preset-aa')!.style.fontSize,
    ).toBe('20px');
  });

  it('a deleted note: everything off', () => {
    addNote(A, 'Hi', true);
    open();
    for (const b of root().querySelectorAll<HTMLButtonElement>(
      '.dmna-preset-slot, .dmna-preset-btn',
    )) {
      expect(b.disabled, b.textContent ?? '').toBe(true);
    }
  });
});

describe('Recent', () => {
  it('a Commit in the Embed view with box settings sets it', () => {
    addNote(
      A,
      `<div style="font-size: 140%">Hi</div>${ATTRS('background-color: #abcdef')}`,
    );
    open();
    commit();
    expect(getRecentLook()).toEqual({
      backgroundColor: '#abcdef',
      gradient: null,
      borderRadius: null,
      position: {h: 1, v: 1},
      textAlign: 'center',
      fontSize: 140,
    });
    open();
    expect(slot('recent').disabled).toBe(false);
    expect(slot('recent').classList.contains('is-current')).toBe(true);
  });

  it('a Commit without box settings leaves it', () => {
    setRecentLook({backgroundColor: '#000000'});
    addNote(A, '<div style="font-size: 140%">Hi</div>');
    open();
    commit();
    expect(getRecentLook()).toEqual({backgroundColor: '#000000'});
  });

  it('a Commit in the Edit view leaves it', () => {
    addNote(A, `Hi${ATTRS('background-color: #abcdef')}`);
    setView('note');
    open();
    commit();
    expect(getRecentLook()).toBeNull();
  });

  it('a box edit sets it at once, without a Commit', () => {
    addNote(A, 'Hi');
    open();
    click(slot(1));
    expect(getRecentLook()).toMatchObject({
      backgroundColor: '#ffffff',
      borderRadius: '50%',
    });
    expect(slot('recent').disabled).toBe(false);
    expect(slot('recent').classList.contains('is-current')).toBe(true);
  });

  it('Clear and ↶ leave it', () => {
    addNote(A, `Hi${ATTRS('background-color: #abcdef')}`);
    open();
    click(slot(1));
    const recent = getRecentLook();
    click(action('clear'));
    expect(getRecentLook()).toEqual(recent);
    popoverUndo(A);
    popoverUndo(A);
    expect(text()).toContain('#abcdef');
    expect(getRecentLook()).toEqual(recent);
  });

  it('Recent can be applied to another note', () => {
    setRecentLook({backgroundColor: '#abcdef'});
    addNote(A, 'Hi');
    open();
    click(slot('recent'));
    expect(box()['background-color']).toBe('#abcdef');
  });
});

describe('Save', () => {
  it('adds this note’s look as a new slot after the defaults', () => {
    addNote(
      A,
      `<div style="text-align: left">Hi</div>${ATTRS('background-color: #000000; justify-content: flex-end')}`,
    );
    open();
    click(action('save'));
    expect(vi.mocked(showToastWithActions)).not.toHaveBeenCalled();
    expect(getSavedLooks()).toEqual([
      {
        backgroundColor: '#000000',
        gradient: null,
        borderRadius: null,
        position: {h: 2, v: 1},
        textAlign: 'left',
        fontSize: 100,
      },
    ]);
    expect(names()).toEqual(['Recent', 'Bubble', 'Round', 'Square', 'Look 1']);
    expect(slot('s0').classList.contains('is-current')).toBe(true);
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(
      '✓ Saved as Look 1 — hold it to delete',
      'success',
    );
    // Saved, not written: the note is as it was.
    expect(input().value).toBe(text());
    resetPresetCacheForTest();
    expect(getSavedLooks()[0].backgroundColor).toBe('#000000');
  });

  it('a saved slot puts its look on another note', () => {
    addNote(A, `Hi${ATTRS('background-color: #000000')}`);
    addNote(B, 'There');
    open();
    click(action('save'));
    open(B);
    click(slot('s0'));
    expect(box(B)['background-color']).toBe('#000000');
  });

  it('the same look twice is saved once', () => {
    addNote(A, `Hi${ATTRS('background-color: #000000')}`);
    open();
    click(action('save'));
    click(action('save'));
    expect(getSavedLooks()).toHaveLength(1);
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(
      'Already saved as Look 1',
      'info',
    );
  });

  it('the list is full at the limit', () => {
    for (let i = 0; i < PRESET_SAVED_MAX; i++) {
      addSavedLook({backgroundColor: `#0000${String(i).padStart(2, '0')}`});
    }
    addNote(A, `Hi${ATTRS('background-color: #abcdef')}`);
    open();
    click(action('save'));
    expect(getSavedLooks()).toHaveLength(PRESET_SAVED_MAX);
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(
      `⚠️ ${PRESET_SAVED_MAX} looks saved — hold one to delete it`,
      'warning',
    );
  });

  it('a note without box settings has nothing to save', () => {
    addNote(A, 'Hi');
    open();
    expect(action('save').disabled).toBe(true);
  });

  it('the defaults stay whatever is saved', () => {
    addNote(A, `Hi${ATTRS('background-color: #000000')}`);
    open();
    click(action('save'));
    click(slot(0));
    expect(box()).toEqual({
      'background-color': '#ffffff',
      'border-radius': '25px',
    });
  });
});

describe('deleting a saved look', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    addSavedLook({backgroundColor: '#111111'});
    addSavedLook({backgroundColor: '#222222'});
    addNote(A, 'Hi');
    open();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const press = (b: HTMLElement, type: string, x = 10) =>
    b.dispatchEvent(
      new MouseEvent(type, {bubbles: true, clientX: x, clientY: 10}),
    );

  it('held: asks, and Delete takes it out; the hold’s click does nothing', () => {
    press(slot('s0'), 'pointerdown');
    vi.advanceTimersByTime(600);
    expect(prompt().msg).toBe('Delete Look 1?');
    press(slot('s0'), 'pointerup');
    click(slot('s0'));
    expect(text()).toBe('Hi');
    answer('Delete');
    expect(getSavedLooks()).toEqual([{backgroundColor: '#222222'}]);
    expect(names()).toEqual(['Recent', 'Bubble', 'Round', 'Square', 'Look 1']);
    click(slot('s0'));
    expect(box()['background-color']).toBe('#222222');
  });

  it('Cancel keeps it', () => {
    press(slot('s1'), 'pointerdown');
    vi.advanceTimersByTime(600);
    answer('Cancel');
    expect(getSavedLooks()).toHaveLength(2);
  });

  it('a short press, or one that moves, is not a hold', () => {
    press(slot('s0'), 'pointerdown');
    vi.advanceTimersByTime(200);
    press(slot('s0'), 'pointerup');
    vi.advanceTimersByTime(600);
    press(slot('s1'), 'pointerdown');
    press(slot('s1'), 'pointermove', 40);
    vi.advanceTimersByTime(600);
    expect(vi.mocked(showToastWithActions)).not.toHaveBeenCalled();
    click(slot('s0'));
    expect(box()['background-color']).toBe('#111111');
  });

  it('the context menu asks too; a default has no hold', () => {
    const e = new MouseEvent('contextmenu', {bubbles: true, cancelable: true});
    slot('s1').dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(prompt().msg).toBe('Delete Look 2?');
    vi.mocked(showToastWithActions).mockClear();
    press(slot(0), 'pointerdown');
    vi.advanceTimersByTime(600);
    expect(vi.mocked(showToastWithActions)).not.toHaveBeenCalled();
  });

  it('another note takes the prompt down', () => {
    addNote(B, 'There');
    press(slot('s0'), 'pointerdown');
    vi.advanceTimersByTime(600);
    open(B);
    expect(closePromptSpy).toHaveBeenCalled();
  });
});

describe('holds that ask nothing, or ask about a look gone since', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    addSavedLook({backgroundColor: '#111111'});
    addSavedLook({backgroundColor: '#222222'});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const press = (b: HTMLElement, type: string, x = 10) =>
    b.dispatchEvent(
      new MouseEvent(type, {bubbles: true, clientX: x, clientY: 10}),
    );
  const menu = (b: HTMLElement) =>
    b.dispatchEvent(
      new MouseEvent('contextmenu', {bubbles: true, cancelable: true}),
    );

  it('a move within the slop is still a hold', () => {
    addNote(A, 'Hi');
    open();
    press(slot('s0'), 'pointerdown');
    press(slot('s0'), 'pointermove', 12);
    vi.advanceTimersByTime(600);
    expect(prompt().msg).toBe('Delete Look 1?');
  });

  it('the context menu right after the hold asks no second time', () => {
    addNote(A, 'Hi');
    open();
    press(slot('s0'), 'pointerdown');
    vi.advanceTimersByTime(600);
    menu(slot('s0'));
    expect(vi.mocked(showToastWithActions)).toHaveBeenCalledTimes(1);
  });

  it('a slot that is off (deleted note) is not asked about', () => {
    addNote(A, 'Hi', true);
    open();
    expect(slot('s0').disabled).toBe(true);
    menu(slot('s0'));
    press(slot('s1'), 'pointerdown');
    vi.advanceTimersByTime(600);
    expect(vi.mocked(showToastWithActions)).not.toHaveBeenCalled();
  });

  it('a slot whose look was taken out elsewhere: no prompt, no write', () => {
    addNote(A, 'Hi');
    open();
    removeSavedLook(1);
    click(slot('s1'));
    expect(text()).toBe('Hi');
    menu(slot('s1'));
    expect(vi.mocked(showToastWithActions)).not.toHaveBeenCalled();
  });

  it('Delete answered after the list moved up deletes nothing', () => {
    addSavedLook({backgroundColor: '#333333'});
    addNote(A, 'Hi');
    open();
    menu(slot('s1'));
    removeSavedLook(0);
    answer('Delete');
    expect(getSavedLooks()).toEqual([
      {backgroundColor: '#222222'},
      {backgroundColor: '#333333'},
    ]);
  });
});

describe('presses after the note went away under the row', () => {
  function closeUnderRow(): void {
    // The store lets go of the note; the popover's hooks are stubbed,
    // so the row stays up as it was.
    setActiveNote(null);
  }

  it('a slot, Clear, Save, Copy and Apply do nothing', () => {
    addNote(A, `Hi${ATTRS('background-color: #ffffff')}`);
    addNote(B, 'Plain');
    open();
    closeUnderRow();
    click(slot(0));
    click(action('clear'));
    click(action('save'));
    click(action('copy'));
    click(action('apply'));
    expect(text()).toBe(`Hi${ATTRS('background-color: #ffffff')}`);
    expect(getSavedLooks()).toEqual([]);
    expect(isPickingNote()).toBe(false);
    expect(showToastWithActions).not.toHaveBeenCalled();
  });

  it('a slot and Save on a note deleted under the row do nothing', () => {
    addNote(A, `Hi${ATTRS('background-color: #ffffff')}`);
    open();
    notes.get(A)!.isDeleted = true;
    click(slot(0));
    click(action('save'));
    expect(text()).toBe(`Hi${ATTRS('background-color: #ffffff')}`);
    expect(getSavedLooks()).toEqual([]);
  });

  it('Save after the box settings were taken out under the row saves nothing', () => {
    addNote(A, `Hi${ATTRS('background-color: #ffffff')}`);
    open();
    notes.get(A)!.current.text = 'Hi';
    click(action('save'));
    expect(getSavedLooks()).toEqual([]);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Apply when every other note got a box under the row: no prompt', () => {
    addNote(A, `Hi${ATTRS('background-color: #ffffff')}`);
    addNote(B, 'Plain');
    open();
    notes.get(B)!.current.text = `Plain${ATTRS('background-color: #000000')}`;
    click(action('apply'));
    expect(showToastWithActions).not.toHaveBeenCalled();
    expect(action('apply').disabled).toBe(true);
  });

  it('Apply answered after this note lost its box part: nothing written', () => {
    addNote(A, `Hi${ATTRS('background-color: #ffffff')}`);
    addNote(B, 'Plain');
    open();
    click(action('apply'));
    notes.get(A)!.current.text = 'Hi';
    answer('Apply');
    expect(text(B)).toBe('Plain');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Apply answered after the counted notes got boxes: no toast', () => {
    addNote(A, `Hi${ATTRS('background-color: #ffffff')}`);
    addNote(B, 'Plain');
    open();
    click(action('apply'));
    notes.get(B)!.current.text = `Plain${ATTRS('background-color: #000000')}`;
    answer('Apply');
    expect(showToast).not.toHaveBeenCalled();
    expect(box(B)).toEqual({'background-color': '#000000'});
  });
});

describe('Clear', () => {
  it('takes the box part out; size, rotation and level stay', () => {
    const body = `<div style="font-size: 140%">Hi</div>${ATTRS(
      'background-color: #000000; border-radius: 1em; transform: rotate(5deg); align-items: flex-end',
      ' level-2',
    )}`;
    addNote(A, body);
    open();
    click(action('clear'));
    expect(box()).toEqual({transform: 'rotate(5deg)'});
    expect(readBoxSettings(text()).level).toBe(2);
    expect(readWholeNoteStyle(text()).fontPercent).toBe(140);
    expect(action('clear').disabled).toBe(true);
    popoverUndo(A);
    expect(text()).toBe(body);
  });

  it('a cover keeps its element, with style=""', () => {
    addNote(A, ATTRS('background-color: #000000'));
    open();
    click(action('clear'));
    expect(text()).toBe(ATTRS(''));
  });

  it('nothing to take out: off', () => {
    addNote(A, 'Hi');
    open();
    expect(action('clear').disabled).toBe(true);
  });
});

describe('Copy', () => {
  it('Copy, then another note: its look comes over, the selection stays', () => {
    addNote(A, 'Hi');
    addNote(
      B,
      `<div style="font-size: 160%">There</div>${ATTRS('background-color: #00ff00; border-radius: 50%; transform: rotate(9deg)', ' level-3')}`,
    );
    open();
    click(action('copy'));
    expect(action('copy').classList.contains('is-on')).toBe(true);
    expect(showToast).toHaveBeenCalledWith(
      'Tap the note to copy its look from',
      'info',
    );
    setActiveNote(B);
    expect(getActiveNoteId()).toBe(A);
    expect(box()).toEqual({
      'background-color': '#00ff00',
      'border-radius': '50%',
    });
    expect(readBoxSettings(text()).level).toBe(0);
    expect(readWholeNoteStyle(text()).fontPercent).toBe(160);
    expect(isPickingNote()).toBe(false);
    expect(action('copy').classList.contains('is-on')).toBe(false);
    popoverUndo(A);
    expect(text()).toBe('Hi');
  });

  it('the click after a picking press does not select the note', () => {
    addNote(A, 'Hi');
    addNote(B, `There${ATTRS('background-color: #00ff00')}`);
    open();
    click(action('copy'));
    setActiveNote(B); // pointerdown
    setActiveNote(B); // its click
    expect(getActiveNoteId()).toBe(A);
  });

  it('a note that looks the same: a toast, nothing written', () => {
    addNote(A, `Hi${ATTRS('background-color: #00ff00')}`);
    addNote(B, `There${ATTRS('background-color: #00ff00')}`);
    open();
    click(action('copy'));
    setActiveNote(B);
    expect(showToast).toHaveBeenLastCalledWith(
      'That note looks the same — nothing to copy',
      'info',
    );
    expect(text()).toBe(`Hi${ATTRS('background-color: #00ff00')}`);
  });

  it('Copy pressed again, another row or closing ends picking', () => {
    addNote(A, 'Hi');
    open();
    click(action('copy'));
    click(action('copy'));
    expect(isPickingNote()).toBe(false);
    click(action('copy'));
    selectEmbedRow('color');
    expect(isPickingNote()).toBe(false);
    selectEmbedRow('presets');
    click(action('copy'));
    hidePopover();
    expect(isPickingNote()).toBe(false);
  });

  it('Cancel takes the copied look back', () => {
    addNote(A, 'Hi');
    addNote(B, `There${ATTRS('background-color: #00ff00')}`);
    open();
    click(action('copy'));
    setActiveNote(B);
    popoverCancel(A);
    expect(text()).toBe('Hi');
  });
});

describe('Apply to others', () => {
  function addPost(): void {
    addNote(
      A,
      `Hi${ATTRS('background-color: #ffffff; border-radius: 25px; justify-content: flex-start')}`,
    );
    addNote(B, 'Plain one');
    addNote(C, `Has one${ATTRS('background-color: #000000')}`);
    addNote(D, 'Deleted', true);
  }

  it('asks with the count, then gives the box part to notes without one', () => {
    addPost();
    addNote(asServerNoteId('5'), '<div style="font-size: 200%">Big</div>');
    open();
    expect(action('apply').disabled).toBe(false);
    click(action('apply'));
    expect(prompt().msg).toBe('Add this box to 2 notes without one?');
    expect(text(B)).toBe('Plain one');
    answer('Apply');
    expect(box(B)).toEqual({
      'background-color': '#ffffff',
      'border-radius': '25px',
      'justify-content': 'flex-start',
    });
    expect(text(B).startsWith('Plain one<div')).toBe(true);
    // The text and its own size stay; only the element is added.
    expect(readWholeNoteStyle(text(asServerNoteId('5'))).fontPercent).toBe(200);
    expect(notes.get(B)!.confirmedState.text).toBe(text(B));
    expect(box(C)).toEqual({'background-color': '#000000'});
    expect(text(D)).toBe('Deleted');
    expect(showToast).toHaveBeenLastCalledWith(
      '✓ Added to 2 notes — ↶ takes it back',
      'success',
    );
    expect(action('apply').disabled).toBe(true);
  });

  it('a note added under the prompt was not counted and is left alone', () => {
    addPost();
    open();
    click(action('apply'));
    expect(prompt().msg).toBe('Add this box to 1 note without one?');
    const late = asServerNoteId('9');
    addNote(late, 'Came later');
    answer('Apply');
    expect(box(B)['background-color']).toBe('#ffffff');
    expect(text(late)).toBe('Came later');
    expect(showToast).toHaveBeenLastCalledWith(
      '✓ Added to 1 note — ↶ takes it back',
      'success',
    );
  });

  it('leaves the page background out: their text stays (v6.5)', () => {
    addNote(
      A,
      `<div style="color: var(--text-color)">Hi</div>${ATTRS('background-color: var(--body-background-color); border-radius: 25px')}`,
    );
    addNote(B, 'Plain one');
    open();
    click(action('apply'));
    answer('Apply');
    expect(box(B)).toEqual({'border-radius': '25px'});
    expect(text(B).startsWith('Plain one<div')).toBe(true);

    // With nothing else in the box, there is nothing to add.
    setActiveNote(null);
    addNote(
      A,
      `<div style="color: var(--text-color)">Hi</div>${ATTRS('background-color: var(--body-background-color)')}`,
    );
    addNote(B, 'Plain one');
    open();
    expect(action('apply').disabled).toBe(true);
    expect(action('save').disabled).toBe(false);
  });

  it('one ↶ takes every note back', () => {
    addPost();
    open();
    click(action('apply'));
    answer('Apply');
    popoverUndo(A);
    expect(text(B)).toBe('Plain one');
    expect(notes.get(B)!.confirmedState.text).toBe('Plain one');
    expect(text(A)).toContain('#ffffff');
  });

  it('Cancel on the prompt changes nothing', () => {
    addPost();
    open();
    click(action('apply'));
    answer('Cancel');
    expect(text(B)).toBe('Plain one');
  });

  it('off when this note has no box part or nothing lacks one', () => {
    addNote(A, '<div style="font-size: 140%">Hi</div>');
    addNote(B, 'Plain');
    open();
    expect(action('apply').disabled).toBe(true);
    hidePopover();
    notes.get(A)!.current.text = `Hi${ATTRS('background-color: #ffffff')}`;
    notes.get(B)!.current.text = `Plain${ATTRS('')}`;
    open();
    expect(action('apply').disabled).toBe(true);
  });

  it('answered after the selection moved: nothing happens', () => {
    addPost();
    open();
    click(action('apply'));
    const {actions} = prompt();
    open(C);
    actions.find(a => a.label === 'Apply')!.onClick();
    expect(text(B)).toBe('Plain one');
  });

  it('a note that would pass the length limit: a toast, nothing changes', () => {
    addPost();
    notes.get(B)!.current.text = 'x'.repeat(4990);
    open();
    click(action('apply'));
    answer('Apply');
    expect(showToast).toHaveBeenLastCalledWith(
      '⚠️ A note would pass 5000 characters — nothing changed',
      'warning',
    );
    expect(text(B)).toBe('x'.repeat(4990));
    expect(input().value).toBe(text(A));
  });
});
