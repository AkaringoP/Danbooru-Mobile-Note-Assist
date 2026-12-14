import {describe, expect, it} from 'vitest';
import {
  effectEntry,
  entryEffect,
  formatShadowEntry,
  joinTextShadow,
  parseTextShadow,
  readStrokeShape,
  recolorShadows,
  shadowHiddenByStroke,
  splitTextShadow,
  textShadowFits,
} from '../src/utils/text-shadow';

/** What the style panel's Stroke writes by default. */
const STROKE =
  '0 -1px 0 #ff0000, 1px 0 0 #ff0000, 0 1px 0 #ff0000, -1px 0 0 #ff0000';
const strokeOf = (value: string) =>
  splitTextShadow(value)!.stroke.map(formatShadowEntry).join(', ');
const shadowOf = (value: string) => {
  const s = splitTextShadow(value)!.shadow;
  return s && formatShadowEntry(s);
};

describe('parseTextShadow', () => {
  it('none and empty are no shadows', () => {
    expect(parseTextShadow('none')).toEqual([]);
    expect(parseTextShadow(' ')).toEqual([]);
  });

  it('reads the color before or after the lengths', () => {
    expect(
      parseTextShadow('#97C79C -0.08em 0.04em, 2px 2px 5px rgba(0, 0, 0, 0.5)'),
    ).toEqual([
      {
        x: {value: -0.08, unit: 'em'},
        y: {value: 0.04, unit: 'em'},
        blur: null,
        color: '#97C79C',
      },
      {
        x: {value: 2, unit: 'px'},
        y: {value: 2, unit: 'px'},
        blur: {value: 5, unit: 'px'},
        color: 'rgba(0, 0, 0, 0.5)',
      },
    ]);
  });

  it('a shadow without a color takes the text color', () => {
    expect(parseTextShadow('1px 0')![0].color).toBeNull();
  });

  it('what it can’t read is null', () => {
    expect(parseTextShadow('calc(1px + 1px) 0 black')).toBeNull();
    expect(parseTextShadow('1px black')).toBeNull();
    expect(parseTextShadow('1 1 black')).toBeNull();
    expect(parseTextShadow('1px 1px -2px black')).toBeNull();
    expect(parseTextShadow('1px 1px 0, , 2px 2px')).toBeNull();
  });
});

describe('splitTextShadow', () => {
  it('the Stroke alone is all stroke', () => {
    expect(splitTextShadow(STROKE)).toMatchObject({shadow: null});
    expect(strokeOf(STROKE)).toBe(STROKE);
  });

  it('a further shadow after the stroke is the shadow part', () => {
    const value = `${STROKE}, 0.1em 0.1em #000000`;
    expect(strokeOf(value)).toBe(STROKE);
    expect(shadowOf(value)).toBe('0.1em 0.1em #000000');
  });

  it('a glow behind a stroke is the shadow part', () => {
    const value = `${STROKE}, 0 0 0.15em #ffffff`;
    expect(shadowOf(value)).toBe('0 0 0.15em #ffffff');
  });

  it('one shadow alone is the shadow part, whatever wrote it', () => {
    expect(splitTextShadow('3px 3px #c24d00')).toEqual({
      stroke: [],
      shadow: parseTextShadow('3px 3px #c24d00')![0],
    });
  });

  it('reads strokes written by hand, eight ways and in em', () => {
    const eight =
      '-1px -1px 1px #000, 1px -1px 1px #000, -1px 1px 1px #000, 1px 1px 1px #000, -1px 0 1px #000, 0 -1px 1px #000, 1px 0 1px #000, 0 1px 1px #000';
    expect(splitTextShadow(eight)!.shadow).toBeNull();
    const em =
      '#000 -0.08em -0.04em, #000 -0.08em 0em, #000 -0.06em -0.06em, #000 0.08em 0.04em';
    expect(splitTextShadow(em)!.stroke).toHaveLength(4);
  });

  it('a stroke with a hand-written drop shadow after it', () => {
    const value =
      '-1px 0 1px #000, 1px 0 1px #000, 0 -1px 1px #000, 0 1px 1px #000, 3px 3px 0.5px #000';
    expect(shadowOf(value)).toBe('3px 3px 0.5px #000');
    expect(splitTextShadow(value)!.stroke).toHaveLength(4);
  });

  it('stacked glows and shadows of very different reach are left alone', () => {
    expect(
      splitTextShadow('0 0 10px white, 0 0 20px white, 0 0 30px white'),
    ).toBeNull();
    expect(
      splitTextShadow('1px 1px #000, 4px 4px #000, 1px -1px #000'),
    ).toBeNull();
    expect(splitTextShadow(`${STROKE}, 0.3px 0 #ff0000`)).toBeNull();
  });

  it('a short shadow that stands out from the stroke is the shadow', () => {
    // Another color, a blur, or (style panel strokes: straight sides)
    // a diagonal: none of it can be one more side of the stroke.
    for (const last of [
      '0.3px 0 #000',
      '0.5px 0 0.5px #ff0000',
      '0.07em 0.07em #ff0000',
      // Where a side already falls (within a quarter px): drawn on top.
      '0 0.07em #ff0000',
    ]) {
      expect(
        splitTextShadow(`${STROKE}, ${last}`)!.shadow,
        last,
      ).not.toBeNull();
    }
  });

  it('drawn like the stroke, in a side it lacks: part of the stroke', () => {
    const split = splitTextShadow('0 -1px #000, 1px 0 #000, 0 1px #000');
    expect(split!.shadow).toBeNull();
    expect(
      textShadowFits(split!.stroke, parseTextShadow('-1px 0 #000')![0]),
    ).toBe(false);
    expect(
      textShadowFits(split!.stroke, parseTextShadow('-1px 0 #fff')![0]),
    ).toBe(true);
    expect(textShadowFits([], parseTextShadow('-1px 0 #000')![0])).toBe(true);
  });

  it('the last shadow of a dense ring is one more of the ring', () => {
    // A live note's stroke: sixteen shadows, neighbours under a quarter
    // px apart. None of them is a shadow on top of a side.
    const ring =
      '-0.04em -0.02em #f6ead4, -0.04em 0em #f6ead4, -0.04em 0.02em #f6ead4, -0.0275em -0.0275em #f6ead4, -0.0275em 0.0275em #f6ead4, -0.02em -0.04em #f6ead4, -0.02em 0.04em #f6ead4, 0em -0.04em #f6ead4, 0em 0.04em #f6ead4, 0.02em -0.04em #f6ead4, 0.02em 0.04em #f6ead4, 0.0275em -0.0275em #f6ead4, 0.0275em 0.0275em #f6ead4, 0.04em -0.02em #f6ead4, 0.04em 0em #f6ead4, 0.04em 0.02em #f6ead4';
    const split = splitTextShadow(ring)!;
    expect(split.shadow).toBeNull();
    expect(split.stroke).toHaveLength(16);
    // A real shadow behind it is still the shadow part.
    expect(shadowOf(`${ring}, 0.1em 0.1em #f6ead4`)).toBe(
      '0.1em 0.1em #f6ead4',
    );
    expect(shadowOf(`${ring}, 0 0.03em #000000`)).toBe('0 0.03em #000000');
  });

  it('none splits into nothing', () => {
    expect(splitTextShadow('none')).toEqual({stroke: [], shadow: null});
  });
});

describe('joining and recoloring', () => {
  it('stroke first, then the shadow; nothing is empty', () => {
    const {stroke} = splitTextShadow(STROKE)!;
    const shadow = effectEntry({x: 0.1, y: 0.1, blur: 0, color: '#000000'});
    expect(joinTextShadow(stroke, shadow)).toBe(
      `${STROKE}, 0.1em 0.1em #000000`,
    );
    expect(joinTextShadow([], null)).toBe('');
  });

  it('recoloring keeps reach and blur', () => {
    const {stroke} = splitTextShadow(STROKE)!;
    expect(joinTextShadow(recolorShadows(stroke, '#00ff00'), null)).toBe(
      STROKE.replace(/#ff0000/g, '#00ff00'),
    );
  });
});

describe('the Shadow row’s entry', () => {
  it('is written in em, rounded, the color lowercased', () => {
    expect(
      formatShadowEntry(
        effectEntry({x: -0.1, y: 0.30000001, blur: 0.05, color: '#ABCDEF'}),
      ),
    ).toBe('-0.1em 0.3em 0.05em #abcdef');
    expect(
      formatShadowEntry(
        effectEntry({x: -0, y: 0, blur: 0.15, color: '#000000'}),
      ),
    ).toBe('0 0 0.15em #000000');
  });

  it('refuses what isn’t a number or a six-digit hex', () => {
    expect(() =>
      effectEntry({x: NaN, y: 0, blur: 0, color: '#000000'}),
    ).toThrow(RangeError);
    expect(() => effectEntry({x: 0, y: 0, blur: 0, color: 'red;x:y'})).toThrow(
      RangeError,
    );
    expect(() => effectEntry({x: 0, y: 0, blur: -1, color: '#000000'})).toThrow(
      RangeError,
    );
  });

  it('reads one back in em at 14px, with an opaque color', () => {
    expect(entryEffect(parseTextShadow('2.8px 1.4px 0 white')![0])).toEqual({
      x: 0.2,
      y: 0.1,
      blur: 0,
      color: '#ffffff',
    });
    expect(
      entryEffect(parseTextShadow('0.1em 0.1em rgba(0,0,0,0.5)')![0]).color,
    ).toBeNull();
  });
});

describe('readStrokeShape', () => {
  const read = (v: string) => readStrokeShape(parseTextShadow(v)!);

  it('reads the picker’s strokes back: color, thickness, sides', () => {
    expect(read(STROKE)).toEqual({
      color: '#ff0000',
      shape: {thickness: 1, sides: ['top', 'right', 'bottom', 'left']},
    });
    expect(read('-2px 0 0 #00f, 0 2px 0 #00f')).toEqual({
      color: '#0000ff',
      shape: {thickness: 2, sides: ['bottom', 'left']},
    });
  });

  it('other shapes keep the color but no shape', () => {
    for (const v of [
      '1px 1px #000, -1px -1px #000', // diagonal
      '0 -1px #000, 2px 0 #000', // two thicknesses
      '0 -0.1em #000, 0.1em 0 #000', // em
      '0 -4px #000, 4px 0 #000', // past 3px
      '0 -1px 1px #000, 1px 0 1px #000', // blurred
      '0 1px #000, 0 1px #000', // one side twice
    ]) {
      expect(read(v), v).toEqual({color: '#000000', shape: null});
    }
  });

  it('mixed or translucent colors: no color', () => {
    expect(read('0 -1px #000, 1px 0 #fff').color).toBeNull();
    expect(
      read('0 -1px rgba(0,0,0,0.5), 1px 0 rgba(0,0,0,0.5)').color,
    ).toBeNull();
  });
});

describe('shadowHiddenByStroke', () => {
  const one = (v: string) => parseTextShadow(v)![0];
  const stroke = (v: string) => parseTextShadow(v)!;
  const RIGHT_DOWN = '1px 0 0 #ab47bc, 0 1px 0 #ab47bc';

  it('the phone case: 0.07em at 15px reaches about as far as a 1px stroke', () => {
    const shadow = one('0.07em 0.07em 0.06em #000000');
    expect(shadowHiddenByStroke(stroke(RIGHT_DOWN), shadow, 15)).toBe(true);
    // Twice the size: 2px out plus the blur, past the stroke.
    expect(shadowHiddenByStroke(stroke(RIGHT_DOWN), shadow, 28)).toBe(false);
  });

  it('a side the stroke doesn’t cover shows the shadow', () => {
    expect(
      shadowHiddenByStroke(stroke('0 -1px #f00'), one('0 1px #000'), 14),
    ).toBe(false);
    // Down-right behind a stroke on the right only: shows below.
    expect(
      shadowHiddenByStroke(stroke('1px 0 #f00'), one('1px 1px #000'), 14),
    ).toBe(false);
  });

  it('a glow shows when its blur spills past the stroke on every side', () => {
    expect(
      shadowHiddenByStroke(stroke(STROKE), one('0 0 0.3em #000'), 14),
    ).toBe(false);
    expect(shadowHiddenByStroke(stroke(STROKE), one('0 0 1px #000'), 14)).toBe(
      true,
    );
  });

  it('no stroke, or no font size: never hidden', () => {
    expect(shadowHiddenByStroke([], one('1px 1px #000'), 14)).toBe(false);
    expect(shadowHiddenByStroke(stroke(STROKE), one('0 0 1px #000'), 0)).toBe(
      false,
    );
  });
});
