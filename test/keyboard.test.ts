/**
 * Unit tests for src/interactions/keyboard.ts: what each shortcut does,
 * and when it stays out of the way (another field, an IME, a send, a
 * modal of the script's own).
 */
// @vitest-environment happy-dom

vi.mock('../src/confirm/batch', () => ({
  getIsSending: vi.fn(() => false),
  runConfirmFlow: vi.fn(async () => {}),
}));
vi.mock('../src/state/native-conflict', () => ({
  getIsNativeActive: vi.fn(() => false),
}));
vi.mock('../src/state/notes-store', () => ({
  getActiveNoteId: vi.fn(() => null),
  getMode: vi.fn(() => 'active'),
  popoverUndo: vi.fn(),
  toggleEditMode: vi.fn(),
}));
vi.mock('../src/ui/note-chooser', () => ({
  hideNoteChooser: vi.fn(),
  isNoteChooserShown: vi.fn(() => false),
}));
vi.mock('../src/ui/image-eyedrop', () => ({
  endImageEyedrop: vi.fn(),
  isImageEyedropWaiting: vi.fn(() => false),
}));
vi.mock('../src/ui/popover', () => ({
  dismissActivePopover: vi.fn(),
  isPopoverInput: vi.fn(
    (el: Element | null) => el !== null && el.id === 'note-text',
  ),
}));
vi.mock('../src/ui/popover-side-stack', () => ({
  pressStyleShortcut: vi.fn(),
}));
vi.mock('../src/ui/toast', () => ({showToast: vi.fn()}));

import {MSG_NATIVE_UI_ACTIVE} from '../src/config';
import {getIsSending, runConfirmFlow} from '../src/confirm/batch';
import {bindGlobalHotkeys, styleKeyTag} from '../src/interactions/keyboard';
import {getIsNativeActive} from '../src/state/native-conflict';
import {
  getActiveNoteId,
  getMode,
  popoverUndo,
  toggleEditMode,
} from '../src/state/notes-store';
import {NoteId, asServerNoteId} from '../src/types';
import {endImageEyedrop, isImageEyedropWaiting} from '../src/ui/image-eyedrop';
import {hideNoteChooser, isNoteChooserShown} from '../src/ui/note-chooser';
import {dismissActivePopover} from '../src/ui/popover';
import {pressStyleShortcut} from '../src/ui/popover-side-stack';
import {showToast} from '../src/ui/toast';

const NOTE: NoteId = asServerNoteId('12');
const OTHER: NoteId = asServerNoteId('34');

let noteText: HTMLTextAreaElement;
let search: HTMLInputElement;
let button: HTMLButtonElement;

function press(init: KeyboardEventInit & {keyCode?: number}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  if (init.keyCode !== undefined) {
    Object.defineProperty(e, 'keyCode', {value: init.keyCode});
  }
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e;
}

const esc = (init: KeyboardEventInit & {keyCode?: number} = {}) =>
  press({key: 'Escape', code: 'Escape', ...init});
const ctrlZ = (init: KeyboardEventInit & {keyCode?: number} = {}) =>
  press({key: 'z', code: 'KeyZ', ctrlKey: true, ...init});
const shiftN = (init: KeyboardEventInit = {}) =>
  press({key: 'N', code: 'KeyN', shiftKey: true, ...init});
const shiftEnter = (init: KeyboardEventInit = {}) =>
  press({key: 'Enter', code: 'Enter', shiftKey: true, ...init});

function openNote(id: NoteId | null): void {
  vi.mocked(getActiveNoteId).mockReturnValue(id);
}

function typeInNote(): void {
  noteText.dispatchEvent(
    new InputEvent('input', {bubbles: true, inputType: 'insertText'}),
  );
}

function pressOn(el: Element): void {
  el.dispatchEvent(new Event('pointerdown', {bubbles: true}));
}

beforeAll(() => {
  bindGlobalHotkeys();
  // A second boot call must not bind twice.
  bindGlobalHotkeys();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getIsSending).mockReturnValue(false);
  vi.mocked(getIsNativeActive).mockReturnValue(false);
  vi.mocked(getMode).mockReturnValue('active');
  vi.mocked(isNoteChooserShown).mockReturnValue(false);
  vi.mocked(isImageEyedropWaiting).mockReturnValue(false);
  openNote(null);
  document.body.className = '';
  document.body.innerHTML =
    '<textarea id="note-text"></textarea><input id="search" type="text">' +
    '<button id="btn"></button>';
  noteText = document.getElementById('note-text') as HTMLTextAreaElement;
  search = document.getElementById('search') as HTMLInputElement;
  button = document.getElementById('btn') as HTMLButtonElement;
  // Forget typing from an earlier test.
  pressOn(button);
  (document.activeElement as HTMLElement | null)?.blur?.();
});

describe('Esc', () => {
  it('closes the note, reverting it', () => {
    openNote(NOTE);
    const e = esc();
    expect(dismissActivePopover).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('closes it from the note textarea too', () => {
    openNote(NOTE);
    noteText.focus();
    esc();
    expect(dismissActivePopover).toHaveBeenCalledTimes(1);
  });

  it('does nothing with no note open', () => {
    const e = esc();
    expect(dismissActivePopover).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it("leaves another field's Esc to it", () => {
    openNote(NOTE);
    search.focus();
    const e = esc();
    expect(dismissActivePopover).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('leaves an IME conversion alone (isComposing, and keyCode 229)', () => {
    openNote(NOTE);
    noteText.focus();
    esc({isComposing: true});
    esc({keyCode: 229});
    expect(dismissActivePopover).not.toHaveBeenCalled();
  });

  it('closes the note chooser first, and only it', () => {
    openNote(NOTE);
    vi.mocked(isNoteChooserShown).mockReturnValue(true);
    vi.mocked(isImageEyedropWaiting).mockReturnValue(true);
    const e = esc();
    expect(hideNoteChooser).toHaveBeenCalledTimes(1);
    expect(endImageEyedrop).not.toHaveBeenCalled();
    expect(dismissActivePopover).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
  });

  it("stops the eyedropper's wait and keeps the note open", () => {
    openNote(NOTE);
    vi.mocked(isImageEyedropWaiting).mockReturnValue(true);
    esc();
    expect(endImageEyedrop).toHaveBeenCalledTimes(1);
    expect(dismissActivePopover).not.toHaveBeenCalled();
  });

  it('does not end the eyedropper while composing', () => {
    openNote(NOTE);
    noteText.focus();
    vi.mocked(isImageEyedropWaiting).mockReturnValue(true);
    esc({isComposing: true});
    expect(endImageEyedrop).not.toHaveBeenCalled();
    expect(dismissActivePopover).not.toHaveBeenCalled();
  });
});

describe('Ctrl+Z / Cmd+Z', () => {
  it("is the open note's ↶", () => {
    openNote(NOTE);
    const e = ctrlZ();
    expect(popoverUndo).toHaveBeenCalledWith(NOTE);
    expect(e.defaultPrevented).toBe(true);
  });

  it('takes Cmd on a Mac and a capital Z (Caps Lock)', () => {
    openNote(NOTE);
    press({key: 'Z', code: 'KeyZ', metaKey: true});
    expect(popoverUndo).toHaveBeenCalledTimes(1);
  });

  it('is not Shift (redo) or Alt', () => {
    openNote(NOTE);
    ctrlZ({shiftKey: true});
    ctrlZ({altKey: true});
    press({key: 'z', code: 'KeyZ'});
    expect(popoverUndo).not.toHaveBeenCalled();
  });

  it('reads the key as typed, and the place for a non-Latin layout', () => {
    openNote(NOTE);
    // AZERTY-like: the Z key types w, the W key types z.
    press({key: 'w', code: 'KeyZ', ctrlKey: true});
    expect(popoverUndo).not.toHaveBeenCalled();
    press({key: 'z', code: 'KeyW', ctrlKey: true});
    expect(popoverUndo).toHaveBeenCalledTimes(1);
    // Cyrillic: the key at Z types я.
    press({key: 'я', code: 'KeyZ', ctrlKey: true});
    expect(popoverUndo).toHaveBeenCalledTimes(2);
  });

  it('does nothing with no note open, or out of active mode', () => {
    ctrlZ();
    openNote(NOTE);
    vi.mocked(getMode).mockReturnValue('idle');
    ctrlZ();
    expect(popoverUndo).not.toHaveBeenCalled();
  });

  it("leaves another field's undo to it", () => {
    openNote(NOTE);
    search.focus();
    const e = ctrlZ();
    expect(popoverUndo).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('leaves an IME conversion alone', () => {
    openNote(NOTE);
    ctrlZ({isComposing: true});
    ctrlZ({keyCode: 229});
    expect(popoverUndo).not.toHaveBeenCalled();
  });

  it('is the browser text undo right after typing in the note', () => {
    openNote(NOTE);
    noteText.focus();
    typeInNote();
    const e = ctrlZ();
    expect(popoverUndo).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('is the ↶ again after a press elsewhere', () => {
    openNote(NOTE);
    noteText.focus();
    typeInNote();
    pressOn(button);
    noteText.focus();
    ctrlZ();
    expect(popoverUndo).toHaveBeenCalledWith(NOTE);
  });

  it('a press in the textarea itself keeps the typing', () => {
    openNote(NOTE);
    noteText.focus();
    typeInNote();
    pressOn(noteText);
    ctrlZ();
    expect(popoverUndo).not.toHaveBeenCalled();
  });

  it("the script's own writes (a plain Event) are not typing", () => {
    openNote(NOTE);
    noteText.focus();
    noteText.dispatchEvent(new Event('input', {bubbles: true}));
    ctrlZ();
    expect(popoverUndo).toHaveBeenCalledWith(NOTE);
  });

  it('typing belongs to the note it was typed in', () => {
    openNote(NOTE);
    noteText.focus();
    typeInNote();
    openNote(OTHER);
    ctrlZ();
    expect(popoverUndo).toHaveBeenCalledWith(OTHER);
  });

  it('is the ↶ with the focus off the textarea, even after typing', () => {
    openNote(NOTE);
    noteText.focus();
    typeInNote();
    noteText.blur();
    ctrlZ();
    expect(popoverUndo).toHaveBeenCalledWith(NOTE);
  });
});

describe('Shift+N', () => {
  it('turns Edit on or off', () => {
    const e = shiftN();
    expect(toggleEditMode).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('goes by the key place, so Caps Lock and layouts keep it', () => {
    press({key: 'n', code: 'KeyN', shiftKey: true});
    press({key: 'ㅜ', code: 'KeyN', shiftKey: true});
    expect(toggleEditMode).toHaveBeenCalledTimes(2);
  });

  it('says why while Danbooru’s own note UI is up', () => {
    vi.mocked(getIsNativeActive).mockReturnValue(true);
    const e = shiftN();
    expect(toggleEditMode).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(MSG_NATIVE_UI_ACTIVE, 'info');
    expect(e.defaultPrevented).toBe(true);
  });

  it('does nothing with a note open, a field focused or a modifier', () => {
    openNote(NOTE);
    shiftN();
    openNote(null);
    search.focus();
    shiftN();
    noteText.focus();
    shiftN();
    search.blur();
    noteText.blur();
    shiftN({ctrlKey: true});
    shiftN({metaKey: true});
    shiftN({altKey: true});
    press({key: 'n', code: 'KeyN'});
    expect(toggleEditMode).not.toHaveBeenCalled();
  });
});

describe('Shift+Enter', () => {
  it('runs Confirm in active mode', () => {
    const e = shiftEnter();
    expect(runConfirmFlow).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('is a line break in the textarea, and nothing elsewhere', () => {
    openNote(NOTE);
    noteText.focus();
    const e = shiftEnter();
    expect(e.defaultPrevented).toBe(false);
    openNote(null);
    search.focus();
    shiftEnter();
    search.blur();
    vi.mocked(getMode).mockReturnValue('idle');
    shiftEnter();
    vi.mocked(getMode).mockReturnValue('active');
    shiftEnter({ctrlKey: true});
    shiftEnter({altKey: true});
    press({key: 'Enter', code: 'Enter'});
    expect(runConfirmFlow).not.toHaveBeenCalled();
  });
});

describe('stays out', () => {
  it('while a send is on its way', () => {
    vi.mocked(getIsSending).mockReturnValue(true);
    openNote(NOTE);
    esc();
    ctrlZ();
    openNote(null);
    shiftN();
    shiftEnter();
    expect(dismissActivePopover).not.toHaveBeenCalled();
    expect(popoverUndo).not.toHaveBeenCalled();
    expect(toggleEditMode).not.toHaveBeenCalled();
    expect(runConfirmFlow).not.toHaveBeenCalled();
  });

  it.each(['dmna-tag-popover-open', 'dmna-error-modal-open'])(
    'while %s owns the keys',
    cls => {
      document.body.classList.add(cls);
      openNote(NOTE);
      vi.mocked(isNoteChooserShown).mockReturnValue(true);
      esc();
      ctrlZ();
      openNote(null);
      shiftN();
      shiftEnter();
      expect(hideNoteChooser).not.toHaveBeenCalled();
      expect(dismissActivePopover).not.toHaveBeenCalled();
      expect(popoverUndo).not.toHaveBeenCalled();
      expect(toggleEditMode).not.toHaveBeenCalled();
      expect(runConfirmFlow).not.toHaveBeenCalled();
    },
  );
});

describe('style keys (Task 7.59)', () => {
  const key = (init: KeyboardEventInit) =>
    styleKeyTag(new KeyboardEvent('keydown', init));

  it('Ctrl or Cmd with B, I, U; Shift+X; comma and period', () => {
    expect(key({key: 'b', code: 'KeyB', ctrlKey: true})).toBe('b');
    expect(key({key: 'i', code: 'KeyI', metaKey: true})).toBe('i');
    expect(key({key: 'U', code: 'KeyU', ctrlKey: true})).toBe('u');
    expect(key({key: 'X', code: 'KeyX', ctrlKey: true, shiftKey: true})).toBe(
      's',
    );
    expect(key({key: ',', code: 'Comma', ctrlKey: true})).toBe('sub');
    expect(key({key: '.', code: 'Period', metaKey: true})).toBe('sup');
  });

  it('nothing else: no modifier, Alt, Shift with B, X without Shift', () => {
    expect(key({key: 'b', code: 'KeyB'})).toBeNull();
    expect(key({key: 'b', code: 'KeyB', ctrlKey: true, altKey: true})).toBe(
      null,
    );
    expect(
      key({key: 'B', code: 'KeyB', ctrlKey: true, shiftKey: true}),
    ).toBeNull();
    expect(key({key: 'x', code: 'KeyX', ctrlKey: true})).toBeNull();
    expect(key({key: 's', code: 'KeyS', ctrlKey: true})).toBeNull();
    expect(
      key({key: '<', code: 'Comma', ctrlKey: true, shiftKey: true}),
    ).toBeNull();
    expect(key({key: 'Enter', code: 'Enter', ctrlKey: true})).toBeNull();
  });

  it('reads the key as typed, and the place for a non-Latin layout', () => {
    // AZERTY: the period is typed with Shift.
    expect(key({key: '.', code: 'Comma', ctrlKey: true, shiftKey: true})).toBe(
      'sup',
    );
    // Dvorak: the key that types b.
    expect(key({key: 'b', code: 'KeyN', ctrlKey: true})).toBe('b');
    expect(key({key: 'n', code: 'KeyB', ctrlKey: true})).toBeNull();
    // Korean and Cyrillic: the place.
    expect(key({key: 'ㅠ', code: 'KeyB', ctrlKey: true})).toBe('b');
    expect(key({key: 'б', code: 'Comma', ctrlKey: true})).toBe('sub');
    expect(key({key: 'ю', code: 'Period', ctrlKey: true})).toBe('sup');
    expect(key({key: 'ч', code: 'KeyX', ctrlKey: true, shiftKey: true})).toBe(
      's',
    );
  });

  it('in the note textarea: styles the selection, the browser key swallowed', () => {
    openNote(NOTE);
    noteText.focus();
    const e = press({key: 'u', code: 'KeyU', ctrlKey: true});
    expect(pressStyleShortcut).toHaveBeenCalledWith('u');
    expect(e.defaultPrevented).toBe(true);
  });

  it('a held key styles once', () => {
    openNote(NOTE);
    noteText.focus();
    const e = press({key: 'b', code: 'KeyB', ctrlKey: true, repeat: true});
    expect(pressStyleShortcut).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
  });

  it('elsewhere, composing or with no note open: left to the browser', () => {
    openNote(NOTE);
    search.focus();
    const other = press({key: 'b', code: 'KeyB', ctrlKey: true});
    expect(other.defaultPrevented).toBe(false);
    noteText.focus();
    press({key: 'b', code: 'KeyB', ctrlKey: true, isComposing: true});
    press({key: 'b', code: 'KeyB', ctrlKey: true, keyCode: 229});
    vi.mocked(getMode).mockReturnValue('idle');
    press({key: 'b', code: 'KeyB', ctrlKey: true});
    vi.mocked(getMode).mockReturnValue('active');
    openNote(null);
    const closed = press({key: 'b', code: 'KeyB', ctrlKey: true});
    expect(closed.defaultPrevented).toBe(false);
    expect(pressStyleShortcut).not.toHaveBeenCalled();
  });

  it('nothing while a send is on', () => {
    openNote(NOTE);
    noteText.focus();
    vi.mocked(getIsSending).mockReturnValue(true);
    press({key: 'b', code: 'KeyB', ctrlKey: true});
    expect(pressStyleShortcut).not.toHaveBeenCalled();
  });

  it('Ctrl+Z after it is the ↶ that undoes it, even right after typing', () => {
    openNote(NOTE);
    noteText.focus();
    typeInNote();
    press({key: 'b', code: 'KeyB', ctrlKey: true});
    const e = ctrlZ();
    expect(popoverUndo).toHaveBeenCalledWith(NOTE);
    expect(e.defaultPrevented).toBe(true);
  });
});
