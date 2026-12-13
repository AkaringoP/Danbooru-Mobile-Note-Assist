/**
 * Unit tests for src/ui/popover.ts — the action button row.
 * vitest globals: describe/it/expect/beforeEach/vi.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
  apiPreviewNote: vi.fn(),
}));

import {
  NotesStoreHooks,
  getActiveNoteId,
  initNotesStore,
  notes,
  setActiveNote,
} from '../src/state/notes-store';
import {NoteState, asServerNoteId, asTempNoteId} from '../src/types';
import {apiPreviewNote} from '../src/api/notes';
import {ApiError} from '../src/api/csrf';
import {
  createPopover,
  hidePopover,
  refreshActivePopover,
  showPopover,
  updatePopoverForActiveNote,
} from '../src/ui/popover';
import {isStylePopoverShown, showStylePopover} from '../src/ui/style-popover';

const ST: NoteState = {x: 0, y: 0, w: 10, h: 10, text: ''};

function hooks(): NotesStoreHooks {
  return {
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: vi.fn(),
    onNotesAdded: vi.fn(),
  };
}

function buttons(): HTMLButtonElement[] {
  return [
    ...document.querySelectorAll<HTMLButtonElement>(
      '#dmna-popover .dmna-popover-btn',
    ),
  ];
}

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  notes.clear();
  initNotesStore(hooks());
  setActiveNote(null);
});

describe('popover action buttons — native-style labels (Task 4.7)', () => {
  it('shows text labels in the existing order and keeps data-action', () => {
    expect(buttons().map(b => [b.dataset.action, b.textContent])).toEqual([
      ['confirm', 'Commit'],
      ['cancel', 'Cancel'],
      ['delete', 'Delete'],
      ['history', 'History'],
    ]);
  });

  it('accessible name and tooltip match the visible label', () => {
    for (const b of buttons()) {
      expect(b.getAttribute('aria-label')).toBe(b.textContent);
      expect(b.title).not.toBe('');
    }
  });

  it('a soft-deleted new box disables everything incl. History', () => {
    const id = asTempNoteId('temp-pop-1');
    notes.set(id, {
      current: {...ST},
      initialState: {...ST},
      confirmedState: {...ST},
      isDeleted: true,
      isServerNote: false,
      everConfirmed: true,
      domElement: null,
    });
    setActiveNote(id);
    updatePopoverForActiveNote();
    expect(buttons().map(b => b.disabled)).toEqual([true, true, true, true]);
  });

  it('a soft-deleted server note keeps History enabled', () => {
    const id = asServerNoteId('55');
    notes.set(id, {
      current: {...ST},
      initialState: {...ST},
      confirmedState: {...ST},
      isDeleted: true,
      isServerNote: true,
      everConfirmed: false,
      domElement: null,
    });
    setActiveNote(id);
    updatePopoverForActiveNote();
    expect(buttons().map(b => b.disabled)).toEqual([true, true, true, false]);
  });
});

describe('character counter (Task 4.5 follow-up)', () => {
  function counter(): HTMLElement {
    return document.querySelector('#dmna-popover-header .dmna-popover-count')!;
  }

  function type(text: string): void {
    const ta = document.getElementById(
      'dmna-popover-input',
    ) as HTMLTextAreaElement;
    ta.value = text;
    ta.dispatchEvent(new Event('input', {bubbles: true}));
  }

  it('sits in the header, left of "view help"', () => {
    const el = counter();
    expect(el).not.toBeNull();
    expect(el.nextElementSibling?.id).toBe('dmna-popover-help-link');
  });

  it('shows the server-side length against 5000 and updates on input', () => {
    const id = asTempNoteId('temp-count-1');
    notes.set(id, {
      current: {...ST, text: 'abc'},
      initialState: {...ST},
      confirmedState: {...ST},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });
    setActiveNote(id);
    showPopover(id);
    expect(counter().textContent).toBe('3 / 5000');

    type('line one\nline two');
    expect(counter().textContent).toBe('18 / 5000');
    expect(counter().classList.contains('is-over')).toBe(false);

    type('x'.repeat(5001));
    expect(counter().textContent).toBe('5001 / 5000');
    expect(counter().classList.contains('is-over')).toBe(true);
  });
});

describe('Preview request', () => {
  function openWith(text: string): ReturnType<typeof asTempNoteId> {
    const id = asTempNoteId('temp-preview-1');
    notes.set(id, {
      current: {x: 10, y: 20, w: 30, h: 40, text: 'stale'},
      initialState: {...ST},
      confirmedState: {...ST},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });
    setActiveNote(id);
    showPopover(id);
    const ta = document.getElementById(
      'dmna-popover-input',
    ) as HTMLTextAreaElement;
    ta.value = text;
    return id;
  }

  const toggle = () =>
    document.getElementById('dmna-popover-mode-toggle') as HTMLButtonElement;

  it("sends the active note's geometry with the typed text", async () => {
    vi.mocked(apiPreviewNote).mockResolvedValueOnce({
      sanitized_body: '<b>hi</b>',
    } as Awaited<ReturnType<typeof apiPreviewNote>>);
    openWith('<b>hi</b>');

    toggle().click();
    await vi.waitFor(() => expect(toggle().disabled).toBe(false));

    expect(apiPreviewNote).toHaveBeenLastCalledWith({
      x: 10,
      y: 20,
      w: 30,
      h: 40,
      text: '<b>hi</b>',
    });
    toggle().click();
  });

  it("a refused preview shows the server's reason", async () => {
    vi.mocked(apiPreviewNote).mockRejectedValueOnce(
      new ApiError(
        'HTTP 422 — Note must be inside the image',
        'http',
        422,
        'Note must be inside the image',
      ),
    );
    openWith('x');

    toggle().click();
    await vi.waitFor(() => expect(toggle().disabled).toBe(false));

    expect(document.getElementById('dmna-toast')!.textContent).toContain(
      'Note must be inside the image',
    );
  });
});

describe('over the 5000 limit, Commit is off', () => {
  const commit = () =>
    document.querySelector<HTMLButtonElement>(
      '#dmna-popover .dmna-popover-btn[data-action="confirm"]',
    )!;
  const textarea = () =>
    document.getElementById('dmna-popover-input') as HTMLTextAreaElement;

  function type(text: string): void {
    textarea().value = text;
    textarea().dispatchEvent(new Event('input', {bubbles: true}));
  }

  function open(id: ReturnType<typeof asTempNoteId>, text: string): void {
    notes.set(id, {
      current: {...ST, text},
      initialState: {...ST},
      confirmedState: {...ST},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });
    setActiveNote(id);
    showPopover(id);
    updatePopoverForActiveNote();
  }

  it('typing past the limit disables Commit; trimming re-enables it', () => {
    open(asTempNoteId('temp-over-1'), 'ok');
    expect(commit().disabled).toBe(false);

    type('x'.repeat(5001));
    expect(commit().disabled).toBe(true);
    expect(commit().title).toMatch(/5000/);

    type('x'.repeat(5000));
    expect(commit().disabled).toBe(false);
    expect(commit().title).not.toMatch(/5000/);
  });

  it('a note opened already over the limit starts with Commit off', () => {
    open(asTempNoteId('temp-over-2'), 'x'.repeat(5001));
    expect(commit().disabled).toBe(true);
  });

  it('Ctrl+Enter does not commit past the limit', () => {
    const id = asTempNoteId('temp-over-3');
    open(id, 'ok');
    type('x'.repeat(5001));
    textarea().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(getActiveNoteId()).toBe(id);
    expect(notes.get(id)!.confirmedState.text).toBe('');
  });
});

describe('undo button icon', () => {
  it("draws an arrow that ends pointing left (9 o'clock), not the ↶ glyph", () => {
    const btn = document.getElementById('dmna-popover-undo')!;
    expect(btn.textContent).not.toContain('↶');
    const svg = btn.querySelector('svg.dmna-undo-icon');
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('aria-hidden')).toBe('true');
    expect(btn.getAttribute('aria-label')).toBe(
      'Undo last change to this note',
    );
  });
});

describe('touch-zone button icon (distinct from Preview)', () => {
  it('draws a dashed box with a small eye, not the 👁 glyph', () => {
    const btn = document.getElementById('dmna-popover-eye')!;
    expect(btn.textContent).not.toContain('👁');
    const svg = btn.querySelector('svg.dmna-zone-icon');
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('aria-hidden')).toBe('true');
    expect(svg!.querySelector('[stroke-dasharray]')).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBe(
      'Show touch zones (press and hold)',
    );
  });
});

describe('Aa only opens for a selection that can be styled', () => {
  const TEXT = '<span style="color: red"><b>bold</b></span> tail';
  const id = asTempNoteId('temp-style-1');

  const input = (): HTMLTextAreaElement =>
    document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
  const aa = (): HTMLButtonElement =>
    document.getElementById('dmna-popover-style-toggle') as HTMLButtonElement;
  const overlay = (): HTMLElement =>
    document.getElementById('dmna-popover-highlight')!;

  function select(start: number, end: number): void {
    input().focus();
    input().setSelectionRange(start, end);
    document.dispatchEvent(new Event('selectionchange'));
  }

  function press(type: string): void {
    aa().dispatchEvent(
      new PointerEvent(type, {pointerId: 1, bubbles: true, cancelable: true}),
    );
  }

  /** "bold": inside the <b>. */
  const selectText = (): void =>
    select(TEXT.indexOf('bold'), TEXT.indexOf('bold') + 4);
  /** From inside the span's attributes to the middle of "bold". */
  const selectAcrossTag = (): void => select(8, TEXT.indexOf('bold') + 2);

  beforeEach(() => {
    vi.useFakeTimers();
    notes.set(id, {
      current: {...ST, text: TEXT},
      initialState: {...ST, text: TEXT},
      confirmedState: {...ST, text: TEXT},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: true,
      domElement: null,
    });
    setActiveNote(id);
    showPopover(id);
  });

  afterEach(() => {
    hidePopover();
    vi.useRealTimers();
  });

  const toastText = (): string =>
    document.querySelector('#dmna-toast.show .dmna-toast-msg')?.textContent ??
    '';
  const clearToast = (): void => {
    const t = document.getElementById('dmna-toast');
    if (t) {
      t.className = '';
    }
  };

  it('looks off with no selection, and says why when pressed', () => {
    clearToast();
    select(3, 3);
    expect(aa().disabled).toBe(false);
    expect(aa().classList.contains('is-empty')).toBe(true);
    expect(aa().classList.contains('is-blocked')).toBe(false);
    expect(aa().getAttribute('aria-disabled')).toBe('true');

    aa().click();
    expect(isStylePopoverShown()).toBe(false);
    expect(toastText()).toBe('Select the text to style first');
    expect(overlay().classList.contains('is-shown')).toBe(false);
  });

  it('pressing the blocked button also says what to select', () => {
    clearToast();
    selectAcrossTag();
    press('pointerdown');
    expect(toastText()).toBe('Select only the note text, not part of a tag');

    // The click that ends the press does not repeat the message.
    clearToast();
    press('pointerup');
    aa().click();
    expect(toastText()).toBe('');
    expect(isStylePopoverShown()).toBe(false);
  });

  it('a keyboard press on the blocked button gets the message too', () => {
    clearToast();
    selectAcrossTag();
    aa().click();
    expect(toastText()).toBe('Select only the note text, not part of a tag');
  });

  it('a good selection opens the styles without a message', () => {
    clearToast();
    selectText();
    press('pointerdown');
    press('pointerup');
    aa().click();
    expect(isStylePopoverShown()).toBe(true);
    expect(toastText()).toBe('');
    expect(aa().classList.contains('is-empty')).toBe(false);
  });

  it('is really off for a deleted note', () => {
    notes.get(id)!.isDeleted = true;
    updatePopoverForActiveNote();
    expect(aa().disabled).toBe(true);

    notes.get(id)!.isDeleted = false;
    updatePopoverForActiveNote();
    expect(aa().disabled).toBe(false);
  });

  it('is on for text between the tags', () => {
    selectText();
    expect(aa().disabled).toBe(false);
    expect(aa().classList.contains('is-blocked')).toBe(false);
    expect(aa().hasAttribute('aria-disabled')).toBe(false);

    aa().click();
    expect(isStylePopoverShown()).toBe(true);
  });

  it('is blocked, not disabled, for a selection that cuts into a tag', () => {
    selectAcrossTag();
    expect(aa().disabled).toBe(false);
    expect(aa().classList.contains('is-blocked')).toBe(true);
    expect(aa().getAttribute('aria-disabled')).toBe('true');

    aa().click();
    expect(isStylePopoverShown()).toBe(false);
  });

  it('closes the open style popover when the selection stops being stylable', () => {
    selectText();
    aa().click();
    expect(isStylePopoverShown()).toBe(true);

    selectAcrossTag();
    expect(isStylePopoverShown()).toBe(false);
  });

  it('pressing the blocked button marks the rendered text', () => {
    selectAcrossTag();
    press('pointerdown');

    expect(overlay().classList.contains('is-shown')).toBe(true);
    expect(
      [...overlay().querySelectorAll('.dmna-text-mark')].map(
        m => m.textContent,
      ),
    ).toEqual(['bold', ' tail']);
    // The mirror carries the whole text so the marks line up with it.
    expect(overlay().textContent!.startsWith(TEXT)).toBe(true);
  });

  it('leaves runs of only line breaks or spaces unmarked', () => {
    const text = 'one<br>\n<b>two</b>\n';
    input().value = text;
    select(2, 6);
    press('pointerdown');
    expect(
      [...overlay().querySelectorAll('.dmna-text-mark')].map(
        m => m.textContent,
      ),
    ).toEqual(['one', 'two']);
    expect(overlay().textContent!.startsWith(text)).toBe(true);
  });

  it('releasing takes the marks away, after a tap-length minimum', () => {
    selectAcrossTag();
    press('pointerdown');
    vi.advanceTimersByTime(50);
    press('pointerup');
    expect(overlay().classList.contains('is-shown')).toBe(true);

    vi.advanceTimersByTime(2000);
    expect(overlay().classList.contains('is-shown')).toBe(false);
  });

  it('a long press hides the marks as soon as it is released', () => {
    selectAcrossTag();
    press('pointerdown');
    vi.advanceTimersByTime(3000);
    expect(overlay().classList.contains('is-shown')).toBe(true);

    press('pointerup');
    expect(overlay().classList.contains('is-shown')).toBe(false);
  });

  it('pressing the working button marks nothing', () => {
    selectText();
    press('pointerdown');
    expect(overlay().classList.contains('is-shown')).toBe(false);
  });

  it('typing drops the marks at once', () => {
    selectAcrossTag();
    press('pointerdown');
    input().dispatchEvent(new Event('input', {bubbles: true}));
    expect(overlay().classList.contains('is-shown')).toBe(false);
  });

  it('an undo that replaces the text drops the marks and resets Aa', () => {
    selectAcrossTag();
    press('pointerdown');
    expect(overlay().classList.contains('is-shown')).toBe(true);

    notes.get(id)!.current = {...ST, text: 'plain'};
    refreshActivePopover();

    expect(input().value).toBe('plain');
    expect(overlay().classList.contains('is-shown')).toBe(false);
    expect(aa().classList.contains('is-blocked')).toBe(
      input().selectionStart !== input().selectionEnd,
    );
    expect(aa().classList.contains('is-empty')).toBe(
      input().selectionStart === input().selectionEnd,
    );
  });

  it('only the primary button marks the text', () => {
    selectAcrossTag();
    aa().dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        button: 2,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(overlay().classList.contains('is-shown')).toBe(false);
  });

  it('losing the pointer takes the marks away like a release', () => {
    selectAcrossTag();
    press('pointerdown');
    vi.advanceTimersByTime(3000);
    press('lostpointercapture');
    expect(overlay().classList.contains('is-shown')).toBe(false);
  });

  it('stays closed in Preview too', async () => {
    vi.useRealTimers();
    vi.mocked(apiPreviewNote).mockResolvedValueOnce({
      sanitized_body: '<b>bold</b> tail',
    } as Awaited<ReturnType<typeof apiPreviewNote>>);
    selectAcrossTag();
    const mode = document.getElementById(
      'dmna-popover-mode-toggle',
    ) as HTMLButtonElement;
    mode.click();
    await vi.waitFor(() => expect(mode.textContent).toBe('✎ Edit'));

    clearToast();
    aa().click();
    expect(isStylePopoverShown()).toBe(false);
    // The textarea is hidden in Preview: nothing to point at.
    expect(toastText()).toBe('');
    mode.click();
  });

  it('the style popover does not show for a selection it would close on', () => {
    select(3, 3);
    showStylePopover();
    expect(isStylePopoverShown()).toBe(false);
    expect(
      document.getElementById('dmna-style-popover')!.classList.contains('show'),
    ).toBe(false);
  });

  it('the marks are built without parsing the note as HTML', () => {
    const text = '<img src=x onerror=alert(1)>plain';
    input().value = text;
    select(2, 6);
    press('pointerdown');
    expect(overlay().querySelector('img')).toBeNull();
    expect(overlay().textContent!.startsWith(text)).toBe(true);
  });
});
