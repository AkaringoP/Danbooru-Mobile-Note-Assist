/**
 * Unit tests for src/utils/note-box-attrs.ts.
 * vitest globals: describe/it/expect — no explicit imports.
 */

import {
  boxSettingsDiffer,
  findBoxAttrs,
  formatBorderRadius,
  hasBoxSettings,
  parseBorderRadius,
  patchBoxAttrs,
  patchWholeNoteStyle,
  readBoxSettings,
  readWholeNoteStyle,
} from '../src/utils/note-box-attrs';

const NBA = 'class="note-box-attributes"';

describe('findBoxAttrs', () => {
  it('finds nothing in a plain note', () => {
    expect(findBoxAttrs('Hello <b>world</b>')).toBeNull();
    expect(findBoxAttrs('')).toBeNull();
  });

  it('finds the empty element at the end, the most common form', () => {
    const text = `Hello<div ${NBA} style="border-radius: 25px; background-color: white;"></div>`;
    const found = findBoxAttrs(text);
    expect(found).not.toBeNull();
    expect(found!.tagName).toBe('div');
    expect(found!.start).toBe(5);
    expect(found!.end).toBe(text.length);
    expect(found!.closeStart).toBe(text.length - 6);
    expect(found!.openEnd).toBe(found!.closeStart);
    expect(found!.hasContent).toBe(false);
    expect([...found!.style]).toEqual([
      ['border-radius', '25px'],
      ['background-color', 'white'],
    ]);
    expect(found!.level).toBe(0);
  });

  it('takes the first of several elements, as Danbooru does', () => {
    const text = `x<div ${NBA} style="background-color: red"></div><div ${NBA} style="background-color: blue"></div>`;
    expect(findBoxAttrs(text)!.style.get('background-color')).toBe('red');
    expect(findBoxAttrs(text)!.start).toBe(1);
  });

  it('pairs a wrapping element with its own close tag', () => {
    const text = `<div ${NBA} style="background-color: white"><div>a</div><div>b</div></div>tail`;
    const found = findBoxAttrs(text)!;
    expect(found.hasContent).toBe(true);
    expect(text.slice(found.closeStart, found.end)).toBe('</div>');
    expect(text.slice(found.end)).toBe('tail');
  });

  it('accepts span and p, as NoteSanitizer keeps their class', () => {
    expect(findBoxAttrs(`<span ${NBA}>a</span>`)!.tagName).toBe('span');
    expect(findBoxAttrs(`<p ${NBA}>a</p>`)!.tagName).toBe('p');
  });

  it('ignores the class on other elements, which the sanitizer strips', () => {
    expect(findBoxAttrs(`<b ${NBA}>a</b>`)).toBeNull();
    expect(findBoxAttrs(`<b ${NBA}>a</b><div ${NBA}></div>`)!.tagName).toBe(
      'div',
    );
  });

  it('matches the class as a whole token', () => {
    expect(
      findBoxAttrs('<div class="note-box-attributes-x"></div>'),
    ).toBeNull();
    expect(
      findBoxAttrs('<div class="x note-box-attributes\tlevel-3"></div>')!.level,
    ).toBe(3);
  });

  it('reads the first level class, as Danbooru does', () => {
    expect(
      findBoxAttrs('<div class="note-box-attributes level-2 level-4"></div>')!
        .level,
    ).toBe(2);
    expect(
      findBoxAttrs('<div class="note-box-attributes level-6"></div>')!.level,
    ).toBe(0);
  });

  it('reads attributes like the HTML parser', () => {
    const found = findBoxAttrs(
      '<DIV CLASS=\'note-box-attributes\' STYLE="font-family: &quot;Comic&quot;; content: \'>\'" class="other"></DIV>',
    )!;
    expect(found.tagName).toBe('div');
    expect(found.style.get('font-family')).toBe('"Comic"');
    expect(found.style.get('content')).toBe("'>'");
    expect(found.classes).toEqual(['note-box-attributes']);
  });

  it('reads an unquoted style', () => {
    expect(
      findBoxAttrs(
        `<div ${NBA} style=background-color:white></div>`,
      )!.style.get('background-color'),
    ).toBe('white');
  });

  it('treats spaces as no content, but not a line break', () => {
    expect(findBoxAttrs(`a<div ${NBA}> \t </div>`)!.hasContent).toBe(false);
    expect(findBoxAttrs(`a<div ${NBA}>\n</div>`)!.hasContent).toBe(true);
    expect(findBoxAttrs(`a<div ${NBA}><br></div>`)!.hasContent).toBe(true);
  });

  it('ignores close tags with nothing to close and a cut-off tag', () => {
    expect(findBoxAttrs(`a<div ${NBA}></small>`)!.hasContent).toBe(false);
    expect(findBoxAttrs(`a<div ${NBA}></div`)!.hasContent).toBe(false);
    expect(findBoxAttrs(`a<div ${NBA}></div-->`)!.hasContent).toBe(false);
  });

  it('runs an unclosed element to the end, like `<div/>` in HTML', () => {
    const text = `<div ${NBA} style="background-color: white"/>Text`;
    const found = findBoxAttrs(text)!;
    expect(found.end).toBe(text.length);
    expect(found.closeStart).toBe(text.length);
    expect(found.hasContent).toBe(true);
    expect(findBoxAttrs(`x<div ${NBA}>`)!.hasContent).toBe(false);
  });

  it('stays linear on many elements and an unterminated tag', () => {
    const text =
      '<div class="a">'.repeat(20_000) +
      '<span class="b" style="x: y">'.repeat(20_000) +
      `<div ${NBA}>` +
      '</div>'.repeat(20_000) +
      '<div class="' +
      'x'.repeat(100_000);
    const t0 = performance.now();
    findBoxAttrs(text);
    patchBoxAttrs(text, {backgroundColor: '#000000'});
    readWholeNoteStyle(text);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('readBoxSettings', () => {
  it('returns the five box properties and the level', () => {
    expect(
      readBoxSettings(
        'Hi<div class="note-box-attributes level-3" style="font-family: comic; background-color: #FFF; border-radius: 1em; transform: rotate(10deg); justify-content: flex-start; align-items: flex-end"></div>',
      ),
    ).toEqual({
      values: {
        'background-color': '#FFF',
        'border-radius': '1em',
        transform: 'rotate(10deg)',
        'justify-content': 'flex-start',
        'align-items': 'flex-end',
      },
      level: 3,
    });
  });

  it('is empty without an element', () => {
    expect(readBoxSettings('Hi')).toEqual({values: {}, level: 0});
  });
});

describe('parseBorderRadius', () => {
  const corners = (value: string) => {
    const r = parseBorderRadius(value);
    if (!r) return null;
    const f = (l: {value: number; unit: string | null}) =>
      l.value === 0 ? '0' : `${l.value}${l.unit}`;
    return [r.horizontal.map(f).join(' '), r.vertical.map(f).join(' ')];
  };

  it('expands one to four values like CSS', () => {
    expect(corners('25px')).toEqual([
      '25px 25px 25px 25px',
      '25px 25px 25px 25px',
    ]);
    expect(corners('1px 2px')).toEqual(['1px 2px 1px 2px', '1px 2px 1px 2px']);
    expect(corners('1px 2px 3px')).toEqual([
      '1px 2px 3px 2px',
      '1px 2px 3px 2px',
    ]);
    expect(corners('1px 2px 3px 4px')).toEqual([
      '1px 2px 3px 4px',
      '1px 2px 3px 4px',
    ]);
  });

  it('reads the vertical radii after a slash', () => {
    expect(corners('50% / 30%')).toEqual([
      '50% 50% 50% 50%',
      '30% 30% 30% 30%',
    ]);
    expect(corners('1em 2em/3em')).toEqual([
      '1em 2em 1em 2em',
      '3em 3em 3em 3em',
    ]);
  });

  it('accepts px, % and em in any case, and a bare 0', () => {
    expect(corners('0 25PX .5em 10%')).toEqual([
      '0 25px 0.5em 10%',
      '0 25px 0.5em 10%',
    ]);
    expect(corners('0em 0px')).toEqual(['0 0 0 0', '0 0 0 0']);
  });

  it('refuses what the controls cannot show', () => {
    for (const value of [
      'calc(1em + 2px)',
      '5rem',
      '-5px',
      '5',
      '1px 2px 3px 4px 5px',
      '1px / 2px / 3px',
      '',
      ' / 2px',
      '25px !important',
    ]) {
      expect(parseBorderRadius(value)).toBeNull();
    }
  });
});

describe('formatBorderRadius', () => {
  const round = (value: string) =>
    formatBorderRadius(parseBorderRadius(value)!);

  it('writes the shortest form', () => {
    expect(round('25px 25px 25px 25px')).toBe('25px');
    expect(round('1px 2px 1px 2px')).toBe('1px 2px');
    expect(round('1px 2px 3px 2px')).toBe('1px 2px 3px');
    expect(round('1px 2px 3px 4px')).toBe('1px 2px 3px 4px');
    expect(round('50% / 50%')).toBe('50%');
    expect(round('50% 40% / 30%')).toBe('50% 40% / 30%');
    expect(round('0em 0px 0 0%')).toBe('0');
  });

  it('rounds to three decimals', () => {
    expect(
      formatBorderRadius({
        horizontal: [
          {value: 25 / 14, unit: 'em'},
          {value: 25 / 14, unit: 'em'},
          {value: 25 / 14, unit: 'em'},
          {value: 25 / 14, unit: 'em'},
        ],
        vertical: [
          {value: 25 / 14, unit: 'em'},
          {value: 25 / 14, unit: 'em'},
          {value: 25 / 14, unit: 'em'},
          {value: 25 / 14, unit: 'em'},
        ],
      }),
    ).toBe('1.786em');
  });

  it('refuses a negative radius or a missing unit', () => {
    const r = parseBorderRadius('1px')!;
    r.horizontal[0] = {value: -1, unit: 'px'};
    expect(() => formatBorderRadius(r)).toThrow(RangeError);
    r.horizontal[0] = {value: 3, unit: null};
    expect(() => formatBorderRadius(r)).toThrow(RangeError);
  });
});

describe('patchBoxAttrs', () => {
  it('adds an element at the end of a body without one', () => {
    expect(patchBoxAttrs('Hello', {backgroundColor: '#FFFFFF'})).toBe(
      `Hello<div ${NBA} style="background-color: #ffffff"></div>`,
    );
    expect(patchBoxAttrs('Hello', {level: 2})).toBe(
      'Hello<div class="note-box-attributes level-2" style=""></div>',
    );
  });

  it('adds the element before a tag the text ends in', () => {
    expect(patchBoxAttrs('<font size=5>Hi</font.', {level: 1})).toBe(
      '<font size=5>Hi<div class="note-box-attributes level-1" style=""></div></font.',
    );
  });

  it('adds nothing when there is nothing to set', () => {
    expect(patchBoxAttrs('Hello', {backgroundColor: null, level: 0})).toBe(
      'Hello',
    );
    expect(patchBoxAttrs('Hello', {rotate: 0})).toBe('Hello');
  });

  it('changes the first element in place, keeping the rest', () => {
    const text = `<b>Hi</b><div ${NBA} style="font-family: comic; background-color: white">x</div><div ${NBA} style="background-color: red"></div>`;
    expect(
      patchBoxAttrs(text, {backgroundColor: '#000000', borderRadius: '1em'}),
    ).toBe(
      `<b>Hi</b><div ${NBA} style="font-family: comic; background-color: #000000; border-radius: 1em">x</div><div ${NBA} style="background-color: red"></div>`,
    );
  });

  it('returns the text untouched when nothing changes', () => {
    const text = `Hi<div ${NBA} style="background-color:#ffffff;;"></div>`;
    expect(patchBoxAttrs(text, {backgroundColor: '#ffffff'})).toBe(text);
    expect(patchBoxAttrs(text, {borderRadius: null, level: 0})).toBe(text);
  });

  it('writes a radius in its shortest form', () => {
    expect(patchBoxAttrs('x', {borderRadius: '25px 25px 25px 25px'})).toBe(
      `x<div ${NBA} style="border-radius: 25px"></div>`,
    );
  });

  it('takes out an element left empty in a note with text', () => {
    expect(
      patchBoxAttrs(`Hi<div ${NBA} style="background-color: white"></div>!`, {
        backgroundColor: null,
      }),
    ).toBe('Hi!');
    expect(
      patchBoxAttrs('Hi<div class="note-box-attributes level-1"></div>', {
        level: 0,
      }),
    ).toBe('Hi');
  });

  it('keeps `style=""` in a note with no other text', () => {
    expect(
      patchBoxAttrs(
        `<div ${NBA} style="background-color: #ffffff; border-radius: 1em"></div>`,
        {backgroundColor: null, borderRadius: null},
      ),
    ).toBe(`<div ${NBA} style=""></div>`);
    expect(
      patchBoxAttrs(
        `<br>\n<div ${NBA} style="background-color: #ffffff"></div>`,
        {
          backgroundColor: null,
        },
      ),
    ).toBe(`<br>\n<div ${NBA} style=""></div>`);
  });

  it('keeps an emptied element that hides a later one', () => {
    const dup = `<div ${NBA} style="background-color: white"></div>`;
    expect(patchBoxAttrs(`Hi${dup}${dup}`, {backgroundColor: null})).toBe(
      `Hi<div ${NBA} style=""></div>${dup}`,
    );
    expect(
      patchBoxAttrs(
        `<div ${NBA} style="background-color: white">Hi</div>${dup}`,
        {backgroundColor: null},
      ),
    ).toBe(`<div ${NBA} style="">Hi</div>${dup}`);
  });

  it('keeps the class of an element that wraps only markup', () => {
    expect(
      patchBoxAttrs(
        '<span><div class="note-box-attributes level-1" style="background-color: white"><div></div></div></span>',
        {backgroundColor: null, level: 0},
      ),
    ).toBe(`<span><div ${NBA} style=""><div></div></div></span>`);
  });

  it('takes only the class off an element that wraps content', () => {
    expect(
      patchBoxAttrs(`<div ${NBA} style="background-color: white">Hi</div>`, {
        backgroundColor: null,
      }),
    ).toBe('<div>Hi</div>');
    expect(
      patchBoxAttrs(
        '<span style="background-color: white" class="note-box-attributes tn">Hi</span>',
        {backgroundColor: null},
      ),
    ).toBe('<span class="tn">Hi</span>');
  });

  it('keeps an element that still has other declarations', () => {
    expect(
      patchBoxAttrs(
        `Hi<div ${NBA} style="font-family: comic; background-color: white"></div>`,
        {backgroundColor: null},
      ),
    ).toBe(`Hi<div ${NBA} style="font-family: comic"></div>`);
  });

  it('replaces only the first rotate() and keeps other transforms', () => {
    const with_ = (transform: string, rotate: number | null) =>
      patchBoxAttrs(`x<div ${NBA} style="transform: ${transform}"></div>`, {
        rotate,
      });
    expect(with_('translate(1em) rotate(5deg)', 12)).toBe(
      `x<div ${NBA} style="transform: translate(1em) rotate(12deg)"></div>`,
    );
    expect(with_('translate(1em) rotate(5deg)', 0)).toBe(
      `x<div ${NBA} style="transform: translate(1em)"></div>`,
    );
    expect(with_('translate(1em)', -7.5)).toBe(
      `x<div ${NBA} style="transform: translate(1em) rotate(-7.5deg)"></div>`,
    );
    expect(with_('none', 3)).toBe(
      `x<div ${NBA} style="transform: rotate(3deg)"></div>`,
    );
    expect(with_('rotate(5deg)', null)).toBe('x');
  });

  it('takes out rotate(0deg) only when the rotation is set', () => {
    const text = `x<div ${NBA} style="transform: rotate(0deg); background-color: white"></div>`;
    expect(patchBoxAttrs(text, {backgroundColor: '#000000'})).toBe(
      `x<div ${NBA} style="transform: rotate(0deg); background-color: #000000"></div>`,
    );
    expect(patchBoxAttrs(text, {rotate: 0})).toBe(
      `x<div ${NBA} style="background-color: white"></div>`,
    );
  });

  it('replaces every level class with the new one', () => {
    expect(
      patchBoxAttrs(
        'x<div class="level-1 note-box-attributes level-4" style="background-color: white"></div>',
        {level: 3},
      ),
    ).toBe(
      'x<div class="note-box-attributes level-3" style="background-color: white"></div>',
    );
    expect(
      patchBoxAttrs(
        'x<div class="note-box-attributes level-4" style="background-color: white"></div>',
        {level: 0},
      ),
    ).toBe(`x<div ${NBA} style="background-color: white"></div>`);
  });

  it('adds a style attribute before the end of the tag', () => {
    expect(
      patchBoxAttrs(`x<div ${NBA}></div>`, {justifyContent: 'flex-start'}),
    ).toBe(`x<div ${NBA} style="justify-content: flex-start"></div>`);
    expect(patchBoxAttrs(`<div ${NBA}/>x`, {alignItems: 'flex-end'})).toBe(
      `<div ${NBA} style="align-items: flex-end"/>x`,
    );
  });

  it('quotes so that values with quotes survive', () => {
    expect(
      patchBoxAttrs(
        `x<div ${NBA} style="font-family: &quot;Comic Sans&quot;"></div>`,
        {backgroundColor: '#000000'},
      ),
    ).toBe(
      `x<div ${NBA} style='font-family: "Comic Sans"; background-color: #000000'></div>`,
    );
    expect(
      patchBoxAttrs(
        `x<div ${NBA} style="font-family: 'A', &quot;B&quot;"></div>`,
        {backgroundColor: '#000000'},
      ),
    ).toBe(
      `x<div ${NBA} style="font-family: 'A', &quot;B&quot;; background-color: #000000"></div>`,
    );
  });

  it('keeps the attribute spacing tidy when one is taken out', () => {
    expect(
      patchBoxAttrs(
        '<div style="background-color: white" class="note-box-attributes" title="t">Hi</div>',
        {backgroundColor: null},
      ),
    ).toBe('<div title="t">Hi</div>');
    expect(
      patchBoxAttrs(
        '<div title="t"style="background-color: white"class="note-box-attributes">Hi</div>',
        {backgroundColor: null},
      ),
    ).toBe('<div title="t">Hi</div>');
  });

  it('refuses values the controls never produce', () => {
    const text = 'x';
    for (const patch of [
      {backgroundColor: 'red'},
      {backgroundColor: '#ffffff; position: absolute'},
      {backgroundColor: '#ffffff80'},
      {borderRadius: 'calc(1em)'},
      {borderRadius: '1em; z-index: 9'},
      {justifyContent: 'foo'},
      {alignItems: 'center; color: red'},
      {rotate: Number.NaN},
      {level: 6},
      {level: 1.5},
      {level: -1},
    ]) {
      expect(() => patchBoxAttrs(text, patch)).toThrow(RangeError);
    }
  });
});

describe('readWholeNoteStyle / patchWholeNoteStyle', () => {
  const ATTRS = `<div ${NBA} style="background-color: white"></div>`;

  it('wraps the text before a trailing element', () => {
    const text = `Hi <b>there</b>${ATTRS}`;
    expect(readWholeNoteStyle(text)).toEqual({fontSize: null, textAlign: null});
    const patched = patchWholeNoteStyle(text, {fontSize: '140%'});
    expect(patched).toBe(
      `<div style="font-size: 140%">Hi <b>there</b></div>${ATTRS}`,
    );
    expect(readWholeNoteStyle(patched)).toEqual({
      fontSize: '140%',
      textAlign: null,
    });
  });

  it('wraps the text after a leading element', () => {
    expect(patchWholeNoteStyle(`${ATTRS}Hi`, {textAlign: 'left'})).toBe(
      `${ATTRS}<div style="text-align: left">Hi</div>`,
    );
  });

  it('leaves line breaks at the edges outside', () => {
    expect(patchWholeNoteStyle(`\nHi\n${ATTRS}`, {fontSize: '90%'})).toBe(
      `\n<div style="font-size: 90%">Hi</div>\n${ATTRS}`,
    );
  });

  it('writes to the div that already holds all of the text', () => {
    const text = `<div style="font-size: 120%; color: red">Hi</div>${ATTRS}`;
    expect(readWholeNoteStyle(text).fontSize).toBe('120%');
    expect(
      patchWholeNoteStyle(text, {fontSize: '150%', textAlign: 'right'}),
    ).toBe(
      `<div style="font-size: 150%; color: red; text-align: right">Hi</div>${ATTRS}`,
    );
  });

  it('uses an element that wraps all the text', () => {
    const text = `<div ${NBA} style="background-color: white; text-align: left">Hi</div>`;
    expect(readWholeNoteStyle(text).textAlign).toBe('left');
    expect(patchWholeNoteStyle(text, {fontSize: '110%'})).toBe(
      `<div ${NBA} style="background-color: white; text-align: left; font-size: 110%">Hi</div>`,
    );
    expect(patchWholeNoteStyle(text, {textAlign: null})).toBe(
      `<div ${NBA} style="background-color: white">Hi</div>`,
    );
  });

  it('sees a wrapper past close tags with nothing to close', () => {
    const text = `<div style="font-size: 42px">Hi</div></div>${ATTRS}`;
    expect(readWholeNoteStyle(text).fontSize).toBe('42px');
    expect(
      readWholeNoteStyle('</div><div style="font-size: 9%">Hi').fontSize,
    ).toBe('9%');
  });

  it('drops close tags with nothing to close from a new wrapper', () => {
    const text = `<b>Hi</b></div> there${ATTRS}`;
    const patched = patchWholeNoteStyle(text, {fontSize: '120%'});
    expect(patched).toBe(
      `<div style="font-size: 120%"><b>Hi</b> there</div>${ATTRS}`,
    );
    expect(readWholeNoteStyle(patched).fontSize).toBe('120%');
  });

  it('leaves a new wrapper open when a div inside is left open', () => {
    const text = 'Hi<div>there';
    const patched = patchWholeNoteStyle(text, {fontSize: '120%'});
    expect(patched).toBe('<div style="font-size: 120%">Hi<div>there');
    expect(readWholeNoteStyle(patched).fontSize).toBe('120%');
    expect(patchWholeNoteStyle(patched, {fontSize: null})).toBe(text);
  });

  it('wraps the text before a tag the text ends in', () => {
    expect(patchWholeNoteStyle('Hi<div ', {fontSize: '120%'})).toBe(
      '<div style="font-size: 120%">Hi</div><div ',
    );
  });

  it('wraps again when no single div holds the text', () => {
    const text = '<div style="font-size: 120%">a</div><div>b</div>';
    expect(readWholeNoteStyle(text).fontSize).toBeNull();
    expect(patchWholeNoteStyle(text, {fontSize: '130%'})).toBe(
      `<div style="font-size: 130%">${text}</div>`,
    );
  });

  it('unwraps a div it leaves bare, and only such a div', () => {
    expect(
      patchWholeNoteStyle(`<div style="font-size: 140%">Hi</div>${ATTRS}`, {
        fontSize: null,
      }),
    ).toBe(`Hi${ATTRS}`);
    expect(
      patchWholeNoteStyle('<div class="tn" style="font-size: 140%">Hi</div>', {
        fontSize: null,
      }),
    ).toBe('<div class="tn">Hi</div>');
  });

  it('changes nothing when there is nothing to change', () => {
    expect(patchWholeNoteStyle('Hi', {fontSize: null})).toBe('Hi');
    const text = '<div style="font-size: 140%">Hi</div>';
    expect(patchWholeNoteStyle(text, {fontSize: '140%'})).toBe(text);
  });

  it('wraps nothing in a note with no text', () => {
    expect(patchWholeNoteStyle(ATTRS, {fontSize: '140%'})).toBe(
      `<div style="font-size: 140%"></div>${ATTRS}`,
    );
  });

  it('refuses values the controls never produce', () => {
    expect(() => patchWholeNoteStyle('x', {fontSize: '16px'})).toThrow(
      RangeError,
    );
    expect(() =>
      patchWholeNoteStyle('x', {fontSize: '1%; color: red'}),
    ).toThrow(RangeError);
    expect(() => patchWholeNoteStyle('x', {textAlign: 'middle'})).toThrow(
      RangeError,
    );
  });
});

describe('hasBoxSettings / boxSettingsDiffer', () => {
  it('counts what Danbooru applies to the box', () => {
    expect(hasBoxSettings('Hi')).toBe(false);
    expect(hasBoxSettings(`Hi<div ${NBA} style=""></div>`)).toBe(false);
    expect(
      hasBoxSettings(`<div ${NBA} style="font-family: comic"></div>`),
    ).toBe(false);
    expect(
      hasBoxSettings(`<div ${NBA} style="transform: translate(1em)"></div>`),
    ).toBe(false);
    expect(
      hasBoxSettings(`<div ${NBA} style="transform: rotate(0deg)"></div>`),
    ).toBe(true);
    expect(
      hasBoxSettings('<div class="note-box-attributes level-1"></div>'),
    ).toBe(true);
    expect(
      hasBoxSettings(`<div ${NBA} style="border-radius: 1em"></div>`),
    ).toBe(true);
  });

  it('ignores how a setting is written', () => {
    expect(
      boxSettingsDiffer(
        `A<div ${NBA} style="border-radius: 25px; background-color: White"></div>`,
        `B<div ${NBA} style="background-color:white;border-radius:25px 25px"></div>`,
      ),
    ).toBe(false);
    expect(
      boxSettingsDiffer(
        `<div ${NBA} style="transform: scale(2) rotate(5deg)">a</div>`,
        `a<div ${NBA} style="transform:  rotate(5deg)"></div>`,
      ),
    ).toBe(false);
  });

  it('sees a changed, added or removed setting', () => {
    const base = `A<div ${NBA} style="background-color: white"></div>`;
    expect(
      boxSettingsDiffer(
        base,
        patchBoxAttrs(base, {backgroundColor: '#000000'}),
      ),
    ).toBe(true);
    expect(boxSettingsDiffer(base, patchBoxAttrs(base, {level: 2}))).toBe(true);
    expect(boxSettingsDiffer(base, 'A')).toBe(true);
    expect(boxSettingsDiffer('A', base)).toBe(true);
    expect(boxSettingsDiffer('A', 'B')).toBe(false);
  });
});
