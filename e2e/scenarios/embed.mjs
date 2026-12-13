// Embed view scenarios (v6.0).
import assert from 'node:assert/strict';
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

// The rules of Danbooru's notes.scss that reach every .note-box (compiled
// by hand; the mock page carries none of the site's note CSS yet).
const NATIVE_NOTE_CSS = `
.note-container{display:inline-block;position:relative;box-sizing:content-box}
.note-container.hide-notes .note-box{visibility:hidden}
.note-container div.embedded-notes{position:absolute;inset:0;overflow:hidden;
  contain:paint;pointer-events:none;z-index:100}
.note-container div.embedded-notes div.note-box{pointer-events:auto}
.note-container div.note-box{display:flex;position:absolute;opacity:.5;
  z-index:100;box-sizing:content-box;border:1px solid #000}
.note-container div.note-box.embedded{opacity:1;border:1px solid transparent}
.note-container div.note-box.embedded.editing,
.note-container div.note-box.embedded.movable{opacity:.4}`;

/**
 * Gives the mock page Danbooru's structure where the preview needs it:
 * the image inside `.note-container` (with `data-large-width`), the
 * page's `#notes` articles and the note CSS above. Task 6.26 builds
 * this into the mock page itself.
 */
export async function nativeStructure(page, articles) {
  await page.waitForFunction(() => document.getElementById('image')?.complete);
  await page.addStyleTag({content: NATIVE_NOTE_CSS});
  await page.evaluate(articles => {
    const c = document.querySelector('.note-container');
    const img = document.getElementById('image');
    c.style.display = 'block';
    c.dataset.largeWidth = '2000';
    c.appendChild(img);
    const notes = document.createElement('section');
    notes.id = 'notes';
    for (const a of articles) {
      const el = document.createElement('article');
      el.dataset.id = String(a.id);
      el.dataset.body = a.body;
      el.innerHTML = a.html;
      notes.appendChild(el);
    }
    document.body.appendChild(notes);
  }, articles);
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
      withPage({}, async ({page}) => {
        await gotoPost(page);
        await tapArcItem(page, 'embed');
        await page.addStyleTag({content: NATIVE_NOTE_CSS});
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
              native: pick(document.querySelector('.embedded-notes .note-box')),
              layerZ: getComputedStyle(
                document.getElementById('dmna-embed-layer'),
              ).zIndex,
            };
          });
        // The structure ui/embed-layer builds, next to a native box.
        await page.evaluate(() => {
          const c = document.querySelector('.note-container');
          c.style.width = '300px';
          c.style.height = '300px';
          c.innerHTML =
            '<div class="embedded-notes"><div class="note-box embedded">' +
            '<div class="note-box-inner-border">native</div></div></div>' +
            '<div id="dmna-embed-layer"><div class="note-box embedded ' +
            'dmna-embed-box" style="left:10%;top:10%;width:50%;height:50%">' +
            '<div class="note-box-inner-border">ours</div></div></div>';
        });

        const plain = await look();
        assert.equal(plain.native.display, 'none', 'native box in active mode');
        assert.notEqual(plain.ours.display, 'none', 'preview box display');
        assert.equal(plain.ours.visibility, 'visible');
        assert.equal(plain.ours.opacity, '1');
        assert.equal(plain.ours.pointerEvents, 'none');
        assert.equal(plain.layerZ, '98');

        await page.evaluate(() => {
          document.querySelector('.note-container').classList.add('hide-notes');
          document
            .querySelectorAll('.note-box')
            .forEach(el => el.classList.add('editing'));
        });
        const covered = await look();
        assert.deepEqual(covered.ours, plain.ours, 'with hide-notes + editing');
      }),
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
          await nativeStructure(page, [
            {id: 8, body: 'older', html: 'older'},
            {id: 7, body: 'on page', html: '<b>on page</b>'},
          ]);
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
          await nativeStructure(page, [
            {id: 7, body: 'on page', html: '<b>on page</b>'},
          ]);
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
      return withPage(
        {serverNotes, page: {preScript: WATCH_MAIN_THREAD}},
        async ({page}) => {
          await gotoPost(page);
          await nativeStructure(
            page,
            serverNotes.map(sn => ({
              id: sn.id,
              body: sn.body,
              html:
                '<span style="font-size:120%">' +
                `<b>${sn.body}</b> <i>x</i> <u>y</u></span>`,
            })),
          );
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
            await nativeStructure(page, [{id: 7, body: 'a', html: 'a'}]);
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
];
