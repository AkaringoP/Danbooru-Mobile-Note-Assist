/**
 * Unit tests for src/state/native-conflict.ts: which of Danbooru's own
 * note UIs count as active, and that subscribers hear only the edges.
 * vitest globals: describe/it/expect/beforeAll/beforeEach/vi.
 */
// @vitest-environment happy-dom

import {
  getIsNativeActive,
  initNativeConflictWatch,
  onNativeStateChanged,
} from '../src/state/native-conflict';

/** The MutationObserver reports after the current task's microtasks. */
const observed = () => new Promise(r => setTimeout(r, 0));

/** Danbooru's note edit dialog as `DialogComponent` renders it (2026-12). */
function editDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className =
    'dialog-component flex-col p-0 rounded shadow-lg note-edit-dialog w-360px h-270px';
  document.body.appendChild(dialog);
  return dialog;
}

const changes: boolean[] = [];

beforeAll(() => {
  initNativeConflictWatch();
  // A second boot call must not observe twice.
  initNativeConflictWatch();
  onNativeStateChanged(active => changes.push(active));
});

beforeEach(async () => {
  document.body.className = '';
  document.body.innerHTML = '';
  await observed();
  changes.length = 0;
});

describe('native conflict watch', () => {
  it('is off on a plain post page', () => {
    expect(getIsNativeActive()).toBe(false);
  });

  it('follows translation mode', async () => {
    document.body.classList.add('mode-translation');
    await observed();
    expect(getIsNativeActive()).toBe(true);
    document.body.classList.remove('mode-translation');
    await observed();
    expect(getIsNativeActive()).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it('follows .note-box.editing, set as soon as a note is clicked', async () => {
    const box = document.createElement('div');
    box.className = 'note-box';
    document.body.appendChild(box);
    await observed();
    expect(getIsNativeActive()).toBe(false);
    box.classList.add('editing');
    await observed();
    expect(getIsNativeActive()).toBe(true);
    box.classList.remove('editing');
    await observed();
    expect(getIsNativeActive()).toBe(false);
  });

  it('counts the edit dialog only while it is open', async () => {
    // Dialog's constructor appends it before `show()`.
    const dialog = editDialog();
    await observed();
    expect(getIsNativeActive()).toBe(false);
    dialog.show();
    await observed();
    expect(getIsNativeActive()).toBe(true);
    // Closed, it waits a moment before Danbooru removes it.
    dialog.close();
    await observed();
    expect(getIsNativeActive()).toBe(false);
    dialog.remove();
    await observed();
    expect(getIsNativeActive()).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it('counts an open dialog removed from the page as closed', async () => {
    const dialog = editDialog();
    dialog.show();
    await observed();
    expect(getIsNativeActive()).toBe(true);
    dialog.remove();
    await observed();
    expect(getIsNativeActive()).toBe(false);
  });

  it('sees a dialog that comes in already open', async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<dialog class="dialog-component note-edit-dialog" open></dialog>',
    );
    await observed();
    expect(getIsNativeActive()).toBe(true);
  });

  it('ignores other dialogs, and the old jQuery UI wrapper', async () => {
    const flag = document.createElement('dialog');
    flag.className = 'dialog-component flag-dialog';
    document.body.appendChild(flag);
    flag.show();
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div class="ui-dialog note-edit-dialog" style="display: block"></div>',
    );
    await observed();
    expect(getIsNativeActive()).toBe(false);
    expect(changes).toEqual([]);
  });

  it('tells subscribers only when the state changes', async () => {
    document.body.classList.add('mode-translation');
    const dialog = editDialog();
    dialog.show();
    await observed();
    document.body.classList.remove('mode-translation');
    await observed();
    // The dialog is still open.
    expect(getIsNativeActive()).toBe(true);
    dialog.close();
    await observed();
    expect(changes).toEqual([true, false]);
  });

  it('stops telling a subscriber that unsubscribed', async () => {
    const heard: boolean[] = [];
    const stop = onNativeStateChanged(active => heard.push(active));
    document.body.classList.add('mode-translation');
    await observed();
    stop();
    document.body.classList.remove('mode-translation');
    await observed();
    expect(heard).toEqual([true]);
  });
});
