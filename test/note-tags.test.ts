/**
 * Unit tests for src/utils/note-tags.ts. The expected results were
 * checked against Danbooru's own `NoteSanitizer.tag_errors`, and the
 * rendering in Chromium, on 100,000 random bodies and 5,000 live ones
 * (Task 7.67). Bodies closed out of order need a real HTML parser:
 * e2e `open-tags-are-closed`.
 */

import {closeNoteTags} from '../src/utils/note-tags';

describe('closeNoteTags', () => {
  it.each([
    'x',
    'I <3 you, 1 < 2 > 0',
    '<b\n>x</B >',
    'x<br>y<br/>z<hr>a<wbr>b',
    '<b title="<i>">x</b><!-- <i> -->',
    '<p>x<p>y',
    '<p>x<div>y</div>',
    '<ul><li>x<li>y</ul>',
    '<ul><li>x<ul><li>y</ul><li>z</ul>',
    '<ruby>x<rp>(<rt>y<rp>)</ruby>',
    '<ruby><rtc><rt>x</ruby>',
    '<div><p>x</div>',
    'x</b>',
    '<div>x</span></div>',
    '<b><div>x</div></b>',
  ])('leaves %j as it is', body => {
    expect(closeNoteTags(body)).toBe(body);
  });

  it.each([
    ['<b>x', '<b>x</b>'],
    ['<B title="</b>">x', '<B title="</b>">x</b>'],
    ['<div>x<i>y', '<div>x<i>y</i></div>'],
    ['<i>a</i> <i>b\r\nc', '<i>a</i> <i>b\r\nc</i>'],
    [
      '<b style=\'color: red\'>x<div class="note-box-attributes"></div>',
      '<b style=\'color: red\'>x<div class="note-box-attributes"></div></b>',
    ],
  ])('closes what %j leaves open at the end', (body, closed) => {
    expect(closeNoteTags(body)).toBe(closed);
    expect(closeNoteTags(closed)).toBe(closed);
  });

  it('leaves a body with more tags than Danbooru takes', () => {
    const body = '<b>'.repeat(251) + 'x';
    expect(closeNoteTags(body)).toBe(body);
  });
});
