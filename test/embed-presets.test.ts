/**
 * Unit tests for src/ui/embed-presets.ts — the Embed popover's Box ›
 * Presets row (v6.0 Task 6.21), driven through the popover it lives
 * in: slots, Recent, Save, Reset, Copy and Apply to others.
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

import {
  getRecentLook,
  getSlotLook,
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
const slot = (k: 'recent' | number) =>
  q<HTMLButtonElement>(`.dmna-preset-slot[data-slot="${k}"]`);
const action = (a: 'save' | 'reset' | 'copy' | 'apply') =>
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
    const names = [...root().querySelectorAll('.dmna-preset-name')].map(
      n => n.textContent,
    );
    expect(names).toEqual(['Recent', 'Bubble', 'Round', 'Square']);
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

  it('Recent can be applied but not saved over', () => {
    setRecentLook({backgroundColor: '#abcdef'});
    addNote(A, 'Hi');
    open();
    click(action('save'));
    expect(slot('recent').disabled).toBe(true);
    click(action('save'));
    click(slot('recent'));
    expect(box()['background-color']).toBe('#abcdef');
  });
});

describe('Save', () => {
  it('Save, a slot, Replace: the slot keeps this note’s look', () => {
    addNote(
      A,
      `<div style="text-align: left">Hi</div>${ATTRS('background-color: #000000; justify-content: flex-end')}`,
    );
    open();
    click(action('save'));
    expect(action('save').classList.contains('is-on')).toBe(true);
    for (const i of [0, 1, 2]) {
      expect(slot(i).classList.contains('is-target')).toBe(true);
    }
    click(slot(1));
    expect(prompt().msg).toBe('Replace Round with this note’s look?');
    expect(text()).toContain('#000000');
    answer('Replace');
    expect(getSlotLook(1)).toEqual({
      backgroundColor: '#000000',
      borderRadius: null,
      position: {h: 2, v: 1},
      textAlign: 'left',
      fontSize: 100,
    });
    expect(slot(1).querySelector('.dmna-preset-name')!.textContent).toBe(
      'Slot 2',
    );
    expect(action('save').classList.contains('is-on')).toBe(false);
    expect(slot(1).classList.contains('is-current')).toBe(true);
    // Saved, not written: the note is as it was.
    expect(input().value).toBe(text());
    resetPresetCacheForTest();
    expect(getSlotLook(1).backgroundColor).toBe('#000000');
  });

  it('Cancel keeps the slot; Save pressed again ends it', () => {
    addNote(A, `Hi${ATTRS('background-color: #000000')}`);
    open();
    click(action('save'));
    click(slot(0));
    answer('Cancel');
    expect(getSlotLook(0).backgroundColor).toBe('#ffffff');
    click(action('save'));
    expect(action('save').classList.contains('is-on')).toBe(false);
    click(slot(0));
    expect(box()['background-color']).toBe('#ffffff');
  });

  it('another note takes Save and its prompt down', () => {
    addNote(A, 'Hi');
    addNote(B, 'There');
    open();
    click(action('save'));
    click(slot(0));
    open(B);
    expect(closePromptSpy).toHaveBeenCalled();
    expect(action('save').classList.contains('is-on')).toBe(false);
    answer('Replace');
    expect(getSlotLook(0).backgroundColor).toBe('#ffffff');
  });
});

describe('Reset', () => {
  it('takes the box part out; size, rotation and level stay', () => {
    const body = `<div style="font-size: 140%">Hi</div>${ATTRS(
      'background-color: #000000; border-radius: 1em; transform: rotate(5deg); align-items: flex-end',
      ' level-2',
    )}`;
    addNote(A, body);
    open();
    click(action('reset'));
    expect(box()).toEqual({transform: 'rotate(5deg)'});
    expect(readBoxSettings(text()).level).toBe(2);
    expect(readWholeNoteStyle(text()).fontPercent).toBe(140);
    expect(action('reset').disabled).toBe(true);
    popoverUndo(A);
    expect(text()).toBe(body);
  });

  it('a cover keeps its element, with style=""', () => {
    addNote(A, ATTRS('background-color: #000000'));
    open();
    click(action('reset'));
    expect(text()).toBe(ATTRS(''));
  });

  it('nothing to take out: off', () => {
    addNote(A, 'Hi');
    open();
    expect(action('reset').disabled).toBe(true);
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
