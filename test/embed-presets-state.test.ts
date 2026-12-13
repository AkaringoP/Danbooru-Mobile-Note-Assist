/**
 * Unit tests for src/state/embed-presets.ts — the Presets row's stored
 * looks (v6.0 Task 6.21).
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

import {EMBED_PRESETS_KEY, PRESET_DEFAULTS} from '../src/config';
import {
  getRecentLook,
  getSlotLook,
  isDefaultSlot,
  resetPresetCacheForTest,
  setRecentLook,
  setSlotLook,
} from '../src/state/embed-presets';

function stored(value: unknown): void {
  localStorage.setItem(
    EMBED_PRESETS_KEY,
    typeof value === 'string' ? value : JSON.stringify(value),
  );
  resetPresetCacheForTest();
}

beforeEach(() => {
  localStorage.clear();
  resetPresetCacheForTest();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('nothing stored', () => {
  it('the defaults, and no Recent', () => {
    expect(getRecentLook()).toBeNull();
    for (let i = 0; i < PRESET_DEFAULTS.length; i++) {
      expect(getSlotLook(i)).toEqual(PRESET_DEFAULTS[i].look);
      expect(isDefaultSlot(i)).toBe(true);
    }
    expect(getSlotLook(0)).toEqual({
      backgroundColor: '#ffffff',
      borderRadius: '25px',
    });
  });
});

describe('saving', () => {
  it('a slot and Recent come back after a reload', () => {
    setSlotLook(1, {backgroundColor: '#000000', fontSize: 140});
    setRecentLook({borderRadius: '50%'});
    resetPresetCacheForTest();
    expect(getSlotLook(1)).toEqual({backgroundColor: '#000000', fontSize: 140});
    expect(isDefaultSlot(1)).toBe(false);
    expect(isDefaultSlot(0)).toBe(true);
    expect(getRecentLook()).toEqual({borderRadius: '50%'});
  });

  it('a default handed out can’t be changed through the copy', () => {
    const look = getSlotLook(0);
    look.backgroundColor = '#000000';
    expect(getSlotLook(0).backgroundColor).toBe('#ffffff');
  });

  it('storage that refuses: the looks still hold for this page', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setSlotLook(2, {backgroundColor: '#123456'});
    expect(getSlotLook(2)).toEqual({backgroundColor: '#123456'});
  });
});

describe('reading what is stored', () => {
  it('not JSON: the defaults', () => {
    stored('{not json');
    expect(getRecentLook()).toBeNull();
    expect(getSlotLook(0)).toEqual(PRESET_DEFAULTS[0].look);
  });

  it('not an object: the defaults', () => {
    stored('"look"');
    expect(getSlotLook(1)).toEqual(PRESET_DEFAULTS[1].look);
    stored([1, 2, 3]);
    expect(getSlotLook(1)).toEqual(PRESET_DEFAULTS[1].look);
  });

  it('a bad slot goes back to its default; the others stay', () => {
    stored({
      recent: {backgroundColor: '#ffffff'},
      slots: [
        {backgroundColor: 'red'},
        {borderRadius: '1em'},
        {fontSize: 5000},
      ],
    });
    expect(getSlotLook(0)).toEqual(PRESET_DEFAULTS[0].look);
    expect(isDefaultSlot(0)).toBe(true);
    expect(getSlotLook(1)).toEqual({borderRadius: '1em'});
    expect(getSlotLook(2)).toEqual(PRESET_DEFAULTS[2].look);
    expect(getRecentLook()).toEqual({backgroundColor: '#ffffff'});
  });

  it('a bad Recent is empty', () => {
    stored({recent: {borderRadius: 'url(x)'}, slots: []});
    expect(getRecentLook()).toBeNull();
  });

  it('unknown fields are dropped', () => {
    stored({
      recent: {backgroundColor: '#ffffff', onclick: 'x'},
      slots: [{borderRadius: '50%', extra: 1}],
      version: 9,
    });
    expect(getRecentLook()).toEqual({backgroundColor: '#ffffff'});
    expect(getSlotLook(0)).toEqual({borderRadius: '50%'});
  });

  it('missing slots are the defaults', () => {
    stored({recent: null});
    expect(getSlotLook(2)).toEqual(PRESET_DEFAULTS[2].look);
  });
});
