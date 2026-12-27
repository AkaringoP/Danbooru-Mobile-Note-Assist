/**
 * Unit tests for src/utils/box-look.ts — the look the Presets row
 * keeps and applies (v6.0 Task 6.21).
 * vitest globals: describe/it/expect.
 */

import {
  BoxLook,
  clearBoxLook,
  applyBoxLook,
  boxPartOf,
  hasBoxPart,
  hasNoteText,
  parseBoxLook,
  readBoxLook,
} from '../src/utils/box-look';
import {readBoxSettings, readWholeNoteStyle} from '../src/utils/note-box-attrs';

const ATTRS = (style: string, cls = '') =>
  `<div class="note-box-attributes${cls}" style="${style}"></div>`;

/** A look with no box settings. */
const PLAIN_BOX: Readonly<BoxLook> = {
  backgroundColor: null,
  gradient: null,
  borderRadius: null,
  position: {h: 1, v: 1},
};

describe('readBoxLook', () => {
  it('a plain note: no box values, centered, at 100%', () => {
    expect(readBoxLook('Hello')).toEqual({
      backgroundColor: null,
      gradient: null,
      borderRadius: null,
      position: {h: 1, v: 1},
      textAlign: 'center',
      fontSize: 100,
    });
  });

  it('reads the box values in the form the controls write', () => {
    const look = readBoxLook(
      `Hi${ATTRS('background-color: White; border-radius: 25px 25px; justify-content: flex-start; align-items: end')}`,
    );
    expect(look.backgroundColor).toBe('#ffffff');
    expect(look.borderRadius).toBe('25px');
    expect(look.position).toEqual({h: 0, v: 2});
  });

  it('reads the whole-note alignment and size', () => {
    const look = readBoxLook(
      '<div style="font-size: 140%; text-align: left">Hi</div>',
    );
    expect(look.textAlign).toBe('left');
    expect(look.fontSize).toBe(140);
  });

  it('leaves out what can’t be carried over', () => {
    const look = readBoxLook(
      `<div style="font-size: 2rem; text-align: justify">Hi</div>${ATTRS(
        'background-color: hsl(0, 0%, 100%); border-radius: calc(1em + 2px); justify-content: space-between',
      )}`,
    );
    expect('backgroundColor' in look).toBe(false);
    expect('borderRadius' in look).toBe(false);
    expect('position' in look).toBe(false);
    expect('textAlign' in look).toBe(false);
    expect('fontSize' in look).toBe(false);
  });

  it('a translucent background is no background (Danbooru drops it)', () => {
    expect(
      readBoxLook(ATTRS('background-color: rgba(0, 0, 0, 0.5)'))
        .backgroundColor,
    ).toBeNull();
  });

  it('a cover has no whole-note part', () => {
    const look = readBoxLook(ATTRS('background-color: #ffffff'));
    expect('textAlign' in look).toBe(false);
    expect('fontSize' in look).toBe(false);
  });
});

describe('applyBoxLook', () => {
  it('writes every key it has', () => {
    const out = applyBoxLook('Hello', {
      backgroundColor: '#ffeeaa',
      borderRadius: '50%',
      position: {h: 2, v: 0},
      textAlign: 'right',
      fontSize: 150,
    });
    expect(readBoxSettings(out).values).toEqual({
      'background-color': '#ffeeaa',
      'border-radius': '50%',
      'justify-content': 'flex-end',
      'align-items': 'flex-start',
    });
    const whole = readWholeNoteStyle(out);
    expect(whole.textAlign).toBe('right');
    expect(whole.fontPercent).toBe(150);
  });

  it('a key left out keeps the note’s value', () => {
    const text = `<div style="font-size: 140%">Hi</div>${ATTRS(
      'background-color: #000000; border-radius: 1em; justify-content: flex-end',
    )}`;
    const out = applyBoxLook(text, {backgroundColor: '#ffffff'});
    const box = readBoxSettings(out).values;
    expect(box['background-color']).toBe('#ffffff');
    expect(box['border-radius']).toBe('1em');
    expect(box['justify-content']).toBe('flex-end');
    expect(readWholeNoteStyle(out).fontPercent).toBe(140);
  });

  it('null takes a value out; the center and 100% take theirs out', () => {
    const text = `<div style="font-size: 140%; text-align: left">Hi</div>${ATTRS(
      'background-color: #000000; border-radius: 1em; align-items: flex-end',
    )}`;
    const out = applyBoxLook(text, {
      backgroundColor: null,
      borderRadius: null,
      position: {h: 1, v: 1},
      textAlign: 'center',
      fontSize: 100,
    });
    expect(out).toBe('Hi');
  });

  it('a cover gets the box only — no empty div', () => {
    const out = applyBoxLook(ATTRS('background-color: #000000'), {
      backgroundColor: '#ffffff',
      textAlign: 'left',
      fontSize: 200,
    });
    expect(out).toBe(ATTRS('background-color: #ffffff'));
  });

  it('a look the note already has changes nothing', () => {
    const text = `<div style="font-size: 140%">Hi</div>${ATTRS(
      'background-color: #ffffff; border-radius: 25px',
    )}`;
    expect(applyBoxLook(text, readBoxLook(text))).toBe(text);
  });

  it('Clear leaves rotation and level', () => {
    const text = `Hi${ATTRS(
      'background-color: #ffffff; transform: rotate(10deg)',
      ' level-2',
    )}`;
    const out = clearBoxLook(text);
    const settings = readBoxSettings(out);
    expect(settings.values).toEqual({transform: 'rotate(10deg)'});
    expect(settings.level).toBe(2);
  });

  it('Clear takes a written-out center too; a look leaves it', () => {
    const text = `Hi${ATTRS('justify-content: center; align-items: center')}`;
    expect(clearBoxLook(text)).toBe('Hi');
    expect(applyBoxLook(text, PLAIN_BOX)).toBe(text);
  });

  it('a look the note already has, written another way, changes nothing (v6.0 audit)', () => {
    for (const style of [
      'background-color:#FFFFFF; border-radius:0em 0em 0em 0em',
      'background-color: White; border-radius: 1.0em',
      'background-color: rgb(255, 255, 255); justify-content: start; align-items: END',
      'background-color: #fff; border-radius: 10px 10px; justify-content: center',
      'background-color: #ffffff; transform: rotate(10.0deg)',
    ]) {
      const text = `Hi${ATTRS(style)}`;
      expect(applyBoxLook(text, readBoxLook(text)), style).toBe(text);
    }
  });
});

describe('box part', () => {
  it('keeps the background, corners and position only', () => {
    expect(
      boxPartOf({
        backgroundColor: '#ffffff',
        borderRadius: '1em',
        position: {h: 0, v: 1},
        textAlign: 'left',
        fontSize: 140,
      }),
    ).toEqual({
      backgroundColor: '#ffffff',
      borderRadius: '1em',
      position: {h: 0, v: 1},
    });
  });

  it('a centered plain box has none', () => {
    expect(hasBoxPart(PLAIN_BOX)).toBe(false);
    expect(hasBoxPart({position: {h: 0, v: 1}})).toBe(true);
    expect(hasBoxPart({backgroundColor: '#000000'})).toBe(true);
  });
});

describe('hasNoteText', () => {
  it('text beside the element, inside it, or none', () => {
    expect(hasNoteText(`Hi${ATTRS('')}`)).toBe(true);
    expect(
      hasNoteText('<div class="note-box-attributes" style="">Hi</div>'),
    ).toBe(true);
    expect(hasNoteText(ATTRS('background-color: #ffffff'))).toBe(false);
    expect(hasNoteText(` <br> ${ATTRS('')}`)).toBe(false);
  });
});

describe('parseBoxLook (stored looks)', () => {
  it('a whole look comes back as it was', () => {
    const look: BoxLook = {
      backgroundColor: '#a0b1c2',
      borderRadius: '25px',
      position: {h: 2, v: 0},
      textAlign: 'right',
      fontSize: 140,
    };
    expect(parseBoxLook(JSON.parse(JSON.stringify(look)))).toEqual(look);
  });

  it('keys left out stay out; null stays null', () => {
    expect(parseBoxLook({backgroundColor: null})).toEqual({
      backgroundColor: null,
    });
    expect(parseBoxLook({})).toEqual({});
  });

  it('unknown keys are dropped', () => {
    expect(
      parseBoxLook({backgroundColor: '#ffffff', transform: 'rotate(9deg)'}),
    ).toEqual({backgroundColor: '#ffffff'});
  });

  it('a radius is kept in its shortest form', () => {
    expect(parseBoxLook({borderRadius: '1em 1em 1em 1em'})).toEqual({
      borderRadius: '1em',
    });
  });

  it('not an object: refused', () => {
    for (const raw of [null, undefined, 'look', 3, [], true]) {
      expect(parseBoxLook(raw), String(raw)).toBeNull();
    }
  });

  it('a value the controls don’t produce: refused', () => {
    for (const raw of [
      {backgroundColor: 'white'},
      {backgroundColor: '#fff'},
      {backgroundColor: '#FFFFFF'},
      {backgroundColor: '#ffffff; color: red'},
      {backgroundColor: 5},
      {borderRadius: 'calc(1em + 2px)'},
      {borderRadius: '25px; background: url(x)'},
      {borderRadius: 25},
      {position: {h: 3, v: 1}},
      {position: {h: 1}},
      {position: 'center'},
      {textAlign: 'justify'},
      {textAlign: null},
    ]) {
      expect(parseBoxLook(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  it('a number out of range: refused', () => {
    for (const raw of [
      {fontSize: 5},
      {fontSize: 1000},
      {fontSize: Number.NaN},
      {fontSize: '140'},
      {borderRadius: '1001px'},
      {borderRadius: '101%'},
      {borderRadius: '-1px'},
    ]) {
      expect(parseBoxLook(raw), JSON.stringify(raw)).toBeNull();
    }
    expect(parseBoxLook({fontSize: 999})).toEqual({fontSize: 999});
    expect(parseBoxLook({fontSize: 10})).toEqual({fontSize: 10});
  });
});
