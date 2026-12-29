/**
 * Unit tests for src/ui/tag-popover.ts.
 * vitest globals: describe/it/expect/beforeEach/vi — no explicit imports needed.
 */

import {
  applyTagConstraints,
  isTagToggleDisabled,
  showTagPopover,
} from '../src/ui/tag-popover';

vi.mock('../src/api/posts', () => ({
  fetchPostEditBase: vi.fn(),
}));
vi.mock('../src/ui/toast', () => ({
  showToast: vi.fn(),
}));
// Stub modules imported transitively by tag-popover but not under test.
vi.mock('../src/ui/floating-button', () => ({
  getButtonMargins: vi.fn(() => ({marginX: 20, marginY: 80})),
}));

import {fetchPostEditBase} from '../src/api/posts';
import {showToast} from '../src/ui/toast';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SUMMARY = {
  created: 1,
  textEdited: 0,
  movedOnly: 0,
  deleted: 0,
  boxAdded: 0,
  tagsClosed: 0,
  embedWork: false,
};

function freshState(): Record<string, boolean> {
  return {
    translated: false,
    translation_request: false,
    check_translation: false,
    partially_translated: false,
  };
}

// ---------------------------------------------------------------------------
// applyTagConstraints — PLAN.md D9 rules
// ---------------------------------------------------------------------------

describe('applyTagConstraints — PLAN.md D9 rules', () => {
  // Rule 1: translated is exclusive
  describe('rule 1: translated ON makes others OFF', () => {
    it('rule 1: translated ON from all-OFF state → only translated true', () => {
      const result = applyTagConstraints(freshState(), 'translated', true);
      expect(result).toEqual({
        translated: true,
        translation_request: false,
        check_translation: false,
        partially_translated: false,
      });
    });

    it('rule 1: translated ON from all-ON state → only translated true', () => {
      const start = {
        translated: false,
        translation_request: true,
        check_translation: true,
        partially_translated: true,
      };
      const result = applyTagConstraints(start, 'translated', true);
      expect(result).toEqual({
        translated: true,
        translation_request: false,
        check_translation: false,
        partially_translated: false,
      });
    });
  });

  // Rule 2: non-translated ON flips translated OFF
  describe('rule 2: non-translated ON flips translated OFF', () => {
    it('rule 2: translation_request ON → translated OFF', () => {
      const start = {...freshState(), translated: true};
      const result = applyTagConstraints(start, 'translation_request', true);
      expect(result.translated).toBe(false);
      expect(result.translation_request).toBe(true);
    });

    it('rule 2+3 chain: check_translation ON → translated OFF and t_r ON', () => {
      const start = {...freshState(), translated: true};
      const result = applyTagConstraints(start, 'check_translation', true);
      expect(result.translated).toBe(false);
      expect(result.check_translation).toBe(true);
      expect(result.translation_request).toBe(true);
    });

    it('rule 2+3 chain: partially_translated ON → translated OFF and t_r ON', () => {
      const start = {...freshState(), translated: true};
      const result = applyTagConstraints(start, 'partially_translated', true);
      expect(result.translated).toBe(false);
      expect(result.partially_translated).toBe(true);
      expect(result.translation_request).toBe(true);
    });
  });

  // Rule 3: c_t / p_t ON forces t_r ON
  describe('rule 3: c_t or p_t ON forces t_r ON', () => {
    it('rule 3: check_translation ON from all-OFF → t_r becomes true', () => {
      const result = applyTagConstraints(
        freshState(),
        'check_translation',
        true,
      );
      expect(result.translation_request).toBe(true);
      expect(result.check_translation).toBe(true);
    });

    it('rule 3: partially_translated ON from all-OFF → t_r becomes true', () => {
      const result = applyTagConstraints(
        freshState(),
        'partially_translated',
        true,
      );
      expect(result.translation_request).toBe(true);
      expect(result.partially_translated).toBe(true);
    });
  });

  // Rule 4: c_t / p_t OFF does not force t_r OFF
  describe('rule 4: c_t or p_t OFF leaves t_r ON', () => {
    it('rule 4: c_t OFF leaves t_r ON', () => {
      const start = {
        ...freshState(),
        check_translation: true,
        translation_request: true,
      };
      const result = applyTagConstraints(start, 'check_translation', false);
      expect(result.check_translation).toBe(false);
      expect(result.translation_request).toBe(true);
    });

    it('rule 4: p_t OFF leaves t_r ON', () => {
      const start = {
        ...freshState(),
        partially_translated: true,
        translation_request: true,
      };
      const result = applyTagConstraints(start, 'partially_translated', false);
      expect(result.partially_translated).toBe(false);
      expect(result.translation_request).toBe(true);
    });
  });

  // Rule 3 lock guard: t_r cannot go OFF while c_t or p_t is ON
  describe('rule 3 lock guard: t_r OFF snaps back when c_t or p_t is ON', () => {
    it('lock guard: t_r OFF snaps back when c_t is ON', () => {
      const start = {
        ...freshState(),
        check_translation: true,
        translation_request: true,
      };
      const result = applyTagConstraints(start, 'translation_request', false);
      expect(result.translation_request).toBe(true);
    });

    it('lock guard: t_r OFF snaps back when p_t is ON', () => {
      const start = {
        ...freshState(),
        partially_translated: true,
        translation_request: true,
      };
      const result = applyTagConstraints(start, 'translation_request', false);
      expect(result.translation_request).toBe(true);
    });

    it('lock guard: t_r OFF succeeds when neither c_t nor p_t is ON', () => {
      const start = {...freshState(), translation_request: true};
      const result = applyTagConstraints(start, 'translation_request', false);
      expect(result.translation_request).toBe(false);
    });
  });

  // Purity: input state must not be mutated
  describe('purity: input not mutated', () => {
    it('purity: original state is unchanged after call', () => {
      const original = freshState();
      const snapshot = JSON.stringify(original);
      applyTagConstraints(original, 'translated', true);
      expect(JSON.stringify(original)).toBe(snapshot);
    });
  });
});

// ---------------------------------------------------------------------------
// isTagToggleDisabled
// ---------------------------------------------------------------------------

describe('isTagToggleDisabled', () => {
  it('translation_request is disabled when c_t is ON', () => {
    expect(
      isTagToggleDisabled(
        {...freshState(), check_translation: true},
        'translation_request',
      ),
    ).toBe(true);
  });

  it('translation_request is disabled when p_t is ON', () => {
    expect(
      isTagToggleDisabled(
        {...freshState(), partially_translated: true},
        'translation_request',
      ),
    ).toBe(true);
  });

  it('translation_request is disabled when both c_t and p_t are ON', () => {
    expect(
      isTagToggleDisabled(
        {
          ...freshState(),
          check_translation: true,
          partially_translated: true,
        },
        'translation_request',
      ),
    ).toBe(true);
  });

  it('translation_request is NOT disabled when neither c_t nor p_t is ON', () => {
    expect(isTagToggleDisabled(freshState(), 'translation_request')).toBe(
      false,
    );
  });

  it('translated is never disabled', () => {
    expect(
      isTagToggleDisabled(
        {...freshState(), check_translation: true, partially_translated: true},
        'translated',
      ),
    ).toBe(false);
  });

  it('check_translation is never disabled', () => {
    expect(isTagToggleDisabled(freshState(), 'check_translation')).toBe(false);
  });

  it('partially_translated is never disabled', () => {
    expect(isTagToggleDisabled(freshState(), 'partially_translated')).toBe(
      false,
    );
  });
});

// ---------------------------------------------------------------------------
// showTagPopover — null path on fetchPostEditBase failure
// ---------------------------------------------------------------------------

describe('showTagPopover — null path on fetchPostEditBase failure', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.mocked(fetchPostEditBase).mockReset();
    vi.mocked(showToast).mockReset();
  });

  it('resolves to null and shows error toast when fetch rejects', async () => {
    const err = new Error('network down');
    vi.mocked(fetchPostEditBase).mockRejectedValueOnce(err);

    const result = await showTagPopover(SUMMARY, true);

    expect(result).toBeNull();
    expect(showToast).toHaveBeenCalledWith(
      "⚠️ Couldn't load tags — try again",
      'error',
      err,
    );
    expect(document.getElementById('dmna-tag-popover')).toBeNull();
  });

  it('showToast is called exactly once on fetch failure', async () => {
    vi.mocked(fetchPostEditBase).mockRejectedValueOnce(new Error('timeout'));

    await showTagPopover(SUMMARY, true);

    expect(vi.mocked(showToast).mock.calls).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Send summary (Task 2.4)
// ---------------------------------------------------------------------------

describe('showTagPopover — send summary', () => {
  beforeEach(() => {
    vi.mocked(fetchPostEditBase).mockReset();
    document.body.classList.remove('dmna-tag-popover-open');
  });

  function summaryText(): string {
    return (
      document.querySelector('#dmna-tag-popover .dmna-tag-popover-summary')
        ?.textContent ?? ''
    );
  }

  function click(action: 'submit' | 'cancel'): void {
    (
      document.querySelector(
        `#dmna-tag-popover .dmna-tag-popover-btn[data-action="${action}"]`,
      ) as HTMLButtonElement
    ).click();
  }

  it('shows non-zero counts in order and marks deletions', async () => {
    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: '1girl',
      hasEmbeddedNotes: false,
    });
    const p = showTagPopover(
      {
        created: 3,
        textEdited: 0,
        movedOnly: 1,
        deleted: 4,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      true,
    );
    await vi.waitFor(() => expect(summaryText()).not.toBe(''));
    expect(summaryText()).toBe('New 3 · Moved 1 · Deleted 4');
    expect(
      document.querySelector('.dmna-tag-popover-summary-deleted')?.textContent,
    ).toBe('Deleted 4');
    const toggles = document.getElementById('dmna-tag-popover-toggles')!;
    expect(toggles.style.display).not.toBe('none');
    click('cancel');
    await expect(p).resolves.toBeNull();
  });

  it('gives every kind of change its own color class', async () => {
    const p = showTagPopover(
      {
        created: 1,
        textEdited: 2,
        movedOnly: 3,
        deleted: 4,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      false,
    );
    await vi.waitFor(() => expect(summaryText()).not.toBe(''));
    const byClass = (kind: string): string | undefined =>
      document.querySelector(`.dmna-tag-popover-summary-${kind}`)
        ?.textContent ?? undefined;
    expect(byClass('new')).toBe('New 1');
    expect(byClass('edited')).toBe('Edited 2');
    expect(byClass('moved')).toBe('Moved 3');
    expect(byClass('deleted')).toBe('Deleted 4');
    click('cancel');
    await expect(p).resolves.toBeNull();
  });

  it('names the notes whose tags were closed on a line of their own', async () => {
    const p = showTagPopover(
      {
        created: 2,
        textEdited: 0,
        boxAdded: 0,
        tagsClosed: 1,
        movedOnly: 0,
        deleted: 0,
        embedWork: false,
      },
      false,
    );
    await vi.waitFor(() => expect(summaryText()).not.toBe(''));
    expect(summaryText()).toBe('New 2Tags closed: 1 note');
    click('cancel');
    await expect(p).resolves.toBeNull();
  });

  it('names the notes that only got a box on a line of their own', async () => {
    const p = showTagPopover(
      {
        created: 0,
        textEdited: 1,
        boxAdded: 12,
        tagsClosed: 0,
        movedOnly: 0,
        deleted: 0,
        embedWork: false,
      },
      false,
    );
    await vi.waitFor(() => expect(summaryText()).not.toBe(''));
    expect(summaryText()).toBe('Edited 1Box added: 12 notes');
    const line = document.querySelector(
      '.dmna-tag-popover-summary-box',
    )!.parentElement!;
    expect(line.tagName).toBe('DIV');
    expect(line.textContent).toBe('Box added: 12 notes');
    click('cancel');
    await expect(p).resolves.toBeNull();
  });

  it('a send of box-only notes is not "No note changes"', async () => {
    const p = showTagPopover(
      {
        created: 0,
        textEdited: 0,
        boxAdded: 1,
        tagsClosed: 0,
        movedOnly: 0,
        deleted: 0,
        embedWork: false,
      },
      false,
    );
    await vi.waitFor(() => expect(summaryText()).not.toBe(''));
    expect(summaryText()).toBe('Box added: 1 note');
    click('cancel');
    await expect(p).resolves.toBeNull();
  });

  it('keeps the count out of the label color', async () => {
    const p = showTagPopover(
      {
        created: 12,
        textEdited: 0,
        movedOnly: 0,
        deleted: 3,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      false,
    );
    await vi.waitFor(() => expect(summaryText()).not.toBe(''));
    const counts = Array.from(
      document.querySelectorAll(
        '.dmna-tag-popover-summary .dmna-tag-popover-summary-count',
      ),
    );
    expect(counts.map(c => c.textContent)).toEqual(['12', '3']);
    expect(counts.map(c => c.parentElement?.className)).toEqual([
      'dmna-tag-popover-summary-new',
      'dmna-tag-popover-summary-deleted',
    ]);
    click('cancel');
    await expect(p).resolves.toBeNull();
  });

  it('move-only: no tag fetch, no toggles, Submit sends an empty delta', async () => {
    const p = showTagPopover(
      {
        created: 0,
        textEdited: 0,
        movedOnly: 2,
        deleted: 0,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      false,
    );
    await vi.waitFor(() => expect(summaryText()).toBe('Moved 2'));
    expect(fetchPostEditBase).not.toHaveBeenCalled();
    expect(
      document.getElementById('dmna-tag-popover-toggles')!.style.display,
    ).toBe('none');
    click('submit');
    await expect(p).resolves.toEqual({
      tagsToAdd: [],
      tagsToRemove: [],
      baseTagString: '',
    });
  });

  it('tags come back after a move-only popover', async () => {
    const moveOnly = showTagPopover(
      {
        created: 0,
        textEdited: 0,
        movedOnly: 1,
        deleted: 0,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      false,
    );
    await vi.waitFor(() => expect(summaryText()).toBe('Moved 1'));
    click('cancel');
    await moveOnly;

    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: '',
      hasEmbeddedNotes: false,
    });
    const withTags = showTagPopover(
      {
        created: 1,
        textEdited: 0,
        movedOnly: 0,
        deleted: 0,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      true,
    );
    await vi.waitFor(() => expect(summaryText()).toBe('New 1'));
    expect(
      document.getElementById('dmna-tag-popover-toggles')!.style.display,
    ).toBe('');
    click('cancel');
    await withTags;
  });
});

describe('showTagPopover — base tag string (Task 4.4)', () => {
  it('returns the tag string it showed, for old_tag_string', async () => {
    vi.mocked(fetchPostEditBase).mockReset().mockResolvedValueOnce({
      tagString: '1girl translation_request solo',
      hasEmbeddedNotes: false,
    });
    const p = showTagPopover(
      {
        created: 1,
        textEdited: 0,
        movedOnly: 0,
        deleted: 0,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      true,
    );
    await vi.waitFor(() =>
      expect(document.querySelector('#dmna-tag-popover.show')).not.toBeNull(),
    );
    (
      document.querySelector(
        '#dmna-tag-popover .dmna-tag-row[data-tag="translated"] .dmna-tag-switch-btn',
      ) as HTMLButtonElement
    ).click();
    (
      document.querySelector(
        '#dmna-tag-popover .dmna-tag-popover-btn[data-action="submit"]',
      ) as HTMLButtonElement
    ).click();
    await expect(p).resolves.toEqual({
      tagsToAdd: ['translated'],
      tagsToRemove: ['translation_request'],
      baseTagString: '1girl translation_request solo',
    });
  });
});
