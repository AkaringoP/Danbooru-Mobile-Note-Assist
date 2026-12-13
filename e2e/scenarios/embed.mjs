// Embed view scenarios (v6.0).
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {
  DRAFT_KEY,
  center,
  createConfirmedNote,
  goHidden,
  gotoPost,
  openArcMenu,
  tapArcItem,
  touchDrag,
  withPage,
} from '../lib.mjs';

/** Pre-script: collects long tasks and counts style and rect reads. */
const WATCH_MAIN_THREAD = `
  window.__lt = [];
  new PerformanceObserver(l => {
    for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration));
  }).observe({type: 'longtask', buffered: true});
  window.__reads = 0;
  const __cs = window.getComputedStyle;
  window.getComputedStyle = function (...a) {
    window.__reads++;
    return __cs.apply(this, a);
  };
  const __r = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    window.__reads++;
    return __r.call(this);
  };
`;

const state = page =>
  page.evaluate(() => ({
    active: document.body.classList.contains('dmna-mode-active'),
    icon: document.getElementById('dmna-float-btn').textContent,
    boxes: document.querySelectorAll('.dmna-note-box').length,
    toast:
      document.querySelector('#dmna-toast.show .dmna-toast-msg')?.textContent ??
      null,
  }));

const BOX_ATTRS = (style, cls = '') =>
  `<div class="note-box-attributes${cls && ' ' + cls}" style="${style}"></div>`;

/** One page note of every kind the preview has to draw like Danbooru. */
const MATCH_NOTES = [
  {id: 101, x: 100, y: 100, width: 400, height: 200, body: 'Hello'},
  {
    id: 102,
    x: 600,
    y: 100,
    width: 500,
    height: 260,
    body:
      'Line one\nLine two' +
      BOX_ATTRS('background-color: #ffffff; border-radius: 1em;', 'level-2'),
  },
  {
    id: 103,
    x: 100,
    y: 500,
    width: 600,
    height: 220,
    body:
      BOX_ATTRS('transform: rotate(15deg); background-color: #fabdfe;') +
      'Turned',
  },
  // Turned past the right edge: Danbooru moves it back, out-of-bounds.
  {
    id: 104,
    x: 1700,
    y: 500,
    width: 300,
    height: 150,
    body:
      'Edge' +
      BOX_ATTRS('transform: rotate(30deg); background-color: #000000;'),
  },
  // Too wide to turn (2043 px across at 45°): drawn unturned.
  {
    id: 105,
    x: 0,
    y: 1900,
    width: 1990,
    height: 900,
    body:
      'Wide' +
      BOX_ATTRS('transform: rotate(45deg); background-color: #eeeeee;'),
  },
  {
    id: 106,
    x: 1200,
    y: 900,
    width: 500,
    height: 300,
    body:
      'See-through' +
      BOX_ATTRS('background-color: rgba(0, 0, 0, 0.5); border-radius: 50%;'),
  },
  {
    id: 107,
    x: 100,
    y: 900,
    width: 700,
    height: 300,
    body:
      BOX_ATTRS(
        'justify-content: flex-start; align-items: flex-end; background-color: #000000;',
      ) + '<span style="color: #ffffff; font-size: 150%">Corner</span>',
  },
  {
    id: 108,
    x: 100,
    y: 1300,
    width: 900,
    height: 550,
    body:
      '<p style="margin: 8px; padding: 4px; letter-spacing: 2px; line-height: 1.5">Para</p>' +
      '<font size="5">Big</font><tn>A note</tn><ul><li>one</li><li>two</li></ul>' +
      '<ruby>本<rt>hon</rt></ruby> <small>s</small><sub>2</sub><sup>3</sup>' +
      '<code>c</code><div style="font-size: 20px">px</div>' +
      BOX_ATTRS('background-color: #ffffee;'),
  },
  // Two overlapping notes: the level puts the earlier one on top.
  {
    id: 109,
    x: 1100,
    y: 1300,
    width: 600,
    height: 400,
    body: 'Level 3' + BOX_ATTRS('background-color: #aaccff;', 'level-3'),
  },
  {
    id: 110,
    x: 1300,
    y: 1500,
    width: 600,
    height: 350,
    body: 'Level 0' + BOX_ATTRS('background-color: #ffccaa;'),
  },
  // Partly outside the image: Danbooru draws it inside.
  {id: 111, x: 1950, y: 1100, width: 200, height: 100, body: 'Out'},
  {
    id: 112,
    x: 1200,
    y: 100,
    width: 500,
    height: 200,
    body:
      'Scaled' +
      BOX_ATTRS('transform: scale(2) rotate(10deg); border-radius: 10px 30%;'),
  },
  {
    id: 113,
    x: 1200,
    y: 330,
    width: 400,
    height: 120,
    body:
      'Zero' + BOX_ATTRS('transform: rotate(0deg); background-color: #ffffff;'),
  },
];

/**
 * In-page helpers: `read` takes what a note box shows (its place in
 * the container, the five copied properties, level and out-of-bounds,
 * and every element inside it), `diff` counts differing pixels.
 */
const MATCH_HELPERS = () => {
  const r2 = v => Math.round(v * 100) / 100;
  const LEVELS = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'];
  const look = (box, i) => {
    const c = document.querySelector('.note-container').getBoundingClientRect();
    const r = box.getBoundingClientRect();
    const cs = getComputedStyle(box);
    const inner = box.querySelector(':scope > .note-box-inner-border');
    return {
      id:
        box.dataset.noteId ??
        document.querySelectorAll('#notes article')[i].dataset.id,
      rect: [r.left - c.left, r.top - c.top, r.width, r.height].map(r2),
      background: cs.backgroundColor,
      radius: cs.borderRadius,
      transform: cs.transform,
      justify: cs.justifyContent,
      align: cs.alignItems,
      z: cs.zIndex,
      fontSize: cs.fontSize,
      color: cs.color,
      classes: [...box.classList]
        .filter(k => LEVELS.includes(k) || k === 'out-of-bounds')
        .join(' '),
      inside: [inner, ...inner.querySelectorAll('*')].map(e => {
        const s = getComputedStyle(e);
        const b = e.getBoundingClientRect();
        return [
          e.tagName,
          e.getAttribute('style'),
          s.fontSize,
          s.lineHeight,
          s.letterSpacing,
          s.margin,
          s.padding,
          s.color,
          ...[b.left - r.left, b.top - r.top, b.width, b.height].map(r2),
        ].join(' ; ');
      }),
    };
  };
  window.__match = {
    read: selector => [...document.querySelectorAll(selector)].map(look),
    async diff(a, b) {
      const load = async s =>
        createImageBitmap(
          await (await fetch('data:image/png;base64,' + s)).blob(),
        );
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      if (ia.width !== ib.width || ia.height !== ib.height) {
        return `sizes ${ia.width}×${ia.height} and ${ib.width}×${ib.height}`;
      }
      const data = img => {
        const c = new OffscreenCanvas(img.width, img.height);
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        return x.getImageData(0, 0, img.width, img.height).data;
      };
      const [da, db] = [data(ia), data(ib)];
      let n = 0;
      const box = [Infinity, Infinity, -1, -1];
      for (let i = 0; i < da.length; i += 4) {
        // An anti-aliased edge can come out a few levels apart in
        // another raster tile (13 seen); a color off by more is not that.
        if (
          Math.abs(da[i] - db[i]) > 16 ||
          Math.abs(da[i + 1] - db[i + 1]) > 16 ||
          Math.abs(da[i + 2] - db[i + 2]) > 16
        ) {
          n++;
          const x = (i / 4) % ia.width;
          const y = Math.floor(i / 4 / ia.width);
          box[0] = Math.min(box[0], x);
          box[1] = Math.min(box[1], y);
          box[2] = Math.max(box[2], x);
          box[3] = Math.max(box[3], y);
        }
      }
      return n ? `${n} px in ${box.join(',')} (device px)` : '';
    },
  };
};

/**
 * Asserts two screenshots are the same. With DMNA_SHOTS=<dir> set,
 * writes both there.
 */
async function samePixels(page, where, native, ours) {
  if (process.env.DMNA_SHOTS) {
    const name = where.replace(/\W+/g, '-');
    for (const [kind, png] of [
      ['native', native],
      ['ours', ours],
    ]) {
      writeFileSync(
        `${process.env.DMNA_SHOTS}/${name}-${kind}.png`,
        Buffer.from(png, 'base64'),
      );
    }
  }
  const differ = await page.evaluate(
    ([a, b]) => window.__match.diff(a, b),
    [native, ours],
  );
  assert.equal(differ, '', `${where}: pixels differ`);
}

/** The image and its notes, as a base64 PNG. */
async function shot(page) {
  await page.evaluate(
    () =>
      new Promise(r => {
        document.body.classList.add('match-shot');
        requestAnimationFrame(() => requestAnimationFrame(r));
      }),
  );
  const clip = await page.evaluate(() => {
    const r = document.querySelector('.note-container').getBoundingClientRect();
    return {
      x: r.left + scrollX,
      y: r.top + scrollY,
      width: r.width,
      height: r.height,
    };
  });
  const png = await page.screenshot({fullPage: true, clip});
  await page.evaluate(() => document.body.classList.remove('match-shot'));
  return png.toString('base64');
}

/** Waits until every preview box shows its page HTML. */
async function waitForPreviews(page) {
  await page.waitForFunction(
    n =>
      document.querySelectorAll(
        '#dmna-embed-layer > .note-box:not(.dmna-embed-unconfirmed)',
      ).length === n,
    MATCH_NOTES.length,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
}

export default [
  {
    name: 'arc-menu-on-screen',
    task: '6.8',
    title: 'All three arc items stay on screen at the button drag limits',
    run: async () => {
      // Pixel 7: 412 × 839 CSS px. The two corners the drag clamp allows.
      for (const [x, y] of [
        [25, 20],
        [412 - 110, 839 - 110],
      ]) {
        await withPage(
          {
            page: {
              preScript: `localStorage.setItem('dmna_btn_margin_x', '${x}');
                localStorage.setItem('dmna_btn_margin_y', '${y}');`,
            },
          },
          async ({page}) => {
            await gotoPost(page);
            await openArcMenu(page);
            const r = await page.evaluate(() => ({
              w: window.innerWidth,
              h: window.innerHeight,
              items: [...document.querySelectorAll('.dmna-menu-item')].map(
                el => {
                  const b = el.getBoundingClientRect();
                  return {
                    action: el.dataset.action,
                    left: b.left,
                    top: b.top,
                    right: b.right,
                    bottom: b.bottom,
                  };
                },
              ),
            }));
            assert.deepEqual(
              r.items.map(i => i.action),
              ['confirm', 'edit', 'embed'],
            );
            for (const i of r.items) {
              const where = `${i.action} at margins ${x}/${y}`;
              assert.ok(
                i.left >= 0 && i.top >= 0,
                `${where}: ${JSON.stringify(i)}`,
              );
              assert.ok(
                i.right <= r.w && i.bottom <= r.h,
                `${where}: ${JSON.stringify(i)}`,
              );
            }
          },
        );
      }
    },
  },
  {
    name: 'embed-layer-cascade',
    task: '6.9',
    title:
      'Preview boxes stay shown over Danbooru’s hide-notes and editing rules',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 200, y: 400, width: 900, height: 600, body: 'note'},
          ],
          page: {embedded: true, nativeNotes: true},
        },
        async ({page}) => {
          await gotoPost(page);
          await page.waitForSelector('.embedded-notes .note-box');
          await tapArcItem(page, 'embed');
          await page.waitForSelector('.dmna-embed-box');
          const look = () =>
            page.evaluate(() => {
              const pick = el => {
                const cs = getComputedStyle(el);
                return {
                  display: cs.display,
                  visibility: cs.visibility,
                  opacity: cs.opacity,
                  pointerEvents: cs.pointerEvents,
                };
              };
              return {
                ours: pick(document.querySelector('.dmna-embed-box')),
                native: pick(
                  document.querySelector('.embedded-notes .note-box'),
                ),
                layerZ: getComputedStyle(
                  document.getElementById('dmna-embed-layer'),
                ).zIndex,
              };
            });

          const plain = await look();
          assert.equal(
            plain.native.display,
            'none',
            'native box in active mode',
          );
          assert.notEqual(plain.ours.display, 'none', 'preview box display');
          assert.equal(plain.ours.visibility, 'visible');
          assert.equal(plain.ours.opacity, '1');
          assert.equal(plain.ours.pointerEvents, 'none');
          assert.equal(plain.layerZ, '98');

          // What Danbooru's notes.js does on an image tap and in its editor.
          await page.evaluate(() => {
            document
              .querySelector('.note-container')
              .classList.add('hide-notes');
            document
              .querySelectorAll('.note-box')
              .forEach(el => el.classList.add('editing'));
          });
          const covered = await look();
          assert.deepEqual(
            covered.ours,
            plain.ours,
            'with hide-notes + editing',
          );
        },
      ),
  },
  {
    name: 'embed-enters-without-notes',
    task: '6.8',
    title:
      'Embed opens on a post without notes; switching views keeps notes and the draft',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);

        await tapArcItem(page, 'embed');
        let s = await state(page);
        assert.equal(s.active, true, 'active after Embed');
        assert.equal(s.icon, '🎨');
        assert.equal(s.toast, 'Embed mode on');

        // An empty tap makes a cover (Task 6.31); untouched, the next
        // tap takes it away.
        await page.touchscreen.tap(200, 300);
        await page.waitForTimeout(200);
        assert.equal((await state(page)).boxes, 1, 'boxes after Embed tap');
        await page.touchscreen.tap(300, 120);
        await page.waitForTimeout(200);
        assert.equal((await state(page)).boxes, 0, 'boxes after outside tap');

        await tapArcItem(page, 'edit');
        s = await state(page);
        assert.equal(s.active, true);
        assert.equal(s.icon, '✏️');
        assert.equal(s.toast, 'Edit mode on');

        await createConfirmedNote(page, 'kept across views');
        await goHidden(page);
        const draftBefore = await page.evaluate(
          key => JSON.parse(localStorage.getItem(key)).notes,
          DRAFT_KEY,
        );

        await tapArcItem(page, 'embed');
        await tapArcItem(page, 'edit');
        await goHidden(page);
        s = await state(page);
        assert.equal(s.boxes, 1, 'boxes after switching back');
        const draftAfter = await page.evaluate(
          key => JSON.parse(localStorage.getItem(key)).notes,
          DRAFT_KEY,
        );
        assert.deepEqual(draftAfter, draftBefore, 'draft notes');

        // The current view's item turns editing off (discard prompt).
        page.once('dialog', d => d.accept());
        await tapArcItem(page, 'edit');
        s = await state(page);
        assert.equal(s.active, false, 'idle after re-tapping Edit');
        assert.equal(s.icon, '📝');
      }),
  },
  {
    name: 'embed-preview-follows-notes',
    task: '6.12',
    title:
      'Embed draws each note over its box, in the state colors, and follows a drag',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 200, y: 400, width: 600, height: 400, body: 'on page'},
            {id: 8, x: 1000, y: 1400, width: 500, height: 300, body: 'newer'},
          ],
          // The page was drawn before note 8 changed; 8 comes first in it.
          page: {
            articles: [
              {id: 8, x: 1000, y: 1400, width: 500, height: 300, body: 'older'},
              {
                id: 7,
                x: 200,
                y: 400,
                width: 600,
                height: 400,
                body: 'on page',
                html: '<b>on page</b>',
              },
            ],
          },
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: `<i>${JSON.parse(req.postData()).note.body}</i>`,
                },
              }),
          },
        },
        async ({page, log}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForFunction(
            () =>
              document.querySelectorAll(
                '#dmna-embed-layer i, #dmna-embed-layer b',
              ).length === 2,
          );

          const look = () =>
            page.evaluate(() => {
              const rect = el => {
                const r = el.getBoundingClientRect();
                return [r.left, r.top, r.width, r.height].map(
                  v => Math.round(v * 2) / 2,
                );
              };
              return [...document.querySelectorAll('.dmna-embed-box')].map(
                p => {
                  const id = p.dataset.noteId;
                  const ours = document.querySelector(
                    `.dmna-note-box[data-note-id="${id}"]`,
                  );
                  const ps = getComputedStyle(p);
                  const os = getComputedStyle(ours);
                  return {
                    id,
                    html: p.firstElementChild.innerHTML.replace(
                      / [a-z]+="[^"]*"/g,
                      '',
                    ),
                    same:
                      JSON.stringify(rect(p)) === JSON.stringify(rect(ours)),
                    outline: `${ps.outlineStyle} ${ps.outlineColor}`,
                    border: `${os.borderTopStyle} ${os.borderTopColor}`,
                  };
                },
              );
            });

          // Page order (8 before 7); 7 from its article, 8 asked for
          // because its body is newer than the page.
          let boxes = await look();
          assert.deepEqual(
            boxes.map(b => [b.id, b.html]),
            [
              ['8', '<i>newer</i>'],
              ['7', '<b>on page</b>'],
            ],
          );
          const previews = log.filter(r => r.path === '/notes/preview.json');
          assert.equal(previews.length, 1, 'one preview request');
          assert.equal(JSON.parse(previews[0].body).note.body, 'newer');
          for (const b of boxes) {
            assert.ok(b.same, `preview ${b.id} sits on its box`);
            assert.equal(b.outline, 'dashed rgb(0, 115, 255)');
            assert.equal(b.border, 'solid rgba(0, 0, 0, 0)', 'MNA box hidden');
          }

          const c = await center(page, '.dmna-note-box[data-note-id="7"]');
          await page.touchscreen.tap(c.x, c.y);
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(250); // border-color transition
          boxes = await look();
          assert.equal(boxes[1].outline, 'solid rgb(255, 152, 0)', 'selected');
          assert.equal(
            boxes[1].border,
            'dashed rgb(255, 152, 0)',
            'handles box',
          );

          await touchDrag(page, c, {x: 40, y: 60});
          await page.waitForTimeout(100);
          boxes = await look();
          assert.ok(boxes[1].same, 'preview followed the drag');
          assert.equal(boxes[1].html, '<b>on page</b>');
          assert.equal(boxes[0].outline, 'dashed rgb(0, 115, 255)');

          await page.keyboard.press('Escape');
          await page.waitForSelector('#dmna-popover:not(.show)', {
            state: 'attached',
          });
          await tapArcItem(page, 'edit');
          const edit = await page.evaluate(() => ({
            layer: !!document.getElementById('dmna-embed-layer'),
            border: getComputedStyle(document.querySelector('.dmna-note-box'))
              .borderTopColor,
          }));
          assert.equal(edit.layer, false, 'layer gone in Edit');
          assert.notEqual(
            edit.border,
            'rgba(0, 0, 0, 0)',
            'boxes back in Edit',
          );
        },
      ),
  },
  {
    name: 'embed-text-preview-waits',
    task: '6.13',
    title:
      'Embed asks for typed text after a pause, for a style button at once, and Cancel shows the old text',
    run: () => {
      const asked = [];
      return withPage(
        {
          serverNotes: [
            {id: 7, x: 200, y: 400, width: 900, height: 400, body: 'on page'},
          ],
          page: {
            articles: [
              {
                id: 7,
                x: 200,
                y: 400,
                width: 900,
                height: 400,
                body: 'on page',
                html: '<b>on page</b>',
              },
            ],
          },
          api: {
            'POST /notes/preview.json': (route, req) => {
              const body = JSON.parse(req.postData()).note.body;
              asked.push({t: Date.now(), body});
              return route.fulfill({json: {sanitized_body: `<i>${body}</i>`}});
            },
          },
        },
        async ({page}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForSelector('#dmna-embed-layer b');
          const shown = () =>
            page.evaluate(() =>
              document
                .querySelector('.dmna-embed-box')
                .firstElementChild.innerHTML.replace(/ [a-z]+="[^"]*"/g, ''),
            );

          const c = await center(page, '.dmna-note-box[data-note-id="7"]');
          await page.touchscreen.tap(c.x, c.y);
          await page.waitForSelector('#dmna-popover.show');
          // The Embed popover opens on the Box tab (Task 6.15).
          await page.locator('.dmna-tab-btn[data-tab="text"]').tap();
          await page.focus('#dmna-popover-input');
          await page.keyboard.press('End');
          await page.keyboard.type(' more', {delay: 80});
          const typed = Date.now();
          assert.equal(asked.length, 0, 'nothing asked while typing');
          assert.equal(await shown(), '<b>on page</b>', 'old text kept');
          await page.waitForFunction(() =>
            document.querySelector('#dmna-embed-layer i'),
          );
          assert.deepEqual(
            asked.map(a => a.body),
            ['on page more'],
          );
          assert.ok(asked[0].t - typed >= 350, `asked after the pause`);
          assert.equal(await shown(), '<i>on page more</i>');

          // Past the queue's 500 ms spacing (Task 6.11), so the next
          // request's time is this task's alone.
          await page.waitForTimeout(600);
          await page.keyboard.press('Control+A');
          const aa = await center(page, '#dmna-popover-style-toggle');
          await page.touchscreen.tap(aa.x, aa.y);
          await page.waitForSelector('#dmna-style-popover.show');
          const b = await center(page, '.dmna-style-btn[data-tag="b"]');
          const pressed = Date.now();
          await page.touchscreen.tap(b.x, b.y);
          await page.waitForFunction(
            () => document.querySelectorAll('#dmna-embed-layer i b').length,
          );
          assert.equal(asked.length, 2);
          assert.equal(asked[1].body, '<b>on page more</b>');
          assert.ok(asked[1].t - pressed < 350, 'style asked at once');

          await page.evaluate(() =>
            document
              .querySelector('.dmna-popover-btn[data-action="cancel"]')
              .click(),
          );
          assert.equal(
            await shown(),
            '<b>on page</b>',
            'Cancel shows old text',
          );
          await page.waitForTimeout(800);
          assert.equal(asked.length, 2, 'nothing asked for the old text');
        },
      );
    },
  },
  {
    name: 'embed-many-notes',
    task: '6.12',
    title: 'Embed on a 1000-note post draws the previews without a long task',
    run: () => {
      const n = 1000;
      const serverNotes = Array.from({length: n}, (_, i) => ({
        id: 1000 + i,
        x: (i % 40) * 48,
        y: Math.floor(i / 40) * 90,
        width: 40,
        height: 60,
        body: 'n' + i,
      }));
      const articles = serverNotes.map(sn => ({
        ...sn,
        html:
          '<span style="font-size:120%">' +
          `<b>${sn.body}</b> <i>x</i> <u>y</u></span>`,
      }));
      return withPage(
        {serverNotes, page: {articles, preScript: WATCH_MAIN_THREAD}},
        async ({page}) => {
          await gotoPost(page);
          await page.evaluate(() => {
            window.__lt = [];
          });
          await tapArcItem(page, 'embed');
          await page.waitForFunction(
            k => document.querySelectorAll('#dmna-embed-layer b').length === k,
            n,
            {timeout: 60000},
          );
          await page.waitForTimeout(200);
          const lt = await page.evaluate(() => window.__lt);
          // Guards the idle-time drawing: drawn all at once, these
          // previews were one task of 276 ms here (none in idle time).
          assert.ok(
            lt.every(ms => ms < 120),
            `long tasks: ${JSON.stringify(lt)}`,
          );
        },
      );
    },
  },
  {
    name: 'embed-drag-reads-no-layout',
    task: '6.12',
    title: 'Moving a box in Embed reads no more layout per frame than in Edit',
    run: async () => {
      const reads = {};
      for (const view of ['edit', 'embed']) {
        await withPage(
          {
            serverNotes: [
              {id: 7, x: 200, y: 400, width: 600, height: 400, body: 'a'},
            ],
            page: {preScript: WATCH_MAIN_THREAD},
          },
          async ({page}) => {
            await gotoPost(page);
            await tapArcItem(page, view);
            await page.waitForSelector('.dmna-note-box');
            await page.waitForTimeout(300);
            const c = await center(page, '.dmna-note-box');
            await page.touchscreen.tap(c.x, c.y);
            await page.waitForSelector('#dmna-popover.show');
            await page.waitForTimeout(300);
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [c],
            });
            // Past the drag threshold, then count the frames after it.
            for (let i = 1; i <= 25; i++) {
              if (i === 6) {
                await page.evaluate(() => {
                  window.__reads = 0;
                });
              }
              await cdp.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [{x: c.x + i * 2, y: c.y + i * 3}],
              });
              await page.waitForTimeout(16);
            }
            reads[view] = await page.evaluate(() => window.__reads);
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchEnd',
              touchPoints: [],
            });
            await cdp.detach();
            if (view === 'embed') {
              const same = await page.evaluate(() => {
                const r = el => {
                  const b = el.getBoundingClientRect();
                  return [b.left, b.top, b.width, b.height]
                    .map(v => Math.round(v))
                    .join();
                };
                return (
                  r(document.querySelector('.dmna-embed-box')) ===
                  r(document.querySelector('.dmna-note-box'))
                );
              });
              assert.ok(same, 'preview box on the moved box');
            }
          },
        );
      }
      assert.equal(reads.embed, reads.edit, JSON.stringify(reads));
    },
  },
  {
    name: 'embed-preview-matches-native',
    task: '6.26',
    title:
      'Embed draws every kind of page note as Danbooru does: same values, same pixels, after a resize and at another width',
    run: () =>
      withPage(
        {serverNotes: MATCH_NOTES, page: {embedded: true, nativeNotes: true}},
        async ({page, errors}) => {
          const loaded = async () => {
            await page.waitForFunction(
              n =>
                document.querySelectorAll('.embedded-notes > .note-box')
                  .length === n,
              MATCH_NOTES.length,
            );
            // The state outlines are the script's own marks, not the note.
            await page.addStyleTag({
              content:
                '#dmna-embed-layer > .dmna-embed-box{outline:none !important}' +
                'body.match-shot :is(#dmna-float-btn,#dmna-menu,#dmna-toast),' +
                'body.match-shot :is(#dmna-float-btn,#dmna-menu,#dmna-toast) *' +
                '{visibility:hidden !important;transition:none !important}',
            });
            await page.evaluate(MATCH_HELPERS);
            await page.evaluate(() => document.fonts.ready);
          };
          const drawn = async selector => ({
            boxes: await page.evaluate(s => window.__match.read(s), selector),
            png: await shot(page),
          });
          const danbooru = () => drawn('.embedded-notes > .note-box');
          const ours = () => drawn('#dmna-embed-layer > .note-box');
          const same = async (where, native, embed) => {
            assert.deepEqual(
              embed.boxes.map(b => b.id),
              MATCH_NOTES.map(n => String(n.id)),
              `${where}: paint order`,
            );
            for (let i = 0; i < native.boxes.length; i++) {
              const {id: _, ...want} = native.boxes[i];
              const {id, ...got} = embed.boxes[i];
              assert.deepEqual(got, want, `${where}: note ${id}`);
            }
            await samePixels(page, where, native.png, embed.png);
          };
          const toggleEmbed = async on => {
            await tapArcItem(page, 'embed');
            if (on) {
              await waitForPreviews(page);
            } else {
              await page.waitForFunction(
                () => !document.body.classList.contains('dmna-mode-active'),
              );
              await page.waitForTimeout(200);
            }
          };

          await gotoPost(page);
          await loaded();
          assert.deepEqual(
            await page.evaluate(() => window.__nativeNote.errors),
            ['Box too large to be rotated!'],
            'the mock draws the too-large note as Danbooru does',
          );
          let native = await danbooru();
          assert.ok(
            native.boxes.some(b => b.classes === 'out-of-bounds'),
            'one note is moved back inside',
          );
          await toggleEmbed(true);
          await same('phone', native, await ours());

          // Widened in the Embed view: both follow the image, and both
          // keep where the turned notes were moved in at the page's load.
          await page.setViewportSize({width: 600, height: 915});
          await page.waitForTimeout(400);
          const widened = await ours();
          await toggleEmbed(false);
          await same('widened to 600 px', await danbooru(), widened);

          // Opened at 600 px: as a reader there sees it.
          await page.reload();
          await page.waitForSelector('#dmna-float-btn');
          await loaded();
          native = await danbooru();
          await toggleEmbed(true);
          await same('opened at 600 px', native, await ours());
          assert.deepEqual(errors, []);
        },
      ),
  },
];
