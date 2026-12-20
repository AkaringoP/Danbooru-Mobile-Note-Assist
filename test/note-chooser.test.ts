/**
 * Unit tests for `ui/note-chooser` (Task 7.40), a fresh module per test.
 * The near-tap flow that opens the list is tested from
 * `interactions/image-pointer` (`test/near-box-tap.test.ts`); these
 * cover the list on its own: the dock edge and its place with and
 * without a visual viewport, rows for deleted, new and missing notes,
 * the two taps on a row, the new-note row, the slide-out and a reopen
 * during it, and taps outside.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {asServerNoteId, asTempNoteId} from '../src/types';
import type {Note, NoteId} from '../src/types';

const m = vi.hoisted(() => ({
  notes: new Map<unknown, unknown>(),
  setActiveNote: vi.fn(),
  showCreateHint: vi.fn(),
  hideCreateHint: vi.fn(),
  createNoteAt: vi.fn(),
}));

vi.mock('../src/state/notes-store', () => ({
  notes: m.notes,
  setActiveNote: m.setActiveNote,
}));
vi.mock('../src/ui/create-hint', () => ({
  showCreateHint: m.showCreateHint,
  hideCreateHint: m.hideCreateHint,
  createNoteAt: m.createNoteAt,
}));

type Chooser = typeof import('../src/ui/note-chooser');

let chooser: Chooser;
const RECT = {x: 1, y: 2, w: 30, h: 40};
const server = asServerNoteId('11');
const fresh = asTempNoteId('temp-c-1');
const gone = asServerNoteId('12');
const missing = asServerNoteId('99');

function addNote(id: NoteId, over: Partial<Note>): HTMLElement {
  const box = document.createElement('div');
  box.className = 'dmna-note-box';
  document.body.appendChild(box);
  m.notes.set(id, {
    id,
    isServerNote: true,
    isDeleted: false,
    current: {x: 0, y: 0, w: 10, h: 10, text: ''},
    domElement: box,
    ...over,
  });
  return box;
}

const panel = (): HTMLElement => document.getElementById('dmna-note-chooser')!;
const rows = (): HTMLElement[] =>
  Array.from(panel().querySelectorAll<HTMLElement>('.dmna-chooser-item'));

beforeEach(async () => {
  document.body.innerHTML = '';
  m.notes.clear();
  m.setActiveNote.mockReset();
  m.showCreateHint.mockReset();
  m.hideCreateHint.mockReset();
  m.createNoteAt.mockReset();
  vi.useFakeTimers();
  vi.resetModules();
  chooser = await import('../src/ui/note-chooser');
});

afterEach(() => {
  // Each test's module keeps its document listener: leave it closed so
  // it lets the next test's clicks through.
  chooser.hideNoteChooser();
  vi.useRealTimers();
  delete (window as {visualViewport?: unknown}).visualViewport;
});

describe('rows', () => {
  it('mark deleted and new notes, show the text without tags, and end in a new-note row', () => {
    addNote(server, {current: {x: 0, y: 0, w: 1, h: 1, text: '<b>Hello</b>'}});
    addNote(fresh, {isServerNote: false});
    addNote(gone, {isDeleted: true});
    chooser.showNoteChooser([server, fresh, gone, missing], RECT, 100);
    const r = rows();
    expect(r).toHaveLength(5);
    const dot = (i: number) =>
      r[i].querySelector('.dmna-chooser-dot')!.className;
    expect(dot(0)).toBe('dmna-chooser-dot');
    expect(dot(1)).toBe('dmna-chooser-dot is-new');
    expect(dot(2)).toBe('dmna-chooser-dot is-deleted');
    // A note gone from the store reads as a new one with no text.
    expect(dot(3)).toBe('dmna-chooser-dot is-new');
    expect(r[0].querySelector('.dmna-chooser-text')!.textContent).toBe('Hello');
    expect(r[3].querySelector('.dmna-chooser-text')!.textContent).toBe(
      '(empty)',
    );
    expect(r[4].textContent).toBe('+ New note here');
    expect(m.showCreateHint).toHaveBeenCalledWith(RECT);
  });

  it('a first tap marks the row and its box, a second opens the note', () => {
    const box = addNote(server, {});
    const other = addNote(fresh, {isServerNote: false});
    chooser.showNoteChooser([server, fresh], RECT, 100);
    rows()[0].click();
    expect(box.classList.contains('is-chooser-pick')).toBe(true);
    expect(rows()[0].classList.contains('is-picked')).toBe(true);
    expect(m.setActiveNote).not.toHaveBeenCalled();

    // Another row moves the mark.
    rows()[1].click();
    expect(box.classList.contains('is-chooser-pick')).toBe(false);
    expect(other.classList.contains('is-chooser-pick')).toBe(true);
    expect(rows()[0].classList.contains('is-picked')).toBe(false);

    rows()[1].click();
    expect(m.setActiveNote).toHaveBeenCalledWith(fresh);
    expect(chooser.isNoteChooserShown()).toBe(false);
    expect(other.classList.contains('is-chooser-pick')).toBe(false);
  });

  it('a mark on a note that left the store is dropped quietly', () => {
    addNote(server, {});
    chooser.showNoteChooser([server], RECT, 100);
    rows()[0].click();
    m.notes.clear();
    expect(() => chooser.hideNoteChooser()).not.toThrow();
  });

  it('the new-note row makes the box the tap would have made', () => {
    chooser.showNoteChooser([], RECT, 100);
    rows()[0].click();
    expect(chooser.isNoteChooserShown()).toBe(false);
    expect(m.createNoteAt).toHaveBeenCalledWith(RECT);
  });

  it('the new-note row of a closed list makes nothing', () => {
    chooser.showNoteChooser([], RECT, 100);
    const row = rows()[0];
    chooser.hideNoteChooser();
    row.click();
    expect(m.createNoteAt).not.toHaveBeenCalled();
  });
});

describe('opening and closing', () => {
  it('closing is at once, [hidden] after the slide-out', () => {
    chooser.showNoteChooser([], RECT, 100);
    expect(panel().classList.contains('is-open')).toBe(true);
    chooser.hideNoteChooser();
    expect(chooser.isNoteChooserShown()).toBe(false);
    expect(panel().classList.contains('is-open')).toBe(false);
    expect(m.hideCreateHint).toHaveBeenCalledTimes(1);
    expect(panel().hidden).toBe(false);
    vi.advanceTimersByTime(260);
    expect(panel().hidden).toBe(true);
  });

  it('closing a closed list does nothing', () => {
    chooser.hideNoteChooser();
    chooser.showNoteChooser([], RECT, 100);
    chooser.hideNoteChooser();
    chooser.hideNoteChooser();
    expect(m.hideCreateHint).toHaveBeenCalledTimes(1);
  });

  it('reopening during the slide-out keeps it on screen', () => {
    chooser.showNoteChooser([], RECT, 100);
    chooser.hideNoteChooser();
    vi.advanceTimersByTime(100);
    chooser.showNoteChooser([], RECT, 100);
    vi.advanceTimersByTime(1000);
    expect(panel().hidden).toBe(false);
    expect(chooser.isNoteChooserShown()).toBe(true);
    expect(document.querySelectorAll('#dmna-note-chooser')).toHaveLength(1);
  });
});

describe('taps outside', () => {
  it('close the list and are swallowed', () => {
    chooser.showNoteChooser([], RECT, 100);
    const onBody = vi.fn();
    document.body.addEventListener('click', onBody);
    const click = new MouseEvent('click', {bubbles: true, cancelable: true});
    document.body.dispatchEvent(click);
    expect(chooser.isNoteChooserShown()).toBe(false);
    expect(click.defaultPrevented).toBe(true);
    expect(onBody).not.toHaveBeenCalled();
  });

  it('on a box close the list and go through', () => {
    const box = addNote(server, {});
    chooser.showNoteChooser([server], RECT, 100);
    const onBox = vi.fn();
    box.addEventListener('click', onBox);
    box.click();
    expect(chooser.isNoteChooserShown()).toBe(false);
    expect(onBox).toHaveBeenCalledTimes(1);
  });

  it('on the create hint or inside the list keep it open', () => {
    const hint = document.createElement('div');
    hint.id = 'dmna-create-hint';
    const plus = document.createElement('div');
    hint.appendChild(plus);
    document.body.appendChild(hint);
    chooser.showNoteChooser([], RECT, 100);
    plus.click();
    panel().querySelector<HTMLElement>('.dmna-chooser-title')!.click();
    expect(chooser.isNoteChooserShown()).toBe(true);
  });

  it('once closed, or on no element, pass untouched', () => {
    chooser.showNoteChooser([], RECT, 100);
    chooser.hideNoteChooser();
    const click = new MouseEvent('click', {bubbles: true, cancelable: true});
    document.body.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);

    chooser.showNoteChooser([], RECT, 100);
    const text = document.createTextNode('x');
    document.body.appendChild(text);
    const onText = new MouseEvent('click', {bubbles: true, cancelable: true});
    text.dispatchEvent(onText);
    expect(chooser.isNoteChooserShown()).toBe(false);
    expect(onText.defaultPrevented).toBe(true);
  });
});

describe('where it docks', () => {
  it('without a visual viewport: at the bottom for a tap in the top half, at the top for one below', () => {
    window.scrollTo(40, 60);
    chooser.showNoteChooser([], RECT, 100);
    const x = 40 + window.innerWidth / 2;
    expect(panel().classList.contains('is-dock-top')).toBe(false);
    expect(panel().style.transform).toBe(
      `translate(${x}px, ${60 + window.innerHeight - 16}px) scale(1) translate(-50%, -100%)`,
    );
    chooser.showNoteChooser([], RECT, window.innerHeight - 10);
    expect(panel().classList.contains('is-dock-top')).toBe(true);
    expect(panel().style.transform).toBe(
      `translate(${x}px, ${60 + 16}px) scale(1) translate(-50%, 0)`,
    );
    window.scrollTo(0, 0);
  });

  it('in a zoomed visual viewport, counter-scaled, the half read from its own top', () => {
    Object.defineProperty(window, 'visualViewport', {
      value: {
        scale: 2,
        width: 400,
        height: 600,
        pageLeft: 10,
        pageTop: 30,
        offsetTop: 100,
      },
      configurable: true,
    });
    // 350 is past the window's middle but in the viewport's top half.
    chooser.showNoteChooser([], RECT, 350);
    expect(panel().classList.contains('is-dock-top')).toBe(false);
    expect(panel().style.transform).toBe(
      'translate(210px, 622px) scale(0.5) translate(-50%, -100%)',
    );
    chooser.showNoteChooser([], RECT, 450);
    expect(panel().classList.contains('is-dock-top')).toBe(true);
    expect(panel().style.transform).toBe(
      'translate(210px, 38px) scale(0.5) translate(-50%, 0)',
    );
  });

  it('is not moved before it was built or while closed', () => {
    expect(() => chooser.updateNoteChooserPosition()).not.toThrow();
    chooser.showNoteChooser([], RECT, 100);
    chooser.hideNoteChooser();
    const before = panel().style.transform;
    window.scrollTo(0, 400);
    chooser.updateNoteChooserPosition();
    expect(panel().style.transform).toBe(before);
    window.scrollTo(0, 0);
  });
});
