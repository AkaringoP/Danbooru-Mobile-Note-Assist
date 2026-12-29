/**
 * Branch tests for src/ui/tag-popover.ts that the flow tests don't
 * reach (Task 7.34): the post read without an embedded flag, a second
 * opening, placement without a visual viewport, the self-healed
 * translation_request, presses after the popover closed, and the keys.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostEditBase: vi.fn(),
}));
vi.mock('../src/ui/toast', () => ({showToast: vi.fn()}));
vi.mock('../src/ui/floating-button', () => ({
  getButtonMargins: vi.fn(() => ({marginX: 20, marginY: 80})),
}));

import {fetchPostEditBase} from '../src/api/posts';
import {
  getEmbedSwitch,
  resetPostEmbedForTest,
  setServerEmbedded,
} from '../src/state/post-embed';
import {ChangeSummary, TagDelta} from '../src/types';
import {
  MSG_NOTHING_TO_SUBMIT,
  showTagPopover,
  updateTagPopoverPosition,
} from '../src/ui/tag-popover';
import {showToast} from '../src/ui/toast';

const NEW_ONE: ChangeSummary = {
  created: 1,
  textEdited: 0,
  movedOnly: 0,
  deleted: 0,
  boxAdded: 0,
  tagsClosed: 0,
  embedWork: false,
};
const NOTHING: ChangeSummary = {...NEW_ONE, created: 0};

const pop = () => document.getElementById('dmna-tag-popover')!;
const isOpen = () => document.querySelector('#dmna-tag-popover.show') !== null;
const tagBtn = (tag: string) =>
  pop().querySelector<HTMLButtonElement>(
    `.dmna-tag-row[data-tag="${tag}"] .dmna-tag-switch-btn`,
  )!;
const tagRow = (tag: string) =>
  pop().querySelector<HTMLElement>(`.dmna-tag-row[data-tag="${tag}"]`)!;
const embedBtn = () =>
  pop().querySelector<HTMLButtonElement>(
    '.dmna-embed-switch-row .dmna-tag-switch-btn',
  )!;
const actionBtn = (action: 'submit' | 'cancel') =>
  pop().querySelector<HTMLButtonElement>(
    `.dmna-tag-popover-btn[data-action="${action}"]`,
  )!;

function key(init: KeyboardEventInit): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  document.body.dispatchEvent(e);
  return e;
}

async function open(
  summary: ChangeSummary,
  withTags: boolean,
  tagString = '',
): Promise<{p: Promise<TagDelta | null>}> {
  vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
    tagString,
    hasEmbeddedNotes: false,
  });
  const p = showTagPopover(summary, withTags);
  await vi.waitFor(() => expect(isOpen()).toBe(true));
  return {p};
}

beforeEach(() => {
  vi.mocked(fetchPostEditBase).mockReset();
  vi.mocked(showToast).mockReset();
  resetPostEmbedForTest();
});

afterEach(() => {
  if (isOpen()) {
    key({key: 'Escape'});
  }
});

describe('the post read', () => {
  it('without an embedded flag keeps the one the page had', async () => {
    setServerEmbedded(true);
    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: '',
    } as never);
    const p = showTagPopover(NEW_ONE, true);
    await vi.waitFor(() => expect(isOpen()).toBe(true));

    const section = pop().querySelector<HTMLElement>(
      '.dmna-tag-popover-embed',
    )!;
    expect(section.style.display).toBe('');
    expect(embedBtn().getAttribute('aria-checked')).toBe('true');
    actionBtn('submit').click();
    await expect(p).resolves.toEqual({
      tagsToAdd: [],
      tagsToRemove: [],
      baseTagString: '',
    });
  });
});

describe('a second opening', () => {
  it('cancels the first and keeps the second open', async () => {
    const {p: first} = await open(NEW_ONE, true);
    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: 'translated',
      hasEmbeddedNotes: false,
    });
    const second = showTagPopover(NEW_ONE, true);

    await expect(first).resolves.toBeNull();
    await vi.waitFor(() =>
      expect(tagRow('translated').classList.contains('is-on')).toBe(true),
    );
    expect(isOpen()).toBe(true);
    actionBtn('submit').click();
    await expect(second).resolves.toEqual({
      tagsToAdd: [],
      tagsToRemove: [],
      baseTagString: 'translated',
    });
  });
});

describe('placement', () => {
  it('before the popover exists, does nothing', async () => {
    vi.resetModules();
    const fresh = await import('../src/ui/tag-popover');
    expect(() => fresh.updateTagPopoverPosition()).not.toThrow();
  });

  function placed(): [number, number, number] {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(
      pop().style.transform,
    );
    expect(m).not.toBeNull();
    return [Number(m![1]), Number(m![2]), Number(m![3])];
  }

  it('sits left of the button, its bottom on the button bottom', async () => {
    const {p} = await open(NEW_ONE, true);
    Object.defineProperty(pop(), 'offsetHeight', {
      value: 200,
      configurable: true,
    });
    // Margins 20 / 80, button 40, gap 6, arrow 8, width 240.
    window.scrollTo(0, 0);
    updateTagPopoverPosition();
    const w = window.innerWidth;
    const h = window.innerHeight;
    expect(placed()).toEqual([w - 314, h - 280, 1]);

    Object.defineProperty(window, 'visualViewport', {
      value: {scale: 2, width: 400, height: 800, pageLeft: 10, pageTop: 30},
      configurable: true,
    });
    try {
      updateTagPopoverPosition();
      expect(placed()).toEqual([253, 690, 0.5]);
    } finally {
      delete (window as {visualViewport?: unknown}).visualViewport;
    }
    actionBtn('cancel').click();
    await p;
  });
});

describe('translation tags', () => {
  it('check_translation without translation_request turns it on, locked', async () => {
    const {p} = await open(NEW_ONE, true, '1girl check_translation');
    expect(tagRow('translation_request').classList.contains('is-on')).toBe(
      true,
    );
    expect(tagBtn('translation_request').disabled).toBe(true);
    actionBtn('submit').click();
    await expect(p).resolves.toEqual({
      tagsToAdd: ['translation_request'],
      tagsToRemove: [],
      baseTagString: '1girl check_translation',
    });
  });

  it('partially_translated heals it too', async () => {
    const {p} = await open(NEW_ONE, true, 'partially_translated');
    expect(tagRow('translation_request').classList.contains('is-on')).toBe(
      true,
    );
    actionBtn('cancel').click();
    await p;
  });

  it('a press on a locked switch changes nothing', async () => {
    const {p} = await open(
      NEW_ONE,
      true,
      'check_translation translation_request',
    );
    tagBtn('translation_request').dispatchEvent(
      new MouseEvent('click', {bubbles: true, cancelable: true}),
    );
    expect(tagRow('translation_request').classList.contains('is-on')).toBe(
      true,
    );
    actionBtn('submit').click();
    await expect(p).resolves.toMatchObject({tagsToAdd: [], tagsToRemove: []});
  });
});

describe('after it closed', () => {
  it('a tag switch, the Embed switch and the buttons do nothing', async () => {
    const {p} = await open(NEW_ONE, true);
    actionBtn('cancel').click();
    await expect(p).resolves.toBeNull();

    tagBtn('translated').click();
    embedBtn().click();
    actionBtn('submit').click();
    actionBtn('cancel').click();

    expect(tagRow('translated').classList.contains('is-on')).toBe(false);
    expect(getEmbedSwitch()).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
    expect(isOpen()).toBe(false);
  });

  it('its keys are no longer caught', async () => {
    const {p} = await open(NEW_ONE, true);
    key({key: 'Escape'});
    await p;
    expect(key({key: 'Escape'}).defaultPrevented).toBe(false);
    expect(key({key: 'Enter', ctrlKey: true}).defaultPrevented).toBe(false);
  });
});

describe('keys', () => {
  it('Esc cancels', async () => {
    const {p} = await open(NEW_ONE, true);
    const e = key({key: 'Escape'});
    expect(e.defaultPrevented).toBe(true);
    await expect(p).resolves.toBeNull();
    expect(isOpen()).toBe(false);
    expect(document.body.classList.contains('dmna-tag-popover-open')).toBe(
      false,
    );
  });

  it('Ctrl+Enter and Cmd+Enter submit', async () => {
    for (const mod of [{ctrlKey: true}, {metaKey: true}]) {
      const {p} = await open(NEW_ONE, true, 'translation_request');
      tagBtn('translated').click();
      const e = key({key: 'Enter', ...mod});
      expect(e.defaultPrevented).toBe(true);
      await expect(p).resolves.toEqual({
        tagsToAdd: ['translated'],
        tagsToRemove: ['translation_request'],
        baseTagString: 'translation_request',
      });
    }
  });

  it('a bare Enter and other keys leave it open', async () => {
    const {p} = await open(NEW_ONE, true);
    for (const init of [{key: 'Enter'}, {key: 's', ctrlKey: true}]) {
      expect(key(init).defaultPrevented).toBe(false);
      expect(isOpen()).toBe(true);
    }
    key({key: 'Escape'});
    await p;
  });

  it('Ctrl+Enter with nothing to send says so and stays open', async () => {
    const {p} = await open(NOTHING, false);
    key({key: 'Enter', ctrlKey: true});
    expect(showToast).toHaveBeenCalledWith(MSG_NOTHING_TO_SUBMIT, 'info');
    expect(isOpen()).toBe(true);
    key({key: 'Escape'});
    await expect(p).resolves.toBeNull();
  });
});
