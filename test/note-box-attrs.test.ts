/**
 * Unit tests for src/utils/note-box-attrs.ts.
 * vitest globals: describe/it/expect — no explicit imports.
 */

import {
  boxPositionPatch,
  boxSettingsDiffer,
  findBoxAttrs,
  fontSizePercent,
  formatBorderRadius,
  hasBoxSettings,
  isBoxAddedOnly,
  mirrorBoxPatch,
  parseBorderRadius,
  patchBoxAttrs,
  patchWholeNoteStyle,
  readBoxPosition,
  readBoxSettings,
  readRotation,
  readTextTransform,
  readWholeNoteStyle,
  textTransform,
} from '../src/utils/note-box-attrs';
import {
  CORPUS_FIXTURES,
  NO_TEXT_SPACING,
  RESET_PATCH,
  SET_PATCH,
  WHOLE_FONT_SIZE,
} from './note-box-attrs.fixtures';
import {LINEAR_RATIO_LIMIT, growthRatio} from './linear-time';

const NBA = 'class="note-box-attributes"';

const flipOf = (transform: string | null) => readTextTransform(transform)?.flip;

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

  // Hostile notes: thousands of elements and a tag the text ends in.
  const hostile = (n: number) =>
    '<div class="a">'.repeat(n) +
    '<span class="b" style="x: y">'.repeat(n) +
    `<div ${NBA}>` +
    '</div>'.repeat(n) +
    '<div class="' +
    'x'.repeat(5 * n);

  it.each([
    ['findBoxAttrs', (t: string) => findBoxAttrs(t)],
    [
      'patchBoxAttrs',
      (t: string) => patchBoxAttrs(t, {backgroundColor: '#000000'}),
    ],
    ['readWholeNoteStyle', (t: string) => readWholeNoteStyle(t)],
  ])('%s stays linear on many elements and an unterminated tag', (_, run) => {
    expect(growthRatio(hostile, run, 5_000)).toBeLessThan(LINEAR_RATIO_LIMIT);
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

  const read = (style: string) =>
    readBoxSettings(`Hi<div ${NBA} style="${style}"></div>`).values;

  it('leaves out a background color that lets the image through', () => {
    for (const color of [
      'transparent',
      'TRANSPARENT',
      'inherit',
      'initial',
      '#0000',
      '#ffffff00',
      '#ffffff80',
      'rgba(0, 0, 0, 0.5)',
      'rgb(0 0 0 / 50%)',
      'hsl(0 0% 100% / 0)',
      'oklch(0.5 0.1 20 / none)',
    ]) {
      expect(read(`background-color: ${color}`), color).toEqual({});
    }
    for (const color of [
      'white',
      '#fff',
      '#ffff',
      '#ffffffff',
      'rgba(0, 0, 0, 1)',
      'rgb(256 256 256)',
      'rgb(0 0 0 / 100%)',
      'hsl(0, 0%, 100%)',
      'color(srgb 1 1 1)',
    ]) {
      expect(read(`background-color: ${color}`), color).toEqual({
        'background-color': color,
      });
    }
  });

  it('reads the last of repeated declarations', () => {
    expect(
      read('background-color: #f6e5db; background-color: transparent'),
    ).toEqual({});
  });

  it('leaves out what the CSSOM folds into a shorthand', () => {
    // Danbooru reads the style after normalize_sizes re-serialized it:
    // `background: …`, `place-content: …`, `place-items: …`.
    expect(
      read('background-color: white; background: radial-gradient(red, blue)'),
    ).toEqual({});
    expect(read('background: #000; background-color: red')).toEqual({});
    expect(
      read(
        'background-image: linear-gradient(red, blue); background-color: red',
      ),
    ).toEqual({
      'background-color': 'red',
    });
    expect(read('align-items: flex-start; justify-items: flex-start')).toEqual(
      {},
    );
    expect(read('justify-content: center; align-content: center')).toEqual({});
  });

  it('applies corner longhands that follow the radius', () => {
    expect(read('border-radius: 40%; border-bottom-left-radius: 60%')).toEqual({
      'border-radius': '40% 40% 40% 60%',
    });
    expect(
      read('border-radius: 1em; border-top-right-radius: 2px 3px'),
    ).toEqual({'border-radius': '1em 2px 1em 1em / 1em 3px 1em 1em'});
    expect(read('border-bottom-left-radius: 60%; border-radius: 40%')).toEqual({
      'border-radius': '40%',
    });
    expect(read('border-top-left-radius: 60%')).toEqual({});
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

  it('replaces a transform the CSSOM would drop', () => {
    const with_ = (transform: string, rotate: number) =>
      patchBoxAttrs(`x<div ${NBA} style="transform: ${transform}"></div>`, {
        rotate,
      });
    for (const broken of ['rotate(-2deg),', 'rotate()', 'rotate(5deg', 'foo']) {
      expect(with_(broken, 12), broken).toBe(
        `x<div ${NBA} style="transform: rotate(12deg)"></div>`,
      );
    }
    expect(with_('translate(calc(1em + 2px)) rotate(5deg)', 12)).toBe(
      `x<div ${NBA} style="transform: translate(calc(1em + 2px)) rotate(12deg)"></div>`,
    );
    expect(with_('scaleX(-1)', 12)).toBe(
      `x<div ${NBA} style="transform: scaleX(-1) rotate(12deg)"></div>`,
    );
  });

  it('takes out what would hide a value it sets', () => {
    const patch = (style: string, p: Parameters<typeof patchBoxAttrs>[1]) =>
      patchBoxAttrs(`x<div ${NBA} style="${style}"></div>`, p);
    expect(
      patch('background: linear-gradient(red, blue); color: red', {
        backgroundColor: '#123456',
      }),
    ).toBe(`x<div ${NBA} style="color: red; background-color: #123456"></div>`);
    expect(
      patch('justify-items: start; align-items: end', {alignItems: 'center'}),
    ).toBe(`x<div ${NBA} style="align-items: center"></div>`);
    expect(patch('align-content: start', {justifyContent: 'center'})).toBe(
      `x<div ${NBA} style="justify-content: center"></div>`,
    );
    expect(
      patch('border-radius: 40%; border-bottom-left-radius: 60%', {
        borderRadius: '1em',
      }),
    ).toBe(`x<div ${NBA} style="border-radius: 1em"></div>`);
    // All four corners would come back as a border-radius.
    expect(
      patch(
        'border-top-left-radius: 1px; border-top-right-radius: 1px; border-bottom-right-radius: 1px; border-bottom-left-radius: 1px; color: red',
        {borderRadius: null},
      ),
    ).toBe(`x<div ${NBA} style="color: red"></div>`);
  });

  it('keeps a shorthand when only taking a value out', () => {
    const text = `x<div ${NBA} style="background: linear-gradient(red, blue); background-color: red"></div>`;
    expect(patchBoxAttrs(text, {backgroundColor: null})).toBe(
      `x<div ${NBA} style="background: linear-gradient(red, blue)"></div>`,
    );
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
    expect(readWholeNoteStyle(text)).toEqual({
      ...NO_TEXT_SPACING,
      fontSize: null,
      fontPercent: 100,
      textAlign: null,
      fontFamily: null,
      whiteSpace: null,
      flip: null,
      soften: null,
      color: null,
    });
    const patched = patchWholeNoteStyle(text, {fontSize: '140%'});
    expect(patched).toBe(
      `<div style="font-size: 140%">Hi <b>there</b></div>${ATTRS}`,
    );
    expect(readWholeNoteStyle(patched)).toEqual({
      ...NO_TEXT_SPACING,
      fontSize: '140%',
      fontPercent: 140,
      textAlign: null,
      fontFamily: null,
      whiteSpace: null,
      flip: null,
      soften: null,
      color: null,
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

  it('puts an empty div where the text will go in a note with none', () => {
    const patched = patchWholeNoteStyle(ATTRS, {fontSize: '140%'});
    expect(patched).toBe(`<div style="font-size: 140%"></div>${ATTRS}`);
    expect(readWholeNoteStyle(patched).fontSize).toBe('140%');
  });

  it('works out the size the text is shown at', () => {
    const percent = (text: string) => readWholeNoteStyle(text).fontPercent;
    expect(percent('Hi')).toBe(100);
    expect(percent('<div style="font-size: 140%">Hi</div>')).toBe(140);
    expect(percent('<div style="font-size: 21px">Hi</div>')).toBe(150);
    expect(percent('<div style="font-size: 1.5em">Hi</div>')).toBe(150);
    expect(percent('<span style="font-size: x-large">Hi</span>')).toBe(171.4);
    expect(percent('<font size=5>Hi</font>')).toBe(171.4);
    expect(percent('<font size="+1">Hi</font>')).toBe(128.6);
    expect(percent('<h1>Hi</h1>')).toBe(200);
    // Through every element that holds all of the text.
    expect(
      percent(
        '<div style="font-size: 200%"><span style="font-size: 50%">Hi</span></div>',
      ),
    ).toBe(100);
    expect(
      percent(
        '<div style="font-size: 200%"><span style="font-size: 7px">Hi</span></div>',
      ),
    ).toBe(50);
    // Not through an element around part of it.
    expect(
      percent(
        '<div style="font-size: 200%">Hi <b style="font-size: 7px">there</b></div>',
      ),
    ).toBe(200);
    // Past what shows no text.
    expect(
      percent(
        '<div style="position: absolute; inset: 0"></div><br><span style="font-size: 7px">Hi</span><br>',
      ),
    ).toBe(50);
    expect(percent('<div style="font-size: 2rem">Hi</div>')).toBeNull();
    expect(percent('<div style="font-size: constructor">Hi</div>')).toBeNull();
  });

  it('reads the alignment of the innermost block that holds the text', () => {
    const align = (text: string) => readWholeNoteStyle(text).textAlign;
    expect(
      align('<div style="text-align: left"><p align="right">Hi</p></div>'),
    ).toBe('right');
    expect(
      align(
        '<div style="text-align: left"><span style="text-align: right">Hi</span></div>',
      ),
    ).toBe('left');
    expect(
      align('<div style="text-align: left">Hi</div><p>more</p>'),
    ).toBeNull();
  });

  it('takes the value off inner elements that hold all of the text', () => {
    expect(
      patchWholeNoteStyle(
        `<span style="font-size: 20px; color: red">Hi</span>${ATTRS}`,
        {fontSize: '140%'},
      ),
    ).toBe(
      `<div style="font-size: 140%"><span style="color: red">Hi</span></div>${ATTRS}`,
    );
    expect(
      patchWholeNoteStyle('<font size=5 color="red">Hi</font>', {
        fontSize: '140%',
      }),
    ).toBe('<div style="font-size: 140%"><font color="red">Hi</font></div>');
    expect(
      patchWholeNoteStyle(
        '<div style="font-size: 38px"><b><span style="font-size: 2em">Hi</span></b></div>',
        {fontSize: '140%'},
      ),
    ).toBe('<div style="font-size: 140%"><b><span>Hi</span></b></div>');
    // Parts keep theirs.
    expect(
      patchWholeNoteStyle(
        '<div style="font-size: 38px">Hi <b style="font-size: 7px">there</b></div>',
        {
          fontSize: '140%',
        },
      ),
    ).toBe(
      '<div style="font-size: 140%">Hi <b style="font-size: 7px">there</b></div>',
    );
    expect(
      patchWholeNoteStyle(
        '<div><p align="right" style="text-align: left; color: red">Hi</p></div>',
        {
          textAlign: null,
        },
      ),
    ).toBe('<div><p style="color: red">Hi</p></div>');
    // A size that comes with the tag stays, and the wrapper makes up for it.
    expect(patchWholeNoteStyle('<small>Hi</small>', {fontSize: '140%'})).toBe(
      '<div style="font-size: 168%"><small>Hi</small></div>',
    );
    expect(
      readWholeNoteStyle('<div style="font-size: 168%"><small>Hi</small></div>')
        .fontPercent,
    ).toBe(140);
    // Only what is set.
    expect(
      patchWholeNoteStyle(
        '<span style="font-size: 20px; text-align: left">Hi</span>',
        {
          textAlign: 'right',
        },
      ),
    ).toBe(
      '<div style="text-align: right"><span style="font-size: 20px">Hi</span></div>',
    );
  });

  it('sees the text div past every empty element at the edges', () => {
    const text = `${ATTRS}<div style="font-size: 38px">Hi</div>\n${ATTRS}${ATTRS}`;
    expect(readWholeNoteStyle(text).fontSize).toBe('38px');
    expect(patchWholeNoteStyle(text, {fontSize: '140%'})).toBe(
      `${ATTRS}<div style="font-size: 140%">Hi</div>\n${ATTRS}${ATTRS}`,
    );
    const open = `<div style="font-size: 38px">Hi</div><div ${NBA} style="color: red">`;
    expect(readWholeNoteStyle(open).fontSize).toBe('38px');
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

describe('markup closed out of order (v6.0 audit)', () => {
  // A live shape: the spans' close tags come after the div's. The div's
  // own close ended them, so the size on the inner span is the size of
  // all the text — what the read and the write both go by.
  const text = `<div ${NBA} style="background-color:#F9E3BC"><i><span style="font-family: comic"><span style="font-size: 300%">hug</i></div></span></span>`;

  it('reads the size the text is shown at', () => {
    expect(readWholeNoteStyle(text).fontPercent).toBe(300);
  });

  it('a size written reads back', () => {
    const sized = patchWholeNoteStyle(text, {fontSize: '140%'});
    expect(readWholeNoteStyle(sized).fontPercent).toBe(140);
    expect(patchWholeNoteStyle(sized, {fontSize: '140%'})).toBe(sized);
  });

  it('an alignment written reads back', () => {
    const aligned = patchWholeNoteStyle(text, {textAlign: 'left'});
    expect(readWholeNoteStyle(aligned).textAlign).toBe('left');
  });

  it('a close tag for an element outside is still not skipped', () => {
    const odd = '<span><div style="font-size: 200%">a</div></span>b';
    expect(readWholeNoteStyle(odd).fontPercent).toBe(100);
  });
});

describe('small shapes the corpus turned up (v6.0 audit)', () => {
  it('a commented-out box settings element is not found', () => {
    const text = `Hi<!-- <div ${NBA} style="background-color: red"></div> -->`;
    expect(findBoxAttrs(text)).toBeNull();
    expect(hasBoxSettings(text)).toBe(false);
  });

  it('taking the settings out of an element left open keeps what follows', () => {
    const text = `<b>Hi<div ${NBA} style="background-color: #ffffff"></b>`;
    expect(patchBoxAttrs(text, {backgroundColor: null})).toBe('<b>Hi</b>');
  });

  it('a transform that is no list of functions turns nothing', () => {
    const box = (transform: string) =>
      `x<div ${NBA} style="transform: ${transform}"></div>`;
    expect(readRotation(box('rotate(-2deg),'))).toEqual({
      declared: false,
      degrees: 0,
    });
    expect(readRotation(box('none rotate(5deg)')).degrees).toBe(0);
    expect(patchBoxAttrs(box('rotate(-2deg),'), {rotate: 10})).toBe(
      box('rotate(10deg)'),
    );
  });

  it('!important on a transform is read through and kept', () => {
    const box = (transform: string) =>
      `x<div ${NBA} style="transform: ${transform}"></div>`;
    const text = box('scale(2) rotate(5deg) !important');
    expect(readRotation(text)).toEqual({declared: true, degrees: 5});
    expect(patchBoxAttrs(text, {rotate: 10})).toBe(
      box('scale(2) rotate(10deg) !important'),
    );
    expect(patchBoxAttrs(text, {rotate: 0})).toBe(box('scale(2) !important'));
    expect(patchBoxAttrs(box('rotate(5deg)!IMPORTANT'), {rotate: 0})).toBe('x');
  });
});

describe('isBoxAddedOnly (v6.0 audit, C1)', () => {
  const BOX = `<div ${NBA} style="background-color: #ffffff"></div>`;

  it('the text as it was, plus an empty box settings element', () => {
    expect(isBoxAddedOnly('Hi <b>there</b>', `Hi <b>there</b>${BOX}`)).toBe(
      true,
    );
    expect(isBoxAddedOnly('Hi', `${BOX}Hi`)).toBe(true);
    expect(isBoxAddedOnly('', BOX)).toBe(true);
  });

  it('not when the text changed too, or the element holds it', () => {
    expect(isBoxAddedOnly('Hi', `Hi!${BOX}`)).toBe(false);
    expect(isBoxAddedOnly('Hi', `<div ${NBA}>Hi</div>`)).toBe(false);
    expect(isBoxAddedOnly('Hi', 'Hi')).toBe(false);
    expect(isBoxAddedOnly('Hi', 'Hi there')).toBe(false);
  });

  it('not for a note that already had one', () => {
    expect(isBoxAddedOnly(`Hi${BOX}`, `Hi${BOX}${BOX}`)).toBe(false);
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

describe('live note shapes (Task 6.5)', () => {
  describe.each(CORPUS_FIXTURES)('$name', f => {
    it('finds the element and reads the settings', () => {
      const found = findBoxAttrs(f.body);
      expect(
        found && {tagName: found.tagName, hasContent: found.hasContent},
      ).toEqual(f.element);
      expect(readBoxSettings(f.body)).toEqual(f.settings);
      expect(readWholeNoteStyle(f.body)).toEqual({
        ...NO_TEXT_SPACING,
        ...f.whole,
      });
    });

    it('sets a color and a level, keeping the rest', () => {
      const set = patchBoxAttrs(f.body, SET_PATCH);
      expect(set).toBe(f.set ?? f.body);
      const read = readBoxSettings(set);
      expect(read.level).toBe(3);
      expect(read.values).toEqual({
        ...f.settings.values,
        'background-color': '#123456',
      });
      expect(patchBoxAttrs(set, SET_PATCH)).toBe(set);
    });

    it('resets every setting', () => {
      const reset = patchBoxAttrs(f.body, RESET_PATCH);
      expect(reset).toBe(f.reset ?? f.body);
      expect(hasBoxSettings(reset)).toBe(false);
      expect(patchBoxAttrs(reset, RESET_PATCH)).toBe(reset);
    });

    it('sets the whole-note font size without touching the box', () => {
      const sized = patchWholeNoteStyle(f.body, {fontSize: WHOLE_FONT_SIZE});
      expect(sized).toBe(f.fontSize ?? f.body);
      expect(readWholeNoteStyle(sized)).toEqual({
        ...NO_TEXT_SPACING,
        ...f.wholeAfter,
      });
      expect(boxSettingsDiffer(f.body, sized)).toBe(false);
      expect(patchWholeNoteStyle(sized, {fontSize: WHOLE_FONT_SIZE})).toBe(
        sized,
      );
    });
  });
});

describe('readRotation (Task 6.19)', () => {
  const box = (transform: string) =>
    `x<div class="note-box-attributes" style="transform: ${transform}"></div>`;

  it('degrees, other units and their signs', () => {
    expect(readRotation(box('rotate(10deg)'))).toEqual({
      declared: true,
      degrees: 10,
    });
    expect(readRotation(box('rotate(-7.5deg)')).degrees).toBe(-7.5);
    expect(readRotation(box('rotate(0.25turn)')).degrees).toBe(90);
    expect(readRotation(box('rotate(100grad)')).degrees).toBe(90);
    expect(readRotation(box('rotate(1rad)')).degrees).toBe(57.3);
    expect(readRotation(box('rotate(335DEG)')).degrees).toBe(335);
  });

  it('no rotate(): 0, not declared', () => {
    expect(readRotation('plain')).toEqual({declared: false, degrees: 0});
    expect(readRotation(box('scale(2)'))).toEqual({
      declared: false,
      degrees: 0,
    });
  });

  it('rotate(0deg) and rotate(0) are declared rotations at 0', () => {
    expect(readRotation(box('rotate(0deg)'))).toEqual({
      declared: true,
      degrees: 0,
    });
    expect(readRotation(box('rotate(0)'))).toEqual({
      declared: true,
      degrees: 0,
    });
  });

  it('the first rotate() counts, as in Danbooru', () => {
    expect(
      readRotation(box('scale(2) rotate(5deg) rotate(9deg)')).degrees,
    ).toBe(5);
  });

  it('what the controls can’t read', () => {
    expect(readRotation(box('rotate(calc(1deg + 2deg))')).degrees).toBeNull();
    expect(readRotation(box('rotate(var(--a))')).degrees).toBeNull();
    expect(readRotation(box('rotate(10)')).degrees).toBeNull();
  });
});

describe('Mirror: transform of the whole note (Task 6.32)', () => {
  it('reads plain mirrors however they are written', () => {
    expect(flipOf(null)).toBeNull();
    expect(flipOf('')).toBeNull();
    expect(flipOf('none')).toBeNull();
    expect(flipOf('scaleX(-1)')).toBe('h');
    expect(flipOf(' ScaleX( -1 ) ')).toBe('h');
    expect(flipOf('scaleY(-1)')).toBe('v');
    expect(flipOf('scale(-1)')).toBe('both');
    expect(flipOf('scale(-1, -1)')).toBe('both');
    expect(flipOf('scale(-1, 1)')).toBe('h');
    expect(flipOf('scale(1,-1.0)')).toBe('v');
    expect(flipOf('scaleX(-1) scaleY(-1)')).toBe('both');
    expect(flipOf('scaleX(-1) scaleX(-1)')).toBeNull();
    expect(flipOf('scale(1)')).toBeNull();
  });

  it('anything else is not a mirror', () => {
    for (const value of [
      'rotate(6deg)',
      'scaleX(-1) rotate(6deg)',
      'scale(0)',
      'scaleY(0%)',
      'scaleX(1e3)',
      'scale(1px)',
      'scale()',
      'scaleX(calc(-1))',
      'scaleX(-1, 1)',
      'scale(-1, 1, 1)',
      'scaleX(-1) junk',
      'translate(1px) scaleX(-1)',
    ]) {
      expect(flipOf(value)).toBeUndefined();
    }
  });

  it('what it writes reads back', () => {
    for (const flip of ['h', 'v', 'both'] as const) {
      expect(flipOf(textTransform(flip))).toBe(flip);
    }
  });

  it('without a div: wraps the text in one, and unwraps it again', () => {
    const text = `Hi <b>there</b><div ${NBA}></div>`;
    const on = patchWholeNoteStyle(text, {flip: 'h'});
    expect(on).toBe(
      `<div style="transform: scaleX(-1)">Hi <b>there</b></div><div ${NBA}></div>`,
    );
    expect(readWholeNoteStyle(on).flip).toBe('h');
    expect(patchWholeNoteStyle(on, {flip: 'both'})).toBe(
      `<div style="transform: scale(-1)">Hi <b>there</b></div><div ${NBA}></div>`,
    );
    expect(patchWholeNoteStyle(on, {flip: null})).toBe(text);
    expect(patchWholeNoteStyle(text, {flip: null})).toBe(text);
  });

  it('joins the size on the same div and leaves it there', () => {
    const text = '<div style="font-size: 140%">Hi</div>';
    const on = patchWholeNoteStyle(text, {flip: 'v'});
    expect(on).toBe(
      '<div style="font-size: 140%; transform: scaleY(-1)">Hi</div>',
    );
    expect(readWholeNoteStyle(on)).toMatchObject({
      fontSize: '140%',
      flip: 'v',
    });
    expect(patchWholeNoteStyle(on, {flip: null})).toBe(text);
    // The size and alignment controls keep the mirror.
    expect(
      readWholeNoteStyle(patchWholeNoteStyle(on, {textAlign: 'left'})).flip,
    ).toBe('v');
  });

  it('inside a box settings element that holds the text (v6.0 audit)', () => {
    // That element's transform is the box's rotation: the mirror gets
    // a div of its own, so Rotate and Mirror never share a value.
    const text = `<div ${NBA} style="background-color: #ffffff">Hello</div>`;
    const on = patchWholeNoteStyle(text, {flip: 'h'});
    expect(on).toBe(
      `<div ${NBA} style="background-color: #ffffff"><div style="transform: scaleX(-1)">Hello</div></div>`,
    );
    expect(readWholeNoteStyle(on).flip).toBe('h');
    expect(readBoxSettings(on).values.transform).toBeUndefined();
    const turned = patchBoxAttrs(on, {rotate: 10});
    expect(readRotation(turned).degrees).toBe(10);
    expect(readWholeNoteStyle(turned).flip).toBe('h');
    expect(patchWholeNoteStyle(turned, {flip: null})).toBe(
      patchBoxAttrs(text, {rotate: 10}),
    );
    // A turned box still takes a mirror.
    const rotated = patchBoxAttrs(text, {rotate: 10});
    expect(readWholeNoteStyle(rotated).flip).toBeNull();
    const both = patchWholeNoteStyle(rotated, {flip: 'v', fontSize: '140%'});
    expect(readRotation(both).degrees).toBe(10);
    expect(readWholeNoteStyle(both)).toMatchObject({
      flip: 'v',
      fontSize: '140%',
    });
  });

  it('a div turned some other way reads as no mirror to set', () => {
    expect(
      readWholeNoteStyle('<div style="transform: rotate(6deg)">Hi</div>').flip,
    ).toBeUndefined();
    expect(readWholeNoteStyle('Hi').flip).toBeNull();
  });
});

describe('Soften: filter blur of the whole note (Task 7.16)', () => {
  it('wraps the text, and takes the blur out again', () => {
    const text = `Hi <b>there</b><div ${NBA}></div>`;
    const on = patchWholeNoteStyle(text, {soften: 0.05});
    expect(on).toBe(
      `<div style="filter: blur(0.05em)">Hi <b>there</b></div><div ${NBA}></div>`,
    );
    expect(readWholeNoteStyle(on).soften).toBe(0.05);
    expect(patchWholeNoteStyle(on, {soften: null})).toBe(text);
    expect(patchWholeNoteStyle(on, {soften: 0})).toBe(text);
    expect(patchWholeNoteStyle(text, {soften: 0})).toBe(text);
  });

  it('is written against the size of its element, and read back in base em', () => {
    const text = '<div style="font-size: 200%">Hi</div>';
    const on = patchWholeNoteStyle(text, {soften: 0.05});
    expect(on).toBe(
      '<div style="font-size: 200%; filter: blur(0.025em)">Hi</div>',
    );
    expect(readWholeNoteStyle(on).soften).toBeCloseTo(0.05, 6);
    expect(
      readWholeNoteStyle(
        '<div style="font-size: 28px; filter: blur(0.1em)">Hi</div>',
      ).soften,
    ).toBeCloseTo(0.2, 6);
  });

  it('a new size keeps the blur the same on the image', () => {
    const on = patchWholeNoteStyle('Hi', {soften: 0.06});
    const bigger = patchWholeNoteStyle(on, {fontSize: '150%'});
    expect(bigger).toBe(
      '<div style="filter: blur(0.04em); font-size: 150%">Hi</div>',
    );
    expect(readWholeNoteStyle(bigger).soften).toBeCloseTo(0.06, 6);
    const back = patchWholeNoteStyle(bigger, {fontSize: null});
    expect(back).toBe('<div style="filter: blur(0.06em)">Hi</div>');
  });

  it('keeps the mirror and the size beside it', () => {
    const on = patchWholeNoteStyle('<div style="font-size: 140%">Hi</div>', {
      flip: 'h',
      soften: 0.07,
    });
    expect(readWholeNoteStyle(on)).toMatchObject({
      fontSize: '140%',
      flip: 'h',
    });
    expect(readWholeNoteStyle(on).soften).toBeCloseTo(0.07, 3);
    expect(
      readWholeNoteStyle(patchWholeNoteStyle(on, {flip: null})).soften,
    ).toBeCloseTo(0.07, 3);
  });

  it('inside a box settings element: on a div of its own, under its size', () => {
    // A filter on the element itself would blur its background too.
    const text = `<div ${NBA} style="background-color: #ffffff; font-size: 200%">Hello</div>`;
    const on = patchWholeNoteStyle(text, {soften: 0.05});
    expect(on).toBe(
      `<div ${NBA} style="background-color: #ffffff; font-size: 200%"><div style="filter: blur(0.025em)">Hello</div></div>`,
    );
    expect(readWholeNoteStyle(on).soften).toBeCloseTo(0.05, 6);
    expect(readBoxSettings(on).values['background-color']).toBe('#ffffff');
    expect(patchWholeNoteStyle(on, {soften: null})).toBe(text);
  });

  it('anything but a plain blur in em reads as one not to touch', () => {
    for (const filter of [
      'blur(1px)',
      'blur(0.1em) brightness(2)',
      'drop-shadow(0 0 1px red)',
      'blur(calc(1em))',
    ]) {
      expect(
        readWholeNoteStyle(`<div style="filter: ${filter}">Hi</div>`).soften,
      ).toBeUndefined();
    }
    expect(
      readWholeNoteStyle(
        '<div style="font-size: 1rem; filter: blur(0.1em)">Hi</div>',
      ).soften,
    ).toBeUndefined();
    expect(
      readWholeNoteStyle('<div style="filter: none">Hi</div>').soften,
    ).toBeNull();
    expect(
      readWholeNoteStyle('<div style="filter: blur(0em)">Hi</div>').soften,
    ).toBeNull();
  });

  it('refuses a softening that is no length', () => {
    expect(() => patchWholeNoteStyle('Hi', {soften: -1})).toThrow(RangeError);
    expect(() => patchWholeNoteStyle('Hi', {soften: NaN})).toThrow(RangeError);
  });
});

describe('No wrap: white-space of the whole note (Task 6.20)', () => {
  const ON = {whiteSpace: 'nowrap'};
  const OFF = {whiteSpace: null};

  it('without a div: wraps the text in one, and unwraps it again', () => {
    const text = `Hi <b>there</b><div ${NBA}></div>`;
    const on = patchWholeNoteStyle(text, ON);
    expect(on).toBe(
      `<div style="white-space: nowrap">Hi <b>there</b></div><div ${NBA}></div>`,
    );
    expect(readWholeNoteStyle(on).whiteSpace).toBe('nowrap');
    expect(patchWholeNoteStyle(on, OFF)).toBe(text);
    expect(patchWholeNoteStyle(text, OFF)).toBe(text);
  });

  it('with the font size only: joins it on the same div', () => {
    const text = '<div style="font-size: 140%">Hi</div>';
    const on = patchWholeNoteStyle(text, ON);
    expect(on).toBe(
      '<div style="font-size: 140%; white-space: nowrap">Hi</div>',
    );
    expect(readWholeNoteStyle(on)).toMatchObject({
      fontSize: '140%',
      whiteSpace: 'nowrap',
    });
    expect(patchWholeNoteStyle(on, OFF)).toBe(text);
  });

  it('keeps what elements inside give themselves', () => {
    const text =
      '<div style="font-size: 140%"><span style="white-space: pre">a  b</span></div>';
    const on = patchWholeNoteStyle(text, ON);
    expect(on).toBe(
      '<div style="font-size: 140%; white-space: nowrap"><span style="white-space: pre">a  b</span></div>',
    );
    expect(patchWholeNoteStyle(on, OFF)).toBe(text);
    // The whole-note value is the div's alone.
    expect(readWholeNoteStyle(text).whiteSpace).toBeNull();
  });

  it('reads another value as it is and keeps it', () => {
    const text = '<div style="white-space: Pre-Wrap">Hi</div>';
    expect(readWholeNoteStyle(text).whiteSpace).toBe('pre-wrap');
    expect(patchWholeNoteStyle(text, {textAlign: 'left'})).toBe(
      '<div style="white-space: Pre-Wrap; text-align: left">Hi</div>',
    );
  });

  it('refuses a value Danbooru would drop', () => {
    expect(() =>
      patchWholeNoteStyle('Hi', {whiteSpace: 'x;color:red'}),
    ).toThrow(RangeError);
  });
});

describe('box position (Task 6.20)', () => {
  const at = (style: string) => `Hi<div ${NBA} style="${style}"></div>`;

  it('is the center without declarations', () => {
    expect(readBoxPosition('Hi')).toEqual({h: 1, v: 1});
  });

  it('reads the start and end keywords', () => {
    expect(
      readBoxPosition(at('justify-content: flex-start; align-items: end')),
    ).toEqual({h: 0, v: 2});
    expect(
      readBoxPosition(at('justify-content: RIGHT; align-items: self-start')),
    ).toEqual({h: 2, v: 0});
    expect(readBoxPosition(at('justify-content: safe center'))).toEqual({
      h: 1,
      v: 1,
    });
  });

  it('has no place for other values', () => {
    expect(
      readBoxPosition(
        at('justify-content: space-between; align-items: stretch'),
      ),
    ).toEqual({h: null, v: null});
  });

  it('writes flex-start / flex-end and takes the center out', () => {
    expect(boxPositionPatch(0, 2)).toEqual({
      justifyContent: 'flex-start',
      alignItems: 'flex-end',
    });
    expect(boxPositionPatch(1, 1)).toEqual({
      justifyContent: null,
      alignItems: null,
    });
    const placed = patchBoxAttrs('Hi', boxPositionPatch(2, 0));
    expect(readBoxPosition(placed)).toEqual({h: 2, v: 0});
    expect(
      readBoxPosition(patchBoxAttrs(placed, boxPositionPatch(1, 1))),
    ).toEqual({h: 1, v: 1});
  });
});

describe('fontSizePercent (Task 6.20)', () => {
  it('reads the units against the 14px base', () => {
    expect(fontSizePercent('150%')).toBe(150);
    expect(fontSizePercent('1.25em')).toBe(125);
    expect(fontSizePercent('21px')).toBe(150);
    expect(fontSizePercent('large')).toBe(128.6);
    expect(fontSizePercent(' 200% !important')).toBe(200);
  });

  it('has no number for what it can’t work out', () => {
    expect(fontSizePercent('2rem')).toBeNull();
    expect(fontSizePercent('calc(1em + 2px)')).toBeNull();
    expect(fontSizePercent('smaller')).toBeNull();
  });
});

describe('mirrorBoxPatch (Task 6.32)', () => {
  const box = (style: string) =>
    `Hi<div class="note-box-attributes" style="${style}"></div>`;

  it('nothing to flip: an empty patch', () => {
    expect(mirrorBoxPatch('Hi', 'h')).toEqual({});
    expect(mirrorBoxPatch(box('border-radius: 50%'), 'both')).toEqual({});
    expect(mirrorBoxPatch(box('transform: rotate(0deg)'), 'h')).toEqual({});
  });

  it('elliptical corners keep their own shape on the other side', () => {
    expect(
      mirrorBoxPatch(box('border-radius: 10px 0 0 0 / 20px 0 0 0'), 'h'),
    ).toEqual({borderRadius: '0 10px 0 0 / 0 20px 0 0'});
    expect(
      mirrorBoxPatch(box('border-radius: 10px 0 0 0 / 20px 0 0 0'), 'v'),
    ).toEqual({borderRadius: '0 0 0 10px / 0 0 0 20px'});
  });

  it('corner longhands are read with the shorthand', () => {
    expect(
      mirrorBoxPatch(box('border-radius: 0; border-top-left-radius: 1em'), 'h'),
    ).toEqual({borderRadius: '0 1em 0 0'});
  });

  it('the angle in another unit turns back in degrees', () => {
    expect(mirrorBoxPatch(box('transform: rotate(0.1turn)'), 'v')).toEqual({
      rotate: -36,
    });
  });

  it('places that are not an end stay', () => {
    expect(
      mirrorBoxPatch(
        box('justify-content: space-between; align-items: center'),
        'both',
      ),
    ).toEqual({});
  });

  it('what it can’t read: null', () => {
    expect(
      mirrorBoxPatch(box('border-radius: calc(1em + 2px)'), 'h'),
    ).toBeNull();
    expect(
      mirrorBoxPatch(box('transform: rotate(calc(1deg + 2deg))'), 'h'),
    ).toBeNull();
    expect(
      mirrorBoxPatch(box('transform: rotate(calc(1deg + 2deg))'), 'both'),
    ).toEqual({});
  });

  it('flipping twice gives back the text', () => {
    const t = box(
      'border-radius: 4px 9px 0 20% / 3px 0 0 1em; transform: rotate(-7.5deg); justify-content: flex-end; align-items: flex-start',
    );
    for (const axis of ['h', 'v', 'both'] as const) {
      const once = patchBoxAttrs(t, mirrorBoxPatch(t, axis)!);
      expect(once).not.toBe(t);
      const twice = patchBoxAttrs(once, mirrorBoxPatch(once, axis)!);
      expect(readBoxSettings(twice)).toEqual(readBoxSettings(t));
    }
  });
});

describe('box settings read from odd values (Task 7.58)', () => {
  const read = (style: string) =>
    readBoxSettings(`Hi<div ${NBA} style="${style}"></div>`).values;

  it('keeps a background color whose alpha is no number', () => {
    expect(read('background-color: rgb(0 0 0 / foo)')).toEqual({
      'background-color': 'rgb(0 0 0 / foo)',
    });
  });

  it('keeps the radius as written when a corner after it can not be read', () => {
    expect(
      read('border-radius: calc(1px); border-top-left-radius: 5px'),
    ).toEqual({'border-radius': 'calc(1px)'});
    expect(
      read('border-radius: 1em; border-top-left-radius: 1px 2px 3px'),
    ).toEqual({'border-radius': '1em'});
    expect(read('border-radius: 1em; border-top-left-radius: foo')).toEqual({
      'border-radius': '1em',
    });
    expect(read('border-radius: 1em; border-top-left-radius: 2px foo')).toEqual(
      {'border-radius': '1em'},
    );
  });

  it('a rotation too large for a number is one the controls can not read', () => {
    const box = (transform: string) =>
      `x<div ${NBA} style="transform: ${transform}"></div>`;
    expect(readRotation(box('rotate(1e400deg)'))).toEqual({
      declared: true,
      degrees: null,
    });
  });

  it('important without its ! is no flag and leaves no transform list', () => {
    const box = (transform: string) =>
      `x<div ${NBA} style="transform: ${transform}"></div>`;
    expect(readRotation(box('rotate(5deg) important'))).toEqual({
      declared: false,
      degrees: 0,
    });
    expect(readRotation(box('rotate(5deg) ! important')).degrees).toBe(5);
  });

  it('a radius the controls can not read still counts as a setting', () => {
    const text = `A<div ${NBA} style="border-radius: calc(1px)"></div>`;
    expect(hasBoxSettings(text)).toBe(true);
    expect(
      boxSettingsDiffer(
        text,
        `B<div ${NBA} style="border-radius:  CALC(1px)"></div>`,
      ),
    ).toBe(false);
    expect(
      boxSettingsDiffer(
        text,
        `B<div ${NBA} style="border-radius: calc(2px)"></div>`,
      ),
    ).toBe(true);
  });
});

describe('Height: the stretch in the same transform (Task 7.61)', () => {
  const stretch = (t: string | null) => readTextTransform(t)?.stretch;

  it('reads a scale by any plain number, apart from the mirror', () => {
    expect(stretch(null)).toEqual({x: 1, y: 1});
    expect(stretch('scaleY(1.5)')).toEqual({x: 1, y: 1.5});
    expect(stretch('scaleY(150%)')).toEqual({x: 1, y: 1.5});
    expect(stretch('scale(.9, 1.6)')).toEqual({x: 0.9, y: 1.6});
    expect(stretch('scale(2)')).toEqual({x: 2, y: 2});
    expect(stretch('scaleY(1.5) scaleY(2)')).toEqual({x: 1, y: 3});
    expect(readTextTransform('scale(-1, 1.5)')).toEqual({
      flip: 'h',
      stretch: {x: 1, y: 1.5},
      slant: 0,
    });
    expect(readTextTransform('scaleY(-1.5)')).toEqual({
      flip: 'v',
      stretch: {x: 1, y: 1.5},
      slant: 0,
    });
    expect(stretch('scaleY(1.5) rotate(3deg)')).toBeUndefined();
  });

  it('writes the shortest form, which reads back', () => {
    expect(textTransform(null)).toBeNull();
    expect(textTransform('h')).toBe('scaleX(-1)');
    expect(textTransform('v')).toBe('scaleY(-1)');
    expect(textTransform('both')).toBe('scale(-1)');
    expect(textTransform(null, {x: 1, y: 1.5})).toBe('scaleY(1.5)');
    expect(textTransform(null, {x: 0.9, y: 1})).toBe('scaleX(0.9)');
    expect(textTransform('h', {x: 1, y: 1.5})).toBe('scale(-1, 1.5)');
    expect(textTransform('both', {x: 2, y: 2})).toBe('scale(-2)');
    for (const flip of [null, 'h', 'v', 'both'] as const) {
      const both = {flip, stretch: {x: 0.9, y: 1.55}, slant: 0};
      expect(readTextTransform(textTransform(flip, both.stretch))).toEqual(
        both,
      );
    }
  });

  it('height and mirror each keep the other', () => {
    const tall = patchWholeNoteStyle('Hi', {stretchY: 1.5});
    expect(tall).toBe('<div style="transform: scaleY(1.5)">Hi</div>');
    const both = patchWholeNoteStyle(tall, {flip: 'h'});
    expect(both).toBe('<div style="transform: scale(-1, 1.5)">Hi</div>');
    expect(patchWholeNoteStyle(both, {stretchY: 1})).toBe(
      '<div style="transform: scaleX(-1)">Hi</div>',
    );
    expect(patchWholeNoteStyle(both, {flip: null})).toBe(tall);
    expect(patchWholeNoteStyle(tall, {stretchY: null})).toBe('Hi');
  });

  it('a sideways scale written by hand stays', () => {
    const text = '<div style="transform: scale(0.9, 1.2)">Hi</div>';
    expect(patchWholeNoteStyle(text, {stretchY: 2})).toBe(
      '<div style="transform: scale(0.9, 2)">Hi</div>',
    );
  });

  it('inside a box settings element that holds the text: a div of its own', () => {
    const text = `<div ${NBA} style="transform: rotate(8deg)">Hi</div>`;
    const tall = patchWholeNoteStyle(text, {stretchY: 1.5});
    expect(tall).toBe(
      `<div ${NBA} style="transform: rotate(8deg)"><div style="transform: scaleY(1.5)">Hi</div></div>`,
    );
    expect(readBoxSettings(tall).values.transform).toBe('rotate(8deg)');
    expect(readWholeNoteStyle(tall).stretch.y).toBe(1.5);
  });

  it('a transform further in is told', () => {
    const of = (t: string) => readWholeNoteStyle(t).innerTransform;
    expect(of('<div><span style="transform: scaleY(2)">Hi</span></div>')).toBe(
      true,
    );
    expect(of('<div style="transform: scaleY(2)"><b>Hi</b></div>')).toBe(false);
    expect(of('<div><b style="transform: none">Hi</b></div>')).toBe(false);
  });

  it('refuses what is no factor', () => {
    for (const y of [0, -1, NaN, Infinity]) {
      expect(() => patchWholeNoteStyle('Hi', {stretchY: y})).toThrow(
        RangeError,
      );
      expect(() => patchWholeNoteStyle('Hi', {lineHeight: y})).toThrow(
        RangeError,
      );
    }
    expect(() => patchWholeNoteStyle('Hi', {letterSpacing: NaN})).toThrow(
      RangeError,
    );
  });
});

describe('Spacing and Line (Task 7.61)', () => {
  const spacing = (t: string) => readWholeNoteStyle(t).letterSpacing;
  const line = (t: string) => readWholeNoteStyle(t).lineHeight;

  it('reads the letter spacing in em of the size shown', () => {
    expect(spacing('Hi')).toBe(0);
    expect(spacing('<div style="letter-spacing: 0.1em">Hi</div>')).toBe(0.1);
    expect(spacing('<div style="letter-spacing: -.05em">Hi</div>')).toBe(-0.05);
    expect(spacing('<div style="letter-spacing: 1.4px">Hi</div>')).toBe(0.1);
    expect(spacing('<div style="letter-spacing: normal">Hi</div>')).toBe(0);
    expect(spacing('<div style="letter-spacing: 0">Hi</div>')).toBe(0);
    // A length set outside is inherited, not its em.
    expect(
      spacing(
        '<div style="letter-spacing: 0.1em"><span style="font-size: 200%">Hi</span></div>',
      ),
    ).toBe(0.05);
    // The innermost wins.
    expect(
      spacing(
        '<div style="letter-spacing: 1em"><b style="letter-spacing: 0.2em">Hi</b></div>',
      ),
    ).toBe(0.2);
    expect(
      spacing('<div style="letter-spacing: calc(1px + 1em)">Hi</div>'),
    ).toBeUndefined();
  });

  it('reads the line height as a factor', () => {
    expect(line('Hi')).toBeNull();
    expect(line('<div style="line-height: 1">Hi</div>')).toBe(1);
    expect(line('<div style="line-height: 90%">Hi</div>')).toBe(0.9);
    expect(line('<div style="line-height: 1.1em">Hi</div>')).toBe(1.1);
    expect(line('<div style="line-height: 21px">Hi</div>')).toBe(1.5);
    // Danbooru gives each element inside its own 1.25 again; the
    // tallest makes the line.
    const inner = (outer: string, own = '') =>
      `<div style="line-height: ${outer}"><b${own}>Hi</b></div>`;
    expect(line(inner('2'))).toBe(2);
    expect(line(inner('0.9'))).toBe(1.25);
    expect(line(inner('0.9', ' style="line-height: 0.9"'))).toBe(0.9);
    // A block of its own: what is around it doesn't count.
    expect(line('<div style="line-height: 2"><p>Hi</p></div>')).toBe(1.25);
    expect(line('<b style="line-height: 0.9">Hi</b>')).toBe(1.25);
    for (const value of ['normal', '0', 'calc(1 + 1)']) {
      expect(
        line(`<div style="line-height: ${value}">Hi</div>`),
      ).toBeUndefined();
    }
  });

  it('writes both on the div and takes them out again', () => {
    const on = patchWholeNoteStyle(`Hi<div ${NBA}></div>`, {
      letterSpacing: 0.1,
      lineHeight: 0.9,
    });
    expect(on).toContain('letter-spacing: 0.1em');
    expect(on).toContain('line-height: 0.9');
    expect(spacing(on)).toBe(0.1);
    expect(line(on)).toBe(0.9);
    expect(patchWholeNoteStyle(on, {letterSpacing: 0, lineHeight: null})).toBe(
      `Hi<div ${NBA}></div>`,
    );
  });

  it('takes the values that would win off the elements inside', () => {
    expect(
      patchWholeNoteStyle(
        '<div><b style="letter-spacing: 1em; line-height: 3">Hi</b></div>',
        {letterSpacing: null, lineHeight: 1},
      ),
    ).toBe(
      '<div style="line-height: 1"><b style="line-height: 1">Hi</b></div>',
    );
  });

  it('the line height goes on the elements inside, and off with it', () => {
    const text =
      'One <b>two</b> <span style="color: red">three</span> <tn>x</tn> ' +
      '<i style="line-height: 2">own</i> <sup>4</sup>';
    const on = patchWholeNoteStyle(text, {lineHeight: 0.9});
    expect(on).toBe(
      '<div style="line-height: 0.9">One <b style="line-height: 0.9">two</b> ' +
        '<span style="color: red; line-height: 0.9">three</span> <tn>x</tn> ' +
        '<i style="line-height: 2">own</i> <sup>4</sup></div>',
    );
    const more = patchWholeNoteStyle(on, {lineHeight: 1.1, textAlign: 'left'});
    expect(more.match(/line-height: 1\.1/g)).toHaveLength(3);
    expect(more).toContain('line-height: 2');
    expect(more).toContain('text-align: left');
    expect(patchWholeNoteStyle(on, {lineHeight: null})).toBe(text);
  });

  it('the spacing is written for the size the text is shown at', () => {
    const on = patchWholeNoteStyle(
      '<div style="text-align: left"><b style="font-size: 200%">Hi</b></div>',
      {letterSpacing: 0.1},
    );
    expect(on).toContain('letter-spacing: 0.2em');
    expect(spacing(on)).toBe(0.1);
  });

  it('a new font size keeps the same part of the letters', () => {
    const text =
      '<div style="letter-spacing: 0.2em"><b style="font-size: 200%">Hi</b></div>';
    const sized = patchWholeNoteStyle(text, {fontSize: '150%'});
    expect(spacing(text)).toBe(0.1);
    expect(spacing(sized)).toBe(0.1);
    expect(readWholeNoteStyle(sized).fontPercent).toBe(150);
  });
});

describe('Slant: skewY in the same transform (Task 7.62)', () => {
  const slant = (t: string) => readTextTransform(t)?.slant;

  it('reads the angle in every unit', () => {
    expect(slant('none')).toBe(0);
    expect(slant('skewY(16deg)')).toBe(16);
    expect(slant('SKEWY( -16.5DEG )')).toBe(-16.5);
    expect(slant('skewY(0)')).toBe(0);
    expect(slant('skewY(20grad)')).toBe(18);
    expect(slant('skewY(.05turn)')).toBe(18);
    expect(slant('skewY(0.2rad)')).toBeCloseTo(11.4592, 3);
    for (const value of [
      'skewY(16)',
      'skewY(16px)',
      'skewY(90deg)',
      'skewY(1deg, 2deg)',
      'skewY(calc(1deg))',
      'skewX(10deg)',
      'skew(10deg, 5deg)',
      'skewY(10deg) rotate(3deg)',
    ]) {
      expect(readTextTransform(value)).toBeUndefined();
    }
  });

  it('puts it together with a scale in either order, as CSS does', () => {
    expect(readTextTransform('skewY(16deg) scale(-1, 1.5)')).toEqual({
      flip: 'h',
      stretch: {x: 1, y: 1.5},
      slant: 16,
    });
    // Stretched after it was slanted: the lines are steeper.
    const after = readTextTransform('scaleY(2) skewY(16deg)')!;
    expect(after.stretch.y).toBe(2);
    expect(Math.tan((after.slant * Math.PI) / 180)).toBeCloseTo(
      2 * Math.tan((16 * Math.PI) / 180),
      4,
    );
    // Turned over after it was slanted: the other way.
    expect(slant('scaleX(-1) skewY(16deg)')).toBe(-16);
    expect(slant('skewY(16deg) skewY(-16deg)')).toBe(0);
  });

  it('writes it first, and it reads back with every other part', () => {
    expect(textTransform(null, undefined, 16)).toBe('skewY(16deg)');
    expect(textTransform('h', {x: 1, y: 1.5}, -8)).toBe(
      'skewY(-8deg) scale(-1, 1.5)',
    );
    for (const flip of [null, 'h', 'v', 'both'] as const) {
      for (const angle of [-80, -16, 0, 1, 45, 80]) {
        const all = {flip, stretch: {x: 0.9, y: 1.55}, slant: angle};
        expect(
          readTextTransform(textTransform(flip, all.stretch, angle)),
        ).toEqual(all);
      }
    }
  });

  it('slant, height and mirror each keep the others', () => {
    let text = patchWholeNoteStyle('Tako', {slant: 16});
    expect(text).toBe('<div style="transform: skewY(16deg)">Tako</div>');
    text = patchWholeNoteStyle(text, {stretchY: 1.3});
    expect(text).toContain('transform: skewY(16deg) scaleY(1.3)');
    text = patchWholeNoteStyle(text, {flip: 'h'});
    expect(text).toContain('transform: skewY(16deg) scale(-1, 1.3)');
    text = patchWholeNoteStyle(text, {slant: -5});
    expect(text).toContain('transform: skewY(-5deg) scale(-1, 1.3)');
    text = patchWholeNoteStyle(text, {slant: null});
    expect(text).toContain('transform: scale(-1, 1.3)');
    expect(patchWholeNoteStyle(text, {flip: null, stretchY: null})).toBe(
      'Tako',
    );
  });

  it('refuses an angle that has no line', () => {
    for (const angle of [90, -90, NaN, Infinity]) {
      expect(() => patchWholeNoteStyle('Hi', {slant: angle})).toThrow(
        RangeError,
      );
    }
  });
});
