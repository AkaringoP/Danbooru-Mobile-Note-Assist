/**
 * Unit tests for src/ui/popover-preview.ts — the note popover's
 * 👁 Preview / ✎ Edit toggle and its sanitized-HTML view (Task 7.31,
 * moved out of ui/popover). The module is driven on its own: a textarea
 * of the test's, the server and the store mocked.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

vi.mock('../src/api/notes', () => ({
  apiPreviewNote: vi.fn(),
}));
vi.mock('../src/ui/toast', () => ({
  showToast: vi.fn(),
}));
vi.mock('../src/ui/text-highlight', () => ({
  clearTextHighlight: vi.fn(),
}));
vi.mock('../src/state/notes-store', () => ({
  getActiveNoteId: vi.fn(() => '1'),
  notes: new Map([
    ['1', {current: {x: 1, y: 2, w: 30, h: 40, text: 'stored'}}],
  ]),
}));

import {apiPreviewNote} from '../src/api/notes';
import {getActiveNoteId} from '../src/state/notes-store';
import {clearTextHighlight} from '../src/ui/text-highlight';
import {showToast} from '../src/ui/toast';
import type {NoteId} from '../src/types';
import type {Mock} from 'vitest';

type PreviewModule = typeof import('../src/ui/popover-preview');

let mod: PreviewModule;
let input: HTMLTextAreaElement;
let toggle: HTMLButtonElement;
let preview: HTMLElement;
let modeChanged: Mock<() => void>;

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
} {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
}

const settle = () => new Promise(r => setTimeout(r, 0));

beforeEach(async () => {
  vi.resetModules();
  vi.mocked(apiPreviewNote).mockReset();
  vi.mocked(showToast).mockClear();
  vi.mocked(clearTextHighlight).mockClear();
  vi.mocked(getActiveNoteId).mockReturnValue('1' as NoteId);
  mod = await import('../src/ui/popover-preview');
  input = document.createElement('textarea');
  input.value = 'typed';
  modeChanged = vi.fn<() => void>();
  const parts = mod.createPreviewParts(input, modeChanged);
  toggle = parts.toggle;
  preview = parts.preview;
  document.body.append(toggle, input, preview);
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('before it is built', () => {
  it('reset does nothing and Edit is the mode', async () => {
    vi.resetModules();
    const fresh: PreviewModule = await import('../src/ui/popover-preview');
    expect(() => fresh.resetPreviewMode()).not.toThrow();
    expect(fresh.getIsPreviewMode()).toBe(false);
  });
});

describe('the parts', () => {
  it('start in Edit: toggle says Preview, the view is hidden', () => {
    expect(toggle.id).toBe('dmna-popover-mode-toggle');
    expect(toggle.textContent).toBe('👁 Preview');
    expect(preview.id).toBe('dmna-popover-preview');
    expect(preview.style.display).toBe('none');
    expect(mod.getIsPreviewMode()).toBe(false);
  });
});

describe('Edit → Preview', () => {
  it('asks with the note and the typed text, then shows the answer', async () => {
    const answer = deferred<{sanitized_body: unknown}>();
    vi.mocked(apiPreviewNote).mockReturnValue(
      answer.promise as ReturnType<typeof apiPreviewNote>,
    );
    toggle.click();
    expect(toggle.disabled).toBe(true);
    expect(toggle.textContent).toBe('…');
    expect(apiPreviewNote).toHaveBeenCalledWith({
      x: 1,
      y: 2,
      w: 30,
      h: 40,
      text: 'typed',
    });
    answer.resolve({sanitized_body: '<b>typed</b>'});
    await settle();
    expect(preview.innerHTML).toBe('<b>typed</b>');
    expect(preview.style.display).toBe('block');
    expect(input.style.display).toBe('none');
    expect(toggle.textContent).toBe('✎ Edit');
    expect(toggle.disabled).toBe(false);
    expect(mod.getIsPreviewMode()).toBe(true);
    expect(clearTextHighlight).toHaveBeenCalled();
    expect(modeChanged).toHaveBeenCalledTimes(1);
  });

  it('a press in Preview goes back to Edit without asking', async () => {
    vi.mocked(apiPreviewNote).mockResolvedValue({sanitized_body: 'x'});
    toggle.click();
    await settle();
    toggle.click();
    expect(apiPreviewNote).toHaveBeenCalledTimes(1);
    expect(mod.getIsPreviewMode()).toBe(false);
    expect(preview.innerHTML).toBe('');
    expect(preview.style.display).toBe('none');
    expect(input.style.display).toBe('');
    expect(toggle.textContent).toBe('👁 Preview');
    expect(modeChanged).toHaveBeenCalledTimes(2);
  });
});

describe('a preview that fails stays in Edit', () => {
  it('no active note', async () => {
    vi.mocked(getActiveNoteId).mockReturnValue(null);
    toggle.click();
    await settle();
    expect(apiPreviewNote).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      '⚠️ Preview failed',
      'error',
      expect.any(Error),
    );
    expect(mod.getIsPreviewMode()).toBe(false);
    expect(toggle.textContent).toBe('👁 Preview');
    expect(toggle.disabled).toBe(false);
    expect(modeChanged).not.toHaveBeenCalled();
  });

  it("the server's reason is in the toast", async () => {
    // The copy the module under test sees (the registry was reset).
    const {ApiError} = await import('../src/api/csrf');
    vi.mocked(apiPreviewNote).mockRejectedValue(
      new ApiError('422', 'http', 422, 'Body is too long'),
    );
    toggle.click();
    await settle();
    expect(showToast).toHaveBeenCalledWith(
      '⚠️ Preview failed — Body is too long',
      'error',
      expect.any(ApiError),
    );
  });

  it('an answer without a string body is never put in the page', async () => {
    vi.mocked(apiPreviewNote).mockResolvedValue({
      sanitized_body: {html: '<img>'},
    } as unknown as Awaited<ReturnType<typeof apiPreviewNote>>);
    toggle.click();
    await settle();
    expect(preview.innerHTML).toBe('');
    expect(preview.style.display).toBe('none');
    expect(showToast).toHaveBeenCalledWith(
      '⚠️ Preview failed',
      'error',
      expect.any(Error),
    );
  });
});

describe('reset drops an answer on its way', () => {
  it('a late answer leaves the popover in Edit', async () => {
    const answer = deferred<{sanitized_body: string}>();
    vi.mocked(apiPreviewNote).mockReturnValue(answer.promise);
    toggle.click();
    mod.resetPreviewMode();
    expect(toggle.disabled).toBe(false);
    expect(toggle.textContent).toBe('👁 Preview');
    answer.resolve({sanitized_body: '<i>late</i>'});
    await settle();
    expect(preview.innerHTML).toBe('');
    expect(mod.getIsPreviewMode()).toBe(false);
    expect(toggle.textContent).toBe('👁 Preview');
  });

  it('a late failure says nothing', async () => {
    const answer = deferred<{sanitized_body: string}>();
    vi.mocked(apiPreviewNote).mockReturnValue(answer.promise);
    toggle.click();
    mod.resetPreviewMode();
    answer.reject(new Error('network'));
    await settle();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a newer request is not unlocked by the older one ending', async () => {
    const first = deferred<{sanitized_body: string}>();
    const second = deferred<{sanitized_body: string}>();
    vi.mocked(apiPreviewNote)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    toggle.click();
    mod.resetPreviewMode();
    toggle.click();
    first.resolve({sanitized_body: 'old'});
    await settle();
    expect(toggle.disabled).toBe(true);
    expect(toggle.textContent).toBe('…');
    second.resolve({sanitized_body: 'new'});
    await settle();
    expect(preview.innerHTML).toBe('new');
    expect(toggle.disabled).toBe(false);
  });

  it('reset in Preview goes back to Edit', async () => {
    vi.mocked(apiPreviewNote).mockResolvedValue({sanitized_body: 'x'});
    toggle.click();
    await settle();
    mod.resetPreviewMode();
    expect(mod.getIsPreviewMode()).toBe(false);
    expect(preview.style.display).toBe('none');
  });
});
