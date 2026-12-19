/**
 * Unit tests for src/state/embed-presets.ts — the Presets row's stored
 * looks (v6.0 Task 6.21).
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

import {
  EMBED_PRESETS_KEY,
  PRESET_DEFAULTS,
  PRESET_SAVED_MAX,
} from '../src/config';
import {
  addSavedLook,
  getDefaultLook,
  getRecentLook,
  getSavedLooks,
  removeSavedLook,
  resetPresetCacheForTest,
  setRecentLook,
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
  it('the defaults, no Recent, nothing saved', () => {
    expect(getRecentLook()).toBeNull();
    expect(getSavedLooks()).toEqual([]);
    for (let i = 0; i < PRESET_DEFAULTS.length; i++) {
      expect(getDefaultLook(i)).toEqual(PRESET_DEFAULTS[i].look);
    }
    expect(getDefaultLook(0)).toEqual({
      backgroundColor: '#ffffff',
      gradient: null,
      borderRadius: '25px',
    });
  });
});

describe('saving', () => {
  it('a saved look and Recent come back after a reload', () => {
    expect(addSavedLook({backgroundColor: '#000000', fontSize: 140})).toEqual({
      status: 'added',
      index: 0,
    });
    expect(setRecentLook({borderRadius: '50%'})).toBe(true);
    resetPresetCacheForTest();
    expect(getSavedLooks()).toEqual([
      {backgroundColor: '#000000', fontSize: 140},
    ]);
    expect(getRecentLook()).toEqual({borderRadius: '50%'});
  });

  it('the same Recent again changes nothing', () => {
    setRecentLook({borderRadius: '50%', backgroundColor: null});
    expect(setRecentLook({backgroundColor: null, borderRadius: '50%'})).toBe(
      false,
    );
    expect(setRecentLook({borderRadius: '50%'})).toBe(true);
  });

  it('a look already saved is not saved twice', () => {
    addSavedLook({backgroundColor: '#000000'});
    addSavedLook({backgroundColor: '#111111'});
    expect(addSavedLook({backgroundColor: '#000000'})).toEqual({
      status: 'exists',
      index: 0,
    });
    expect(getSavedLooks()).toHaveLength(2);
  });

  it('the list stops at the limit', () => {
    for (let i = 0; i < PRESET_SAVED_MAX; i++) {
      addSavedLook({fontSize: 100 + i});
    }
    expect(addSavedLook({fontSize: 300})).toEqual({status: 'full'});
    expect(getSavedLooks()).toHaveLength(PRESET_SAVED_MAX);
  });

  it('removing one moves the later ones up', () => {
    addSavedLook({fontSize: 110});
    addSavedLook({fontSize: 120});
    addSavedLook({fontSize: 130});
    removeSavedLook(1);
    removeSavedLook(7);
    expect(getSavedLooks()).toEqual([{fontSize: 110}, {fontSize: 130}]);
    resetPresetCacheForTest();
    expect(getSavedLooks()).toEqual([{fontSize: 110}, {fontSize: 130}]);
  });

  it('a default handed out can’t be changed through the copy', () => {
    const look = getDefaultLook(0);
    look.backgroundColor = '#000000';
    expect(getDefaultLook(0).backgroundColor).toBe('#ffffff');
  });

  it('storage that refuses: the looks still hold for this page', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    addSavedLook({backgroundColor: '#123456'});
    expect(getSavedLooks()).toEqual([{backgroundColor: '#123456'}]);
  });
});

describe('reading what is stored', () => {
  it('not JSON: nothing', () => {
    stored('{not json');
    expect(getRecentLook()).toBeNull();
    expect(getSavedLooks()).toEqual([]);
  });

  it('not an object: nothing', () => {
    stored('"look"');
    expect(getSavedLooks()).toEqual([]);
    stored([1, 2, 3]);
    expect(getSavedLooks()).toEqual([]);
  });

  it('a bad saved look is dropped; the others stay', () => {
    stored({
      recent: {backgroundColor: '#ffffff'},
      saved: [
        {backgroundColor: 'red'},
        {borderRadius: '1em'},
        {fontSize: 5000},
        null,
        {borderRadius: '1em'},
      ],
    });
    expect(getSavedLooks()).toEqual([{borderRadius: '1em'}]);
    expect(getRecentLook()).toEqual({backgroundColor: '#ffffff'});
  });

  it('a long stored list stops at the cap', () => {
    const looks = Array.from({length: 5000}, (_, i) => ({
      fontSize: 10 + (i % 900),
    }));
    stored({recent: null, saved: looks});
    expect(getSavedLooks()).toEqual(looks.slice(0, PRESET_SAVED_MAX));
  });

  it('a bad Recent is empty', () => {
    stored({recent: {borderRadius: 'url(x)'}, saved: []});
    expect(getRecentLook()).toBeNull();
  });

  it('unknown fields are dropped', () => {
    stored({
      recent: {backgroundColor: '#ffffff', onclick: 'x'},
      saved: [{borderRadius: '50%', extra: 1}],
      version: 9,
    });
    expect(getRecentLook()).toEqual({backgroundColor: '#ffffff'});
    expect(getSavedLooks()).toEqual([{borderRadius: '50%'}]);
  });

  it('more than the limit: the first ones', () => {
    stored({
      saved: Array.from({length: PRESET_SAVED_MAX + 3}, (_, i) => ({
        fontSize: 100 + i,
      })),
    });
    expect(getSavedLooks()).toHaveLength(PRESET_SAVED_MAX);
  });

  it('the three slots of earlier builds: what was saved there is kept', () => {
    stored({
      recent: null,
      slots: [null, {backgroundColor: '#000000'}, {fontSize: 5000}],
    });
    expect(getSavedLooks()).toEqual([{backgroundColor: '#000000'}]);
  });
});
