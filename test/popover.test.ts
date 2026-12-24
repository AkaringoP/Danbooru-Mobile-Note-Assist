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
vi.mock('../src/ui/embed-preview', () => ({
  flushPreviewRequest: vi.fn(),
  setPreviewOriginal: vi.fn(),
}));

import {restorePointer, stubPointer} from './pointer-media';
import {
  NotesStoreHooks,
  getActiveNoteId,
  initNotesStore,
  notes,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {NoteState, asServerNoteId, asTempNoteId} from '../src/types';
import {apiPreviewNote} from '../src/api/notes';
import {ApiError} from '../src/api/csrf';
import {setView} from '../src/state/post-embed';
import {setPreviewOriginal} from '../src/ui/embed-preview';
import {
  createPopover,
  focusActiveNoteInput,
  hidePopover,
  refreshActivePopover,
  showPopover,
  updatePopoverForActiveNote,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {isFontListShown} from '../src/ui/style-font-list';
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

afterEach(() => {
  restorePointer();
});

beforeEach(() => {
  stubPointer('touch');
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

  it('drops an answer that comes after the popover closed and opened again', async () => {
    let answer: (v: {sanitized_body: string}) => void = () => {};
    vi.mocked(apiPreviewNote).mockReturnValueOnce(
      new Promise(resolve => (answer = resolve)) as ReturnType<
        typeof apiPreviewNote
      >,
    );
    const id = openWith('<b>old</b>');
    toggle().click();
    expect(toggle().disabled).toBe(true);

    hidePopover();
    showPopover(id);
    answer({sanitized_body: '<b>old</b>'});
    await new Promise(r => setTimeout(r, 0));

    const preview = document.getElementById('dmna-popover-preview')!;
    const input = document.getElementById('dmna-popover-input')!;
    expect(preview.innerHTML).toBe('');
    expect(preview.style.display).not.toBe('block');
    expect(input.style.display).not.toBe('none');
    expect(toggle().textContent).toBe('👁 Preview');
    expect(toggle().disabled).toBe(false);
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
  /**
   * From the middle of "bold" to the middle of "tail": the closing tags
   * sit between two pieces of text, so no trimming makes it stylable.
   */
  const selectAcrossTag = (): void =>
    select(TEXT.indexOf('bold') + 2, TEXT.indexOf('tail') + 2);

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

  // v6.0.1: tags that hang off the ends of the selection are left out.
  it('leaves out the tags hanging off the ends of the selection', () => {
    clearToast();
    // From inside the span's attributes to the end of "bold</b>": the
    // cut span tag goes, the whole <b> pair stays.
    select(8, TEXT.indexOf('</span>'));
    expect(aa().classList.contains('is-blocked')).toBe(false);
    aa().click();
    expect(isStylePopoverShown()).toBe(true);
    expect(toastText()).toBe('');
    expect(
      input().value.slice(input().selectionStart, input().selectionEnd),
    ).toBe('<b>bold</b>');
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
    // "e<br>\n<b>t": the <b> sits between two pieces of text.
    select(2, text.indexOf('two') + 1);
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

describe('the Font control draws each font in its list', () => {
  const id = asTempNoteId('temp-font-1');
  const input = (): HTMLTextAreaElement =>
    document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
  const trigger = (): HTMLButtonElement =>
    document.querySelector<HTMLButtonElement>('.dmna-font-trigger')!;
  const list = (): HTMLElement =>
    document.querySelector<HTMLElement>('.dmna-font-list')!;
  const row = (value: string): HTMLButtonElement =>
    [...list().querySelectorAll<HTMLButtonElement>('.dmna-font-option')].find(
      r => r.dataset.value === value,
    )!;

  function select(start: number, end: number): void {
    input().focus();
    input().setSelectionRange(start, end);
    document.dispatchEvent(new Event('selectionchange'));
  }

  function setText(text: string): void {
    input().value = text;
    input().dispatchEvent(new Event('input', {bubbles: true}));
  }

  beforeEach(() => {
    const st = {...ST, text: 'hello world'};
    notes.set(id, {
      current: {...st},
      initialState: {...st},
      confirmedState: {...st},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: true,
      domElement: null,
    });
    setActiveNote(id);
    showPopover(id);
    select(0, 5);
    showStylePopover();
  });

  afterEach(() => {
    hidePopover();
  });

  it('is a button, not a select, with every row in its own font', () => {
    expect(document.querySelector('select[data-control="font"]')).toBeNull();
    expect(trigger().textContent).toBe('Default');
    expect(list().hidden).toBe(true);

    trigger().click();
    expect(isFontListShown()).toBe(true);
    expect(list().hidden).toBe(false);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    const rows = [...list().querySelectorAll<HTMLElement>('.dmna-font-option')];
    expect(rows).toHaveLength(13);
    expect(rows[0].style.fontFamily).toBe('');
    expect(row('comic').style.fontFamily).toBe('comic');
    expect(row("'formal serif'").style.fontFamily).toBe('"formal serif"');
    expect(row('').getAttribute('aria-selected')).toBe('true');
  });

  it('a row sets the font of the selection and the button shows it', () => {
    trigger().click();
    row('comic').click();
    expect(input().value).toContain('font-family: comic');
    expect(isFontListShown()).toBe(false);
    expect(isStylePopoverShown()).toBe(true);
    expect(trigger().textContent).toBe('comic');
    expect(trigger().style.fontFamily).toBe('comic');
    trigger().click();
    expect(row('comic').getAttribute('aria-selected')).toBe('true');
    expect(row('').getAttribute('aria-selected')).toBe('false');
  });

  it('writes a two-word font in single quotes and lights it (Task 7.6)', () => {
    trigger().click();
    row("'slab sans'").click();
    expect(input().value).toBe(
      '<span style="font-family: \'slab sans\'">hello</span> world',
    );
    expect(trigger().textContent).toBe('slab sans');
    // Changed again: the same span, its tag whole.
    trigger().click();
    row("'formal cursive'").click();
    expect(input().value).toBe(
      '<span style="font-family: \'formal cursive\'">hello</span> world',
    );
  });

  it('lights a two-word font however it is quoted (Task 7.6)', () => {
    for (const written of [
      'font-family: &quot;slab serif&quot;',
      "font-family: 'slab serif'",
      'font-family: slab serif',
    ]) {
      setText(`<span style="${written}">hello</span> world`);
      select(0, input().value.indexOf(' world'));
      expect(trigger().textContent).toBe('slab serif');
    }
  });

  it('changes the font of a selection that takes in its span (Task 7.6)', () => {
    trigger().click();
    row('comic').click();
    for (const font of ['hand', 'print']) {
      select(0, input().value.indexOf(' world'));
      trigger().click();
      row(font).click();
    }
    expect(input().value).toBe(
      '<span style="font-family: print">hello</span> world',
    );
  });

  it('a wider selection takes the font from the spans inside it (Task 7.6)', () => {
    trigger().click();
    row('comic').click();
    select(0, input().value.length);
    trigger().click();
    row('hand').click();
    expect(input().value).toBe(
      '<span style="font-family: hand">hello world</span>',
    );
    // Default takes it out of the whole selection the same way.
    setText('a <span style="font-family: comic; color: red">b</span> c');
    select(0, input().value.length);
    trigger().click();
    row('').click();
    expect(input().value).toBe('a <span style="color: red">b</span> c');
  });

  it('pressing a row or the button keeps the focus in the textarea', () => {
    for (const el of [trigger(), row('mono')]) {
      const down = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    }
  });

  it('Esc closes the list and leaves the note open', () => {
    trigger().click();
    document.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}),
    );
    expect(isFontListShown()).toBe(false);
    expect(isStylePopoverShown()).toBe(true);
    expect(getActiveNoteId()).toBe(id);
  });

  it('a press outside closes it, one on the list does not', () => {
    trigger().click();
    row('mono').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    expect(isFontListShown()).toBe(true);
    document.body.dispatchEvent(
      new PointerEvent('pointerdown', {bubbles: true}),
    );
    expect(isFontListShown()).toBe(false);
  });

  it('closes, and the button is off, when the selection goes', () => {
    trigger().click();
    select(3, 3);
    expect(isFontListShown()).toBe(false);
    expect(trigger().disabled).toBe(true);
  });
});

describe('style tags never stack (Task 7.6)', () => {
  const id = asTempNoteId('temp-tags-1');
  const input = (): HTMLTextAreaElement =>
    document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
  const tagButton = (tag: string): HTMLButtonElement =>
    document.querySelector<HTMLButtonElement>(
      `#dmna-style-popover .dmna-style-btn[data-tag="${tag}"]`,
    )!;

  function select(start: number, end: number): void {
    input().focus();
    input().setSelectionRange(start, end);
    document.dispatchEvent(new Event('selectionchange'));
  }
  function setText(text: string): void {
    input().value = text;
    input().dispatchEvent(new Event('input', {bubbles: true}));
  }
  function selectAll(): void {
    select(0, input().value.length);
  }

  beforeEach(() => {
    const st = {...ST, text: 'hello world'};
    notes.set(id, {
      current: {...st},
      initialState: {...st},
      confirmedState: {...st},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: true,
      domElement: null,
    });
    setActiveNote(id);
    showPopover(id);
    select(0, 5);
    showStylePopover();
  });

  afterEach(() => {
    hidePopover();
  });

  it.each(['b', 'i', 'u', 's', 'sub', 'sup', 'tn', 'code'])(
    '<%s> selected with its tags is on, and a press takes it off',
    tag => {
      setText(`<${tag}>hello world</${tag}>`);
      selectAll();
      expect(tagButton(tag).classList.contains('is-active')).toBe(true);
      tagButton(tag).click();
      expect(input().value).toBe('hello world');
    },
  );

  it('a wider selection takes the same tag out from inside before wrapping', () => {
    setText('<sub>hello</sub> world');
    selectAll();
    expect(tagButton('sub').classList.contains('is-active')).toBe(false);
    tagButton('sub').click();
    expect(input().value).toBe('<sub>hello world</sub>');
  });

  it('off takes the same tag out from inside too', () => {
    setText('<b>a <b>b</b> c</b>');
    select(3, input().value.length - 4);
    expect(tagButton('b').classList.contains('is-active')).toBe(true);
    tagButton('b').click();
    expect(input().value).toBe('a b c');
  });

  it('a ruby selected with its tags is on, and a press takes it off', () => {
    setText('<ruby>漢字<rt>かんじ</rt></ruby>');
    selectAll();
    expect(tagButton('ruby').classList.contains('is-active')).toBe(true);
    tagButton('ruby').click();
    expect(input().value).toBe('漢字');
  });

  it('one press is one undo step', () => {
    setText('<sub>hello</sub> world');
    selectAll();
    tagButton('sub').click();
    expect(input().value).toBe('<sub>hello world</sub>');
    popoverUndo(id);
    expect(notes.get(id)!.current.text).toBe('<sub>hello</sub> world');
  });
});

describe('Embed view: tabs instead of the header (Task 6.15)', () => {
  const A = asServerNoteId('71');
  const B = asServerNoteId('72');
  const root = (): HTMLElement => document.getElementById('dmna-popover')!;
  const input = (): HTMLTextAreaElement =>
    document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
  const orig = (): HTMLButtonElement =>
    document.getElementById('dmna-popover-orig') as HTMLButtonElement;
  const tap = (selector: string): void =>
    root().querySelector<HTMLElement>(selector)!.click();
  const ids = (parent: string): string[] =>
    [...root().querySelector(parent)!.children].map(c => c.id || c.className);

  function open(id: typeof A, view: 'note' | 'embed' = 'embed'): void {
    setView(view);
    setActiveNote(id);
    showPopover(id);
  }

  beforeEach(() => {
    for (const id of [A, B]) {
      notes.set(id, {
        current: {...ST, text: 'hello world'},
        initialState: {...ST, text: 'hello world'},
        confirmedState: {...ST, text: 'hello world'},
        isDeleted: false,
        isServerNote: true,
        everConfirmed: false,
        domElement: null,
      });
    }
    // Both tabs back on their first row, Box open.
    selectEmbedRow('text');
    selectEmbedRow('color');
    vi.mocked(setPreviewOriginal).mockClear();
  });

  afterEach(() => {
    hidePopover();
    setView('note');
  });

  it('the Edit view keeps its header: Preview, length, help', () => {
    open(A, 'note');
    expect(root().classList.contains('is-embed')).toBe(false);
    expect(ids('#dmna-popover-header')).toEqual([
      'dmna-popover-mode-toggle',
      'dmna-popover-count',
      'dmna-popover-help-link',
    ]);
    expect(root().querySelector('.dmna-popover-credit')!.children).toHaveLength(
      0,
    );
  });

  it('the Embed view moves help and the length to the credit line', () => {
    open(A);
    expect(root().classList.contains('is-embed')).toBe(true);
    expect(ids('#dmna-popover-embed-header')).toEqual([
      'dmna-tab-seg',
      'dmna-row-strip',
    ]);
    const credit = root().querySelector('.dmna-popover-credit')!;
    expect([...credit.children].map(c => c.className)).toEqual([
      'dmna-popover-help-link',
      'dmna-popover-count',
    ]);
    expect(credit.textContent).toMatch(/^view help11 \/ 5000\S+ v\d/);
    expect(ids('#dmna-popover-header')).toEqual(['dmna-popover-mode-toggle']);
  });

  it('going back to the Edit view puts both back, in the old order', () => {
    open(A);
    hidePopover();
    open(A, 'note');
    expect(ids('#dmna-popover-header')).toEqual([
      'dmna-popover-mode-toggle',
      'dmna-popover-count',
      'dmna-popover-help-link',
    ]);
    expect(root().querySelector('.dmna-popover-credit')!.children).toHaveLength(
      0,
    );
  });

  it('the length still counts in the Embed view', () => {
    open(A);
    expect(
      root().querySelector('.dmna-popover-credit .dmna-popover-count')!
        .textContent,
    ).toBe('11 / 5000');
  });

  it('has the row panes in the input row, next to the textarea', () => {
    expect(
      [
        ...root().querySelectorAll<HTMLElement>(
          '#dmna-popover-input-row > .dmna-embed-pane',
        ),
      ].map(p => p.dataset.row),
    ).toEqual([
      'color',
      'corners',
      'rotate',
      'order',
      'presets',
      'size',
      'shape',
      'align',
      'font',
      'shadow',
    ]);
  });

  it('opens the next note on the tab the last one was left on', () => {
    open(A);
    tap('.dmna-row-tab[data-row="size"]');
    hidePopover();
    open(B);
    expect(root().dataset.embedTab).toBe('text');
    expect(root().dataset.embedRow).toBe('size');
  });

  describe('the tag dim (v6.0.1)', () => {
    const dim = () => document.getElementById('dmna-popover-tagdim')!;
    const TAGGED =
      '<div class="note-box-attributes" style="background-color: #ffffff"></div>\n<b>hello</b> world';

    beforeEach(() => {
      notes.get(A)!.current.text = TAGGED;
    });

    it('lays a block over every tag of the text in the Embed view', () => {
      open(A);
      expect(dim().classList.contains('is-on')).toBe(true);
      expect(
        [...dim().querySelectorAll('.dmna-tag-dim')].map(e => e.textContent),
      ).toEqual([
        '<div class="note-box-attributes" style="background-color: #ffffff"></div>\n<b>',
        '</b>',
      ]);
      // The mirror holds the whole text, so it wraps like the textarea.
      expect(dim().textContent).toBe(TAGGED + '\u200b');
    });

    it('follows typing and a new note', () => {
      open(A);
      input().value = 'plain <i>x</i>';
      input().dispatchEvent(new Event('input', {bubbles: true}));
      expect(
        [...dim().querySelectorAll('.dmna-tag-dim')].map(e => e.textContent),
      ).toEqual(['<i>', '</i>']);
      hidePopover();
      notes.get(B)!.current.text = 'no tags';
      open(B);
      expect(dim().querySelectorAll('.dmna-tag-dim')).toHaveLength(0);
    });

    it('is in the Edit view too (v6.1), and goes with the popover', () => {
      open(A, 'note');
      expect(dim().classList.contains('is-on')).toBe(true);
      expect(
        [...dim().querySelectorAll('.dmna-tag-dim')].map(e => e.textContent),
      ).toHaveLength(2);
      hidePopover();
      expect(dim().classList.contains('is-on')).toBe(false);
      open(A);
      expect(dim().classList.contains('is-on')).toBe(true);
      hidePopover();
      expect(dim().classList.contains('is-on')).toBe(false);
      expect(dim().childNodes).toHaveLength(0);
    });
  });

  describe('focus', () => {
    it('a row without the textarea takes the focus off it', () => {
      open(A);
      tap('.dmna-tab-btn[data-tab="text"]');
      input().focus();
      tap('.dmna-row-tab[data-row="size"]');
      expect(document.activeElement).not.toBe(input());
    });

    it('back on the text row the focus returns if it was there', () => {
      open(A);
      tap('.dmna-tab-btn[data-tab="text"]');
      input().focus();
      tap('.dmna-tab-btn[data-tab="box"]');
      tap('.dmna-row-tab[data-row="rotate"]');
      expect(document.activeElement).not.toBe(input());
      tap('.dmna-tab-btn[data-tab="text"]');
      expect(document.activeElement).toBe(input());
    });

    it('and stays away if it was not', () => {
      open(A);
      tap('.dmna-tab-btn[data-tab="text"]');
      tap('.dmna-tab-btn[data-tab="box"]');
      tap('.dmna-tab-btn[data-tab="text"]');
      expect(document.activeElement).not.toBe(input());
    });

    it('is not handed back to another note', () => {
      open(A);
      tap('.dmna-tab-btn[data-tab="text"]');
      input().focus();
      tap('.dmna-tab-btn[data-tab="box"]');
      hidePopover();
      open(B);
      tap('.dmna-tab-btn[data-tab="text"]');
      expect(document.activeElement).not.toBe(input());
    });

    describe('with a mouse (v6.0.1)', () => {
      const TAGGED =
        '<div class="note-box-attributes" style="background-color: #ffffff"></div>\n<b>hello</b> world';
      const at = TAGGED.indexOf('hello');
      const frame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

      beforeEach(() => {
        stubPointer('mouse');
        notes.get(A)!.current.text = TAGGED;
      });

      it('the text row comes up with the caret before the text', () => {
        open(A);
        tap('.dmna-tab-btn[data-tab="text"]');
        expect(document.activeElement).toBe(input());
        expect([input().selectionStart, input().selectionEnd]).toEqual([
          at,
          at,
        ]);
      });

      it('a note opened on the text row does too, after the press', async () => {
        selectEmbedRow('text');
        open(A);
        await frame();
        expect(document.activeElement).toBe(input());
        expect(input().selectionStart).toBe(at);
      });

      it('back in the row it left, the caret stays where it was', () => {
        open(A);
        tap('.dmna-tab-btn[data-tab="text"]');
        input().setSelectionRange(2, 5);
        tap('.dmna-tab-btn[data-tab="box"]');
        tap('.dmna-tab-btn[data-tab="text"]');
        expect(document.activeElement).toBe(input());
        expect([input().selectionStart, input().selectionEnd]).toEqual([2, 5]);
      });

      it('in the Edit view too (v6.1), after the press', async () => {
        open(A, 'note');
        await frame();
        expect(document.activeElement).toBe(input());
        expect([input().selectionStart, input().selectionEnd]).toEqual([
          at,
          at,
        ]);
      });
    });

    it('a touch screen keeps the keyboard down in the Edit view too', async () => {
      notes.get(A)!.current.text = '<b>hello</b>';
      open(A, 'note');
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
      expect(document.activeElement).not.toBe(input());
    });

    it('a touch screen keeps the keyboard down: no focus by itself', async () => {
      notes.get(A)!.current.text = '<b>hello</b>';
      selectEmbedRow('text');
      open(A);
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve()),
      );
      expect(document.activeElement).not.toBe(input());
    });

    it('a new box is not focused while its textarea is not shown', () => {
      open(A);
      focusActiveNoteInput(A);
      expect(document.activeElement).not.toBe(input());
      tap('.dmna-tab-btn[data-tab="text"]');
      focusActiveNoteInput(A);
      expect(document.activeElement).toBe(input());
    });
  });

  it('the Box tab closes the style popover', () => {
    open(A);
    tap('.dmna-tab-btn[data-tab="text"]');
    input().focus();
    input().setSelectionRange(0, 5);
    document.dispatchEvent(new Event('selectionchange'));
    showStylePopover();
    expect(isStylePopoverShown()).toBe(true);
    tap('.dmna-tab-btn[data-tab="box"]');
    expect(isStylePopoverShown()).toBe(false);
  });

  describe('original view (D17)', () => {
    it('the button turns it on for the selected note, and off again', () => {
      open(A);
      expect(orig().getAttribute('aria-pressed')).toBe('false');
      expect(orig().getAttribute('aria-label')).toBe('Show original');
      orig().click();
      expect(orig().getAttribute('aria-pressed')).toBe('true');
      expect(orig().classList.contains('is-on')).toBe(true);
      expect(setPreviewOriginal).toHaveBeenLastCalledWith(A);
      orig().click();
      expect(orig().getAttribute('aria-pressed')).toBe('false');
      expect(setPreviewOriginal).toHaveBeenLastCalledWith(null);
    });

    it('goes off when another note is selected', () => {
      open(A);
      orig().click();
      open(B);
      expect(orig().getAttribute('aria-pressed')).toBe('false');
      expect(setPreviewOriginal).toHaveBeenLastCalledWith(null);
    });

    it('goes off when the popover closes', () => {
      open(A);
      orig().click();
      hidePopover();
      expect(orig().getAttribute('aria-pressed')).toBe('false');
      expect(setPreviewOriginal).toHaveBeenLastCalledWith(null);
    });

    it('stays on while the same note is shown again', () => {
      open(A);
      orig().click();
      showPopover(A);
      refreshActivePopover();
      expect(orig().getAttribute('aria-pressed')).toBe('true');
      expect(setPreviewOriginal).toHaveBeenCalledTimes(1);
    });

    it('a press keeps the focus on the textarea', () => {
      const down = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      orig().dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    });
  });
});
