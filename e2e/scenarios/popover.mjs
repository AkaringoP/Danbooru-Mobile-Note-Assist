// Popover scenarios (Tasks 2.1, 4.6).
import assert from 'node:assert/strict';
import {
  center,
  createConfirmedNote,
  enterActive,
  gotoPost,
  tapArcConfirm,
  tapArcItem,
  touchDrag,
  withPage,
} from '../lib.mjs';
import {openRow, selectNote, tapOn} from './embed-popover.mjs';

const HOSTILE =
  '<a href="https://example.com/" style="position:absolute;inset:-200px;z-index:9999">x</a>';

async function overflowCase(width, zoom, side) {
  return withPage(
    {contextOptions: {viewport: {width, height: 800}}},
    async ({page}) => {
      await gotoPost(page);
      await enterActive(page);
      await page.touchscreen.tap(side === 'left' ? 8 : width - 8, 300);
      await page.waitForSelector('#dmna-popover.show');
      await page.locator('#dmna-popover-input').blur();
      if (zoom !== 1) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor: zoom});
        // Pan the visual viewport so the box is on screen, as a user who
        // pinched in on it would see it.
        await page.evaluate(() =>
          document
            .querySelector('.dmna-note-box.is-active')
            .scrollIntoView({block: 'center', inline: 'nearest'}),
        );
        await page.waitForTimeout(300);
      }
      await page.waitForTimeout(200);
      return page.evaluate(() => {
        const vv = window.visualViewport;
        const toVis = x => (x - vv.offsetLeft) * vv.scale;
        const pop = document
          .getElementById('dmna-popover')
          .getBoundingClientRect();
        const arrow = document
          .getElementById('dmna-popover-arrow')
          .getBoundingClientRect();
        // The note's rectangle; its 1 px border is drawn outside it
        // (like Danbooru's), so at the image edge the border may leave
        // the screen.
        const boxEl = document.querySelector('.dmna-note-box.is-active');
        const outer = boxEl.getBoundingClientRect();
        const box = {
          left: outer.left + boxEl.clientLeft,
          right: outer.left + boxEl.clientLeft + boxEl.clientWidth,
        };
        const vw = vv.width * vv.scale;
        const arrowX = toVis(arrow.left + arrow.width / 2);
        return {
          boxOnScreen: toVis(box.left) >= -1 && toVis(box.right) <= vw + 1,
          cutLeft: Math.max(0, Math.round(-toVis(pop.left))),
          cutRight: Math.max(0, Math.round(toVis(pop.right) - vw)),
          arrowOnBox:
            arrowX >= toVis(box.left) - 1 && arrowX <= toVis(box.right) + 1,
        };
      });
    },
  );
}

/**
 * Opens the style popover for a new box tapped at `x` on a page `width`
 * wide; returns both popovers' visual rects and the viewport width.
 */
async function stylePopoverCase(width, x) {
  return withPage(
    {contextOptions: {viewport: {width, height: 800}}},
    async ({page}) => {
      await gotoPost(page);
      // Boxes at the window's edges at every width: the image fills the
      // window, as a wide original does (the sample stops at 850 px).
      await page.addStyleTag({
        content: '.note-container{display:block} #image{width:100%}',
      });
      await enterActive(page);
      await page.touchscreen.tap(x, 300);
      await page.waitForSelector('#dmna-popover.show');
      await page.keyboard.type('abc');
      await page.keyboard.press('Control+A');
      const aa = await center(page, '#dmna-popover-style-toggle');
      await page.touchscreen.tap(aa.x, aa.y);
      await page.waitForSelector('#dmna-style-popover.show');
      await page.waitForTimeout(300); // slide-in transition
      return page.evaluate(() => {
        const vv = window.visualViewport;
        const rect = id => {
          const r = document.getElementById(id).getBoundingClientRect();
          return {
            left: Math.round((r.left - vv.offsetLeft) * vv.scale),
            right: Math.round((r.right - vv.offsetLeft) * vv.scale),
            top: Math.round((r.top - vv.offsetTop) * vv.scale),
            bottom: Math.round((r.bottom - vv.offsetTop) * vv.scale),
          };
        };
        const root = document.getElementById('dmna-style-popover');
        return {
          vw: Math.round(vv.width * vv.scale),
          note: rect('dmna-popover'),
          style: rect('dmna-style-popover-inner'),
          side: root.classList.contains('is-below')
            ? 'below'
            : root.classList.contains('is-left')
              ? 'left'
              : 'right',
        };
      });
    },
  );
}

export default [
  {
    name: 'style-keys',
    task: '7.59',
    title:
      'Edit and Embed with a keyboard: Ctrl+B / I / U, Ctrl+Shift+X, Ctrl+, and Ctrl+. put a tag on the selection and take it off, with the style panel shut; Ctrl+Z then undoes the tag, not the typing',
    run: async () => {
      const ATTRS =
        '<div class="note-box-attributes" style="background-color: #ffffff"></div>';
      for (const view of ['edit', 'embed']) {
        await withPage(
          {
            contextOptions: {
              viewport: {width: 1280, height: 900},
              isMobile: false,
              hasTouch: false,
              deviceScaleFactor: 1,
            },
            serverNotes: [
              {
                id: 7,
                x: 200,
                y: 400,
                width: 700,
                height: 400,
                body: 'Hello world' + (view === 'embed' ? ATTRS : ''),
              },
            ],
          },
          async ({page, errors}) => {
            const click = async selector => {
              const c = await center(page, selector);
              await page.mouse.click(c.x, c.y);
            };
            await gotoPost(page);
            await click('#dmna-float-btn');
            await page.waitForSelector('#dmna-menu.open');
            await page.waitForTimeout(350);
            await click(`.dmna-menu-item[data-action="${view}"]`);
            await page.waitForSelector('.dmna-note-box[data-note-id="7"]');
            await page.waitForTimeout(150);
            await click('.dmna-note-box[data-note-id="7"]');
            await page.waitForSelector('#dmna-popover.show');
            if (view === 'embed') {
              await click('.dmna-tab-btn[data-tab="text"]');
              await page.waitForFunction(() => {
                const p = document.getElementById('dmna-popover');
                return p.dataset.embedTab === 'text';
              });
              if (
                (await page.evaluate(
                  () => document.getElementById('dmna-popover').dataset.embedRow,
                )) !== 'text'
              ) {
                await click('.dmna-row-tab[data-row="text"]');
              }
              await page.waitForSelector('#dmna-popover-input', {
                state: 'visible',
              });
            }
            const text = async () =>
              (await page.inputValue('#dmna-popover-input')).replace(ATTRS, '');
            const selectPart = part =>
              page.evaluate(p => {
                const t = document.getElementById('dmna-popover-input');
                const at = t.value.indexOf(p);
                t.focus();
                t.setSelectionRange(at, at + p.length);
              }, part);
            const pages = page.context().pages().length;

            await selectPart('Hello');
            await page.keyboard.press('Control+b');
            assert.equal(await text(), '<b>Hello</b> world', `${view}: B on`);
            assert.equal(
              await page.locator('#dmna-style-popover.show').count(),
              0,
              `${view}: the panel stays shut`,
            );
            await page.keyboard.press('Control+b');
            assert.equal(await text(), 'Hello world', `${view}: B off`);

            const keys = [
              ['Control+i', 'i'],
              ['Control+u', 'u'],
              ['Control+Shift+x', 's'],
              ['Control+Comma', 'sub'],
              ['Control+Period', 'sup'],
              ['Meta+i', 'i'],
            ];
            for (const [key, tag] of keys) {
              await selectPart('world');
              await page.keyboard.press(key);
              assert.equal(
                await text(),
                `Hello <${tag}>world</${tag}>`,
                `${view}: ${key} on`,
              );
              await page.keyboard.press(key);
              assert.equal(await text(), 'Hello world', `${view}: ${key} off`);
            }
            // Ctrl+U (page source) opened nothing.
            assert.equal(page.context().pages().length, pages);

            // Typing, then a key: Ctrl+Z takes the tag off, the typing stays.
            await page.focus('#dmna-popover-input');
            await page.evaluate(() => {
              const t = document.getElementById('dmna-popover-input');
              const at = t.value.indexOf(' world') + ' world'.length;
              t.setSelectionRange(at, at);
            });
            await page.keyboard.type('!');
            await selectPart('Hello');
            await page.keyboard.press('Control+b');
            assert.equal(await text(), '<b>Hello</b> world!');
            await page.keyboard.press('Control+z');
            assert.equal(await text(), 'Hello world!', `${view}: undo the tag`);

            // Nothing selected: it says so and writes nothing.
            await page.evaluate(() => {
              const t = document.getElementById('dmna-popover-input');
              t.setSelectionRange(2, 2);
            });
            await page.keyboard.press('Control+b');
            assert.equal(await text(), 'Hello world!');
            await page.waitForFunction(() =>
              /Select the text to style first/.test(
                document.querySelector('.dmna-toast-msg')?.textContent ?? '',
              ),
            );
            assert.deepEqual(errors, []);
          },
        );
      }
    },
  },
  {
    name: 'outside-tap-keeps-edits',
    task: '6.0.1',
    title:
      'A tap on the image outside the open note keeps its edits (text, move, box color); Esc still reverts',
    run: async () => {
      const NOTE = {
        id: 5,
        x: 400,
        y: 400,
        width: 400,
        height: 300,
        body: 'hello',
      };
      const box = page =>
        page.evaluate(() => {
          const b = document.querySelector('.dmna-note-box[data-note-id="5"]');
          return {
            left: parseFloat(b.style.left),
            top: parseFloat(b.style.top),
            open: !!document.querySelector('#dmna-popover.show'),
          };
        });
      const tapOutside = async page => {
        const p = await page.evaluate(() => {
          const r = document.getElementById('image').getBoundingClientRect();
          return {x: r.left + r.width * 0.85, y: r.top + 40};
        });
        await page.touchscreen.tap(p.x, p.y);
        await page.waitForTimeout(400);
      };
      const reopen = async page => {
        await selectNote(page, 5);
        return page.inputValue('#dmna-popover-input');
      };

      for (const view of ['note', 'embed']) {
        await withPage({serverNotes: [NOTE]}, async ({page, errors}) => {
          await gotoPost(page);
          if (view === 'embed') {
            await tapArcItem(page, 'embed');
            await page.waitForTimeout(400);
          } else {
            await enterActive(page);
          }
          await selectNote(page, 5);
          if (view === 'embed') {
            await openRow(page, ['text', 'text']);
          }
          await page.fill('#dmna-popover-input', 'hello world');
          const start = await box(page);
          await touchDrag(
            page,
            await center(page, '.dmna-note-box[data-note-id="5"]'),
            {x: 30, y: 30},
          );
          await page.waitForTimeout(200);
          await tapOutside(page);
          const after = await box(page);
          assert.equal(after.open, false, `${view}: closed`);
          assert.ok(after.left > start.left + 20, `${view}: the move stays`);
          assert.equal(
            await reopen(page),
            'hello world',
            `${view}: text stays`,
          );

          if (view === 'embed') {
            await openRow(page, ['box', 'color']);
            await tapOn(page, '.dmna-box-swatch[data-color="#000000"]');
            await tapOutside(page);
            const text = await reopen(page);
            assert.match(text, /background-color: #000000/, 'color stays');
          }

          // Esc still takes back what wasn't committed.
          if (view === 'embed') {
            await openRow(page, ['text', 'text']);
          }
          await page.fill('#dmna-popover-input', 'gone');
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
          assert.notEqual(await reopen(page), 'gone', `${view}: Esc reverts`);
          assert.deepEqual(errors, []);
        });
      }
    },
  },
  {
    name: 'preview-overlay',
    task: '2.1',
    title: 'Positioned markup in a preview cannot cover the popover controls',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 77, x: 300, y: 300, width: 300, height: 300, body: HOSTILE},
          ],
          api: {
            'POST /notes/preview.json': route =>
              route.fulfill({json: {sanitized_body: HOSTILE}}),
          },
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const b = await center(page, '.dmna-note-box');
          await page.touchscreen.tap(b.x, b.y);
          await page.waitForSelector('#dmna-popover.show');
          await page.locator('#dmna-popover-mode-toggle').tap();
          await page.waitForFunction(
            () =>
              document.getElementById('dmna-popover-preview').style.display ===
              'block',
          );
          for (const sel of [
            '.dmna-popover-btn[data-action="confirm"]',
            '.dmna-popover-btn[data-action="cancel"]',
            '.dmna-popover-btn[data-action="delete"]',
            '#dmna-popover-mode-toggle',
          ]) {
            const c = await center(page, sel);
            const own = await page.evaluate(
              ({x, y, sel}) =>
                document.elementFromPoint(x, y) === document.querySelector(sel),
              {...c, sel},
            );
            assert.equal(own, true, `top element at ${sel}`);
          }
        },
      ),
  },
  {
    name: 'preview-full-note',
    task: '5.1.2',
    title: 'Preview sends the whole note, which Danbooru now validates',
    run: () =>
      withPage(
        {
          api: {
            // Mirrors notes#preview since Danbooru validates the note
            // before sanitizing: a body alone is a 422.
            'POST /notes/preview.json': (route, req) => {
              const note = JSON.parse(req.postData() || '{}').note || {};
              const missing = ['post_id', 'x', 'y', 'width', 'height'].filter(
                k => typeof note[k] !== 'number',
              );
              return missing.length
                ? route.fulfill({
                    status: 422,
                    json: {
                      success: false,
                      reasons: missing.map(k => `${k} can't be blank`),
                    },
                  })
                : route.fulfill({
                    json: {sanitized_body: `<b>${note.body}</b>`},
                  });
            },
          },
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.touchscreen.tap(200, 300);
          await page.waitForSelector('#dmna-popover.show');
          await page.locator('#dmna-popover-input').fill('hello');
          await page.locator('#dmna-popover-mode-toggle').tap();
          await page.waitForFunction(
            () =>
              document.getElementById('dmna-popover-preview').style.display ===
              'block',
            null,
            {timeout: 5000},
          );
          const html = await page
            .locator('#dmna-popover-preview')
            .evaluate(el => el.innerHTML);
          assert.equal(html, '<b>hello</b>');
        },
      ),
  },
  {
    name: 'popover-overflow',
    task: '4.6',
    title: 'The note popover stays on screen and its arrow points at the box',
    run: async () => {
      const failures = [];
      for (const width of [360, 384, 393, 412]) {
        for (const zoom of [1, 1.5]) {
          for (const side of ['left', 'right']) {
            const r = await overflowCase(width, zoom, side);
            if (!r.boxOnScreen || r.cutLeft || r.cutRight || !r.arrowOnBox) {
              failures.push(
                `${width}px zoom ${zoom} ${side}: ${JSON.stringify(r)}`,
              );
            }
          }
        }
      }
      assert.deepEqual(failures, [], 'cases with overflow or a stray arrow');
    },
  },
  {
    name: 'style-popover-on-screen',
    task: '6.14',
    title:
      'The style popover stays on screen beside or under the note popover at every width',
    run: async () => {
      const bad = [];
      for (const width of [390, 600, 768, 820, 900, 1280]) {
        for (const x of [8, width / 2, width - 8]) {
          const r = await stylePopoverCase(width, x);
          const at = `${width}px, box at ${x}: ${r.side} ${r.style.left}–${r.style.right}`;
          if (r.style.left < 0 || r.style.right > r.vw)
            bad.push(`${at} off screen`);
          const overlap =
            r.style.left < r.note.right &&
            r.style.right > r.note.left &&
            r.style.top < r.note.bottom &&
            r.style.bottom > r.note.top;
          if (overlap) bad.push(`${at} covers the note popover`);
        }
      }
      assert.deepEqual(bad, []);
    },
  },
  {
    name: 'style-needs-text',
    task: '5.2.0',
    title:
      'Aa refuses a selection that cuts into a tag and shows the text instead',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 77,
              x: 600,
              y: 300,
              width: 500,
              height: 400,
              body:
                '<span style="color: #E0A0A0; font-size: 150%"><b>It is the note!!</b></span>\n' +
                'Then a second line with <i>some</i> words that wrap, 天海春香さんです!! ' +
                'word '.repeat(50) +
                '<u>end</u>\n',
            },
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const b = await page.locator('.dmna-note-box').boundingBox();
          await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
          await page.waitForSelector('#dmna-popover.show');

          const select = (start, end) =>
            page.evaluate(
              ([s, e]) => {
                const ta = document.getElementById('dmna-popover-input');
                ta.focus();
                ta.setSelectionRange(s, e);
              },
              [start, end],
            );
          const state = () =>
            page.evaluate(() => {
              const aa = document.getElementById('dmna-popover-style-toggle');
              const ta = document.getElementById('dmna-popover-input');
              const o = document.getElementById('dmna-popover-highlight');
              const r = el => el.getBoundingClientRect();
              return {
                blocked: aa.classList.contains('is-blocked'),
                disabled: aa.disabled,
                styleOpen: !!document.querySelector('#dmna-style-popover.show'),
                opacity: Number(getComputedStyle(o).opacity),
                marks: o.querySelectorAll('.dmna-text-mark').length,
                boxDelta: Math.max(
                  ...['left', 'top', 'width', 'height'].map(k =>
                    Math.abs(r(o)[k] - r(ta)[k]),
                  ),
                ),
                heightDelta: Math.abs(o.scrollHeight - ta.scrollHeight),
                scrollDelta: Math.abs(o.scrollTop - ta.scrollTop),
                rowHeight: r(document.getElementById('dmna-popover-input-row'))
                  .height,
              };
            });
          const aaCenter = () => center(page, '#dmna-popover-style-toggle');
          const cdp = await page.context().newCDPSession(page);
          const touch = (type, at) =>
            cdp.send('Input.dispatchTouchEvent', {
              type,
              touchPoints: at ? [at] : [],
            });

          // From the bold line across its closing tags into the next one.
          await select(59, 87);
          await page.waitForFunction(() =>
            document
              .getElementById('dmna-popover-style-toggle')
              .classList.contains('is-blocked'),
          );
          const rowHeight = (await state()).rowHeight;

          // Hold: the rendered text is marked, the styles stay closed.
          await touch('touchStart', await aaCenter());
          await page.waitForTimeout(500);
          const held = await state();
          assert.equal(held.styleOpen, false, 'styles stay closed');
          assert.ok(held.opacity > 0.95, `marks visible: ${held.opacity}`);
          assert.ok(held.marks >= 4, `marks: ${held.marks}`);
          assert.ok(
            held.boxDelta < 0.6,
            `mirror on the textarea: ${held.boxDelta}`,
          );
          assert.ok(
            held.heightDelta <= 1,
            `mirror wraps like the textarea: ${held.heightDelta}`,
          );
          assert.ok(
            held.scrollDelta <= 1,
            `scrolled alike: ${held.scrollDelta}`,
          );
          assert.equal(
            held.rowHeight,
            rowHeight,
            'the mirror does not grow the row',
          );

          // Release: they fade out, and the tap opened nothing.
          await touch('touchEnd');
          await page.waitForTimeout(1500);
          const released = await state();
          assert.ok(released.opacity < 0.05, `marks gone: ${released.opacity}`);
          assert.equal(released.styleOpen, false, 'still closed after release');

          // Text inside the <b>: the button works as before.
          await select(49, 55);
          await page.waitForFunction(
            () =>
              !document
                .getElementById('dmna-popover-style-toggle')
                .classList.contains('is-blocked'),
          );
          const c = await aaCenter();
          await page.touchscreen.tap(c.x, c.y);
          await page.waitForSelector('#dmna-style-popover.show');
          assert.ok(
            (await state()).opacity < 0.05,
            'no marks for a good selection',
          );

          // A selection across a tag's end closes the styles again.
          await select(59, 87);
          await page
            .waitForSelector('#dmna-style-popover.show', {
              state: 'detached',
              timeout: 1500,
            })
            .catch(() => {});
          assert.equal((await state()).styleOpen, false, 'styles closed');
        },
      ),
  },
  {
    name: 'confirm-popover-theme',
    task: '5.2.1',
    title: 'The Confirm popover is light on a light site theme, dark otherwise',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);
        await enterActive(page);
        await createConfirmedNote(page, 'new note');
        await tapArcConfirm(page);
        await page.waitForSelector('#dmna-tag-popover.show');

        const look = theme =>
          page.evaluate(t => {
            if (t) {
              document.body.dataset.currentUserTheme = t;
            } else {
              delete document.body.dataset.currentUserTheme;
            }
            const color = sel =>
              getComputedStyle(document.querySelector(sel)).color;
            return {
              background: getComputedStyle(
                document.getElementById('dmna-tag-popover'),
              ).backgroundColor,
              count: color('.dmna-tag-popover-summary-count'),
              label: color('.dmna-tag-popover-summary-new'),
              row: color('.dmna-tag-row'),
              button: color('.dmna-tag-popover-btn[data-action="cancel"]'),
            };
          }, theme);

        const DARK = {
          background: 'rgba(30, 30, 30, 0.96)',
          count: 'rgb(255, 255, 255)',
          label: 'rgb(129, 199, 132)',
          row: 'rgb(255, 255, 255)',
          button: 'rgb(255, 255, 255)',
        };
        const LIGHT = {
          background: 'rgba(255, 255, 255, 0.97)',
          count: 'rgb(0, 0, 0)',
          label: 'rgb(46, 125, 50)',
          row: 'rgb(0, 0, 0)',
          button: 'rgb(0, 0, 0)',
        };
        assert.deepEqual(await look(null), DARK, 'no theme on the body');
        assert.deepEqual(await look('dark'), DARK, 'dark');
        assert.deepEqual(await look('light'), LIGHT, 'light');
        assert.deepEqual(await look('pumpkin_spice'), LIGHT, 'pumpkin_spice');
        assert.deepEqual(
          await look('halloween_night'),
          DARK,
          'halloween_night',
        );
        assert.deepEqual(await look('candy_cane'), LIGHT, 'candy_cane');
        assert.deepEqual(
          await look('christmas_night'),
          DARK,
          'christmas_night',
        );
      }),
  },
  {
    name: 'aa-says-why',
    task: '5.3.0',
    title:
      'A dimmed Aa says what to select, and the toast stays off the popover',
    run: () =>
      withPage(
        {
          // Short, as with the keyboard up: the popover reaches the bottom.
          contextOptions: {viewport: {width: 412, height: 480}},
          serverNotes: [
            {id: 71, x: 300, y: 500, width: 400, height: 300, body: 'one'},
            {id: 72, x: 1200, y: 500, width: 400, height: 300, body: 'two'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const boxes = page.locator('.dmna-note-box');
          const first = await boxes.nth(0).boundingBox();
          const second = await boxes.nth(1).boundingBox();
          await page.touchscreen.tap(
            first.x + first.width / 2,
            first.y + first.height / 2,
          );
          await page.waitForSelector('#dmna-popover.show');
          await page.locator('#dmna-popover-input').fill('<b>bold</b> plain');

          const look = () =>
            page.evaluate(() => {
              const t = document.querySelector('#dmna-toast.show');
              const r = el => el.getBoundingClientRect();
              const pop = r(document.getElementById('dmna-popover'));
              const toast = t ? r(t) : null;
              return {
                text: t ? t.querySelector('.dmna-toast-msg').textContent : '',
                overlap: toast
                  ? toast.bottom > pop.top && toast.top < pop.bottom
                  : null,
                toastTop: toast ? toast.top : null,
                toastBottom: toast ? toast.bottom : null,
                left: toast ? toast.left : null,
                right: toast ? toast.right : null,
                styleOpen: !!document.querySelector('#dmna-style-popover.show'),
                marks: Number(
                  getComputedStyle(
                    document.getElementById('dmna-popover-highlight'),
                  ).opacity,
                ),
              };
            });
          const aa = () => center(page, '#dmna-popover-style-toggle');

          // Nothing selected: a tap says to select first.
          const c = await aa();
          await page.touchscreen.tap(c.x, c.y);
          await page.waitForSelector('#dmna-toast.show');
          const empty = await look();
          assert.equal(empty.text, 'Select the text to style first');
          assert.equal(empty.styleOpen, false, 'styles stay closed');
          assert.equal(empty.overlap, false, 'toast is off the popover');
          assert.ok(empty.toastTop >= 0, `toast on screen: ${empty.toastTop}`);
          assert.ok(empty.marks < 0.05, 'no marks without a selection');

          // A selection across a tag's end: holding marks the text and says why.
          await page.evaluate(() => {
            const ta = document.getElementById('dmna-popover-input');
            ta.focus();
            ta.setSelectionRange(5, 14);
          });
          await page.waitForFunction(() =>
            document
              .getElementById('dmna-popover-style-toggle')
              .classList.contains('is-blocked'),
          );
          const cdp = await page.context().newCDPSession(page);
          const touch = (type, at) =>
            cdp.send('Input.dispatchTouchEvent', {
              type,
              touchPoints: at ? [at] : [],
            });
          await touch('touchStart', await aa());
          await page.waitForTimeout(400);
          const held = await look();
          assert.equal(
            held.text,
            'Select only the note text, not part of a tag',
          );
          assert.ok(held.marks > 0.95, `marks visible: ${held.marks}`);
          assert.equal(held.overlap, false, 'toast is off the popover');
          await touch('touchEnd');

          // A long message keeps a margin on both sides of the screen.
          // (Switching notes with one over the limit is refused, loudly.)
          await page.locator('#dmna-popover-input').fill('x'.repeat(5001));
          await page.touchscreen.tap(
            second.x + second.width / 2,
            second.y + second.height / 2,
          );
          await page.waitForFunction(() =>
            (
              document.querySelector('#dmna-toast.show .dmna-toast-msg')
                ?.textContent || ''
            ).includes('Over 5000'),
          );
          const long = await look();
          assert.ok(long.left >= 15, `left margin: ${long.left}`);
          assert.ok(long.right <= 412 - 15, `right margin: ${long.right}`);
          assert.equal(long.overlap, false, 'long toast is off the popover');
        },
      ),
  },
  {
    name: 'toast-tap-closes',
    task: '5.3.0',
    title:
      'A tap on a toast closes it and leaves the popover and the keyboard alone',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);
        await enterActive(page);
        await createConfirmedNote(page, 'hello');
        await page.locator('.dmna-note-box').first().tap();
        await page.waitForSelector('#dmna-popover.show');
        await page.locator('#dmna-popover-input').focus();
        const aa = await center(page, '#dmna-popover-style-toggle');
        await page.touchscreen.tap(aa.x, aa.y);
        await page.waitForSelector('#dmna-toast.show');

        // Untouched, it is still there after 3 s.
        await page.waitForTimeout(3000);
        assert.ok(await page.locator('#dmna-toast.show').count(), 'still up');

        const t = await center(page, '#dmna-toast');
        await page.touchscreen.tap(t.x, t.y);
        await page.waitForSelector('#dmna-toast:not(.show)', {
          state: 'attached',
          timeout: 500,
        });
        const after = await page.evaluate(() => ({
          popover: !!document.querySelector('#dmna-popover.show'),
          focused: document.activeElement?.id,
          text: document.getElementById('dmna-popover-input').value,
        }));
        assert.equal(after.popover, true, 'popover stays open');
        assert.equal(after.focused, 'dmna-popover-input', 'focus stays');
        assert.equal(after.text, 'hello');
      }),
  },
  {
    name: 'toast-bottom',
    task: '5.3.0',
    title: 'With no popover open the toast sits at the bottom of the screen',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);
        await enterActive(page);
        await tapArcConfirm(page);
        await page.waitForSelector('#dmna-toast.show');
        const {bottom, height, role} = await page.evaluate(() => {
          const t = document.getElementById('dmna-toast');
          return {
            bottom: t.getBoundingClientRect().bottom,
            height: window.innerHeight,
            role: t.getAttribute('role'),
          };
        });
        assert.ok(
          Math.abs(height - 20 - bottom) < 2,
          `20 px above the bottom: ${bottom} of ${height}`,
        );
        assert.equal(role, 'status');
      }),
  },
  {
    name: 'switch-keeps-background',
    task: '5.3.2',
    title: 'A tag switch changes only its pill, not the area around it',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);
        await enterActive(page);
        await createConfirmedNote(page, 'hello');
        await tapArcConfirm(page);
        await page.waitForSelector('#dmna-tag-popover.show');
        const button = tag =>
          page.locator(`.dmna-tag-row[data-tag="${tag}"] .dmna-tag-switch-btn`);
        const look = tag =>
          button(tag).evaluate(el => {
            const cs = getComputedStyle(el);
            return {
              disabled: el.disabled,
              background: cs.backgroundColor,
              shadow: cs.boxShadow,
            };
          });
        const clear = {background: 'rgba(0, 0, 0, 0)', shadow: 'none'};

        // Tapped last: the tap leaves the button hovered on a phone.
        await button('partially_translated').tap();
        const tapped = await look('partially_translated');
        assert.deepEqual(tapped, {disabled: false, ...clear}, 'tapped');

        // Partially translated forces Translation request on and locks it.
        const locked = await look('translation_request');
        assert.deepEqual(locked, {disabled: true, ...clear}, 'locked');

        await button('check_translation').hover();
        const hovered = await look('check_translation');
        assert.deepEqual(hovered, {disabled: false, ...clear}, 'hovered');
      }),
  },
  {
    name: 'font-list-shows-fonts',
    task: '6.32',
    title:
      'The Font list draws each row in its font, inside the style panel, and keeps the selection',
    run: () =>
      withPage({}, async ({page, errors}) => {
        await gotoPost(page);
        await enterActive(page);
        await page.touchscreen.tap(200, 300);
        await page.waitForSelector('#dmna-popover.show');
        await page.keyboard.type('hello world');
        await page.evaluate(() =>
          document.getElementById('dmna-popover-input').setSelectionRange(0, 5),
        );
        const tap = async selector => {
          const c = await center(page, selector);
          await page.touchscreen.tap(c.x, c.y);
        };
        await tap('#dmna-popover-style-toggle');
        await page.waitForSelector('#dmna-style-popover.show');
        await page.waitForTimeout(300);
        // The panel hangs below the note; the user scrolls to its end.
        await page.evaluate(() =>
          document
            .querySelector('.dmna-font-trigger')
            .scrollIntoView({block: 'end'}),
        );
        await page.waitForTimeout(200);
        await tap('.dmna-font-trigger');
        await page.waitForSelector('.dmna-font-list:not([hidden])');
        const open = await page.evaluate(() => {
          const r = el => el.getBoundingClientRect();
          const panel = r(document.getElementById('dmna-style-popover'));
          const list = document.querySelector('.dmna-font-list');
          const box = r(list);
          const rows = [...list.querySelectorAll('.dmna-font-option')];
          return {
            inside:
              box.left >= panel.left &&
              box.right <= panel.right &&
              box.top >= panel.top &&
              box.bottom <= r(document.querySelector('.dmna-font-trigger')).top,
            scrolls: list.scrollHeight > list.clientHeight,
            fonts: new Set(rows.map(o => getComputedStyle(o).fontFamily)).size,
            rows: rows.length,
            focused: document.activeElement.id,
          };
        });
        assert.deepEqual(open, {
          inside: true,
          scrolls: true,
          fonts: 13,
          rows: 13,
          focused: 'dmna-popover-input',
        });

        await tap('.dmna-font-option[data-value="mono"]');
        await page.waitForSelector('.dmna-font-list[hidden]', {
          state: 'attached',
        });
        const after = await page.evaluate(() => {
          const ta = document.getElementById('dmna-popover-input');
          const t = document.querySelector('.dmna-font-trigger');
          return {
            text: ta.value,
            selected: ta.value.slice(ta.selectionStart, ta.selectionEnd),
            focused: document.activeElement === ta,
            button: t.textContent,
            buttonFont: getComputedStyle(t).fontFamily,
            styleShown: document
              .getElementById('dmna-style-popover')
              .classList.contains('show'),
          };
        });
        assert.equal(
          after.text,
          '<span style="font-family: mono">hello</span> world',
        );
        assert.equal(after.selected, 'hello');
        assert.equal(after.focused, true);
        assert.equal(after.button, 'mono');
        assert.equal(after.buttonFont, 'mono');
        assert.equal(after.styleShown, true);

        // A scroll of the list moves the list, not the page.
        await tap('.dmna-font-trigger');
        await page.waitForSelector('.dmna-font-list:not([hidden])');
        const scrollY = await page.evaluate(() => window.scrollY);
        const c = await center(page, '.dmna-font-list');
        const client = await page.context().newCDPSession(page);
        const point = (type, y) =>
          client.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{x: c.x, y}],
          });
        await point('touchStart', c.y + 40);
        for (let i = 1; i <= 8; i++) {
          await point('touchMove', c.y + 40 - i * 10);
        }
        await point('touchEnd');
        await page.waitForTimeout(300);
        const scrolled = await page.evaluate(() => ({
          list: document.querySelector('.dmna-font-list').scrollTop,
          page: window.scrollY,
          open: !document.querySelector('.dmna-font-list').hidden,
        }));
        assert.ok(scrolled.list > 0, JSON.stringify(scrolled));
        assert.equal(scrolled.page, scrollY);
        assert.equal(scrolled.open, true);
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'style-panel-no-stacking',
    task: '7.6',
    title:
      'Edit and Embed (the Font row): fonts picked again change one span (two-word fonts kept whole), and a tag selected with its tags turns off instead of stacking',
    run: async () => {
      const ATTRS =
        '<div class="note-box-attributes" style="background-color: #ffffff"></div>';
      for (const view of ['edit', 'embed']) {
        await withPage(
          {
            serverNotes: [
              {
                id: 7,
                x: 200,
                y: 400,
                width: 700,
                height: 400,
                body: 'Hello world' + (view === 'embed' ? ATTRS : ''),
              },
            ],
          },
          async ({page}) => {
            await gotoPost(page);
            await tapArcItem(page, view);
            await page.waitForSelector('.dmna-note-box[data-note-id="7"]');
            await selectNote(page, 7);
            if (view === 'embed') await openRow(page, ['text', 'text']);
            // The text, its tags in the selection, the box settings out.
            const selectText = () =>
              page.evaluate(() => {
                const t = document.getElementById('dmna-popover-input');
                const at = t.value.indexOf('<div class="note-box');
                t.focus();
                t.setSelectionRange(0, at === -1 ? t.value.length : at);
                document.dispatchEvent(new Event('selectionchange'));
              });
            const text = async () =>
              (await page.inputValue('#dmna-popover-input')).replace(ATTRS, '');
            const panel = async () => {
              if (!(await page.locator('#dmna-style-popover.show').count())) {
                await tapOn(page, '#dmna-popover-style-toggle');
                await page.waitForSelector('#dmna-style-popover.show');
              }
            };
            // Embed: the Text tab's Font row (Task 7.3); the style panel
            // hides its Font list there.
            const font = async label => {
              if (view === 'embed') {
                const value =
                  label === 'Default'
                    ? ''
                    : label.includes(' ')
                      ? `'${label}'`
                      : label;
                await openRow(page, ['text', 'font']);
                await page.evaluate(v => {
                  document
                    .querySelector(`.dmna-font-pick[data-value="${v}"]`)
                    .scrollIntoView({block: 'nearest', inline: 'center'});
                }, value);
                await tapOn(page, `.dmna-font-pick[data-value="${value}"]`);
                await openRow(page, ['text', 'text']);
                return;
              }
              await panel();
              await page
                .locator('#dmna-style-popover .dmna-font-trigger')
                .tap();
              await page
                .locator('#dmna-style-popover .dmna-font-option', {
                  hasText: new RegExp(`^${label}$`),
                })
                .tap();
            };
            const tag = async name => {
              await panel();
              await page
                .locator(
                  `#dmna-style-popover .dmna-style-btn[data-tag="${name}"]`,
                )
                .tap();
            };

            await selectText();
            for (const label of ['comic', 'slab sans', 'print']) {
              await selectText();
              await font(label);
            }
            assert.equal(
              await text(),
              '<span style="font-family: print">Hello world</span>',
              view,
            );
            await selectText();
            await font('formal serif');
            assert.equal(
              await text(),
              `<span style="font-family: 'formal serif'">Hello world</span>`,
              view,
            );
            await selectText();
            await font('Default');
            assert.equal(await text(), 'Hello world', view);

            await selectText();
            await tag('b');
            await selectText();
            assert.equal(
              await page
                .locator('#dmna-style-popover .dmna-style-btn[data-tag="b"]')
                .evaluate(el => el.classList.contains('is-active')),
              true,
              view,
            );
            await tag('b');
            assert.equal(await text(), 'Hello world', view);
          },
        );
      }
    },
  },
  {
    name: 'stroke-live',
    task: '7.12',
    title:
      'Edit and Embed: a stroke thickness or side shows in the note at once, closing the picker with Strk keeps it, and one ↶ takes the whole opening back',
    run: async () => {
      const ATTRS =
        '<div class="note-box-attributes" style="background-color: #ffffff"></div>';
      for (const view of ['edit', 'embed']) {
        await withPage(
          {
            serverNotes: [
              {
                id: 8,
                x: 200,
                y: 400,
                width: 700,
                height: 400,
                body: 'Hello world' + (view === 'embed' ? ATTRS : ''),
              },
            ],
          },
          async ({page, errors}) => {
            await gotoPost(page);
            await tapArcItem(page, view);
            await page.waitForSelector('.dmna-note-box[data-note-id="8"]');
            await selectNote(page, 8);
            if (view === 'embed') await openRow(page, ['text', 'text']);
            const text = async () =>
              (await page.inputValue('#dmna-popover-input')).replace(ATTRS, '');
            await page.evaluate(() => {
              const t = document.getElementById('dmna-popover-input');
              t.focus();
              t.setSelectionRange(0, 'Hello world'.length);
              document.dispatchEvent(new Event('selectionchange'));
            });
            await tapOn(page, '#dmna-popover-style-toggle');
            await page.waitForSelector('#dmna-style-popover.show');
            if (await page.locator('#dmna-toast.show').count()) {
              await tapOn(page, '#dmna-toast');
              await page.waitForFunction(
                () => !document.querySelector('#dmna-toast.show'),
              );
            }
            await tapOn(page, '#dmna-style-popover .dmna-style-color-stroke');
            await page.waitForSelector('#dmna-stroke-modal.show');
            await page.fill('#dmna-stroke-hex', '#ff0000');
            await page.locator('#dmna-stroke-advanced-toggle').tap();
            await page.waitForTimeout(300);

            await page
              .locator('.dmna-stroke-thickness-btn[data-thickness="2"]')
              .tap();
            assert.equal(
              await text(),
              '<span style="text-shadow: 0 -2px 0 #ff0000, 2px 0 0 #ff0000, 0 2px 0 #ff0000, -2px 0 0 #ff0000">Hello world</span>',
              `${view}: 2px written at once`,
            );
            const still = await page.evaluate(() => ({
              shown: document
                .getElementById('dmna-stroke-modal')
                .classList.contains('show'),
              focus: document.activeElement?.id,
            }));
            assert.deepEqual(still, {shown: true, focus: 'dmna-stroke-hex'});

            await page.locator('#dmna-stroke-advanced [data-side="top"]').tap();
            assert.equal(
              await text(),
              '<span style="text-shadow: 2px 0 0 #ff0000, 0 2px 0 #ff0000, -2px 0 0 #ff0000">Hello world</span>',
              `${view}: top taken off at once`,
            );

            // Strk again closes the picker and keeps it.
            await tapOn(page, '#dmna-style-popover .dmna-style-color-stroke');
            await page.waitForFunction(
              () =>
                !document
                  .getElementById('dmna-stroke-modal')
                  .classList.contains('show'),
            );
            assert.equal(
              await text(),
              '<span style="text-shadow: 2px 0 0 #ff0000, 0 2px 0 #ff0000, -2px 0 0 #ff0000">Hello world</span>',
              `${view}: kept on close`,
            );

            // One ↶ step for the whole opening.
            await page.evaluate(() =>
              document.getElementById('dmna-popover-undo').click(),
            );
            assert.equal(await text(), 'Hello world', `${view}: one ↶ step`);
            assert.deepEqual(errors, []);
          },
        );
      }
    },
  },
  {
    name: 'preview-late-after-switch',
    task: '7.15',
    title:
      'A Preview answer that comes after another note was opened is dropped: the new note shows its own text, in Edit mode, and its own Preview works',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 61, x: 200, y: 200, width: 600, height: 300, body: 'First'},
            {id: 62, x: 1100, y: 2200, width: 600, height: 300, body: 'Two'},
          ],
          api: {
            'POST /notes/preview.json': (route, req) => {
              const body = JSON.parse(req.postData()).note.body;
              return route.fulfill({
                json: {sanitized_body: `<b>${body}</b>`},
              });
            },
          },
          hold: ['POST /notes/preview.json'],
        },
        async ({page, errors, release, waitHeld}) => {
          await gotoPost(page);
          await enterActive(page);
          await selectNote(page, 61);
          await page.locator('#dmna-popover-mode-toggle').tap();
          await waitHeld('POST /notes/preview.json');
          assert.equal(
            await page.locator('#dmna-popover-mode-toggle').textContent(),
            '…',
          );

          await selectNote(page, 62);
          release();
          await page.waitForTimeout(400);
          const s = await page.evaluate(() => ({
            text: document.getElementById('dmna-popover-input').value,
            input: document.getElementById('dmna-popover-input').style.display,
            preview: document.getElementById('dmna-popover-preview').innerHTML,
            shown: document.getElementById('dmna-popover-preview').style
              .display,
            toggle: document.getElementById('dmna-popover-mode-toggle')
              .textContent,
            disabled: document.getElementById('dmna-popover-mode-toggle')
              .disabled,
          }));
          assert.equal(s.text, 'Two');
          assert.notEqual(s.input, 'none', 'the textarea shows');
          assert.equal(s.preview, '', 'no preview of the first note');
          assert.notEqual(s.shown, 'block');
          assert.equal(s.toggle, '👁 Preview');
          assert.equal(s.disabled, false);

          await page.locator('#dmna-popover-mode-toggle').tap();
          await page.waitForFunction(
            () =>
              document.querySelector('#dmna-popover-preview b')?.textContent ===
              'Two',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'native-edit-dialog-hides-button',
    task: '7.21',
    title:
      "Danbooru's note edit dialog (a <dialog> since 2026-12-18) hides the floating button while it is open, and Shift+N says why",
    run: () =>
      withPage({}, async ({page, errors}) => {
        const hidden = () =>
          page.evaluate(() =>
            document
              .getElementById('dmna-float-btn')
              .classList.contains('dmna-hidden'),
          );
        await gotoPost(page);
        assert.equal(await hidden(), false, 'shown on a plain post');

        // As Danbooru's Dialog does: appended first, then show().
        await page.evaluate(() => {
          const d = document.createElement('dialog');
          d.className =
            'dialog-component flex-col p-0 rounded shadow-lg note-edit-dialog w-360px h-270px';
          d.tabIndex = -1;
          document.body.appendChild(d);
          window.__editDialog = d;
        });
        await page.waitForTimeout(50);
        assert.equal(await hidden(), false, 'a closed dialog is not open');
        await page.evaluate(() => {
          window.__editDialog.show();
          window.__editDialog.focus();
        });
        await page.waitForFunction(() =>
          document
            .getElementById('dmna-float-btn')
            .classList.contains('dmna-hidden'),
        );
        await page.keyboard.press('Shift+N');
        await page.waitForSelector('#dmna-toast.show');
        assert.match(
          await page.locator('#dmna-toast').innerText(),
          /native note UI is active/,
        );
        assert.equal(
          await page.evaluate(() =>
            document.body.classList.contains('dmna-mode-active'),
          ),
          false,
          'Shift+N did not turn Edit on',
        );

        // Closed, then removed a moment later.
        await page.evaluate(() => window.__editDialog.close());
        await page.waitForFunction(
          () =>
            !document
              .getElementById('dmna-float-btn')
              .classList.contains('dmna-hidden'),
        );
        await page.evaluate(() => window.__editDialog.remove());

        // The old jQuery UI wrapper no longer counts.
        await page.evaluate(() =>
          document.body.insertAdjacentHTML(
            'beforeend',
            '<div class="ui-dialog note-edit-dialog" style="display: block"></div>',
          ),
        );
        await page.waitForTimeout(50);
        assert.equal(await hidden(), false, 'jQuery UI wrapper ignored');
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'native-n-blocked',
    task: '7.22',
    title:
      "In Edit mode Danbooru's n shortcut and Add note link are swallowed before the page's own listeners, and the link doesn't open /notes/new; n in a drop-down list still reaches it",
    run: () =>
      withPage({}, async ({page, log, errors}) => {
        await gotoPost(page);
        // Danbooru's handlers listen on document in the bubble phase
        // and skip a key that is already defaultPrevented. Since
        // 2026-12-19 the link is a real one to /notes/new (a page of its
        // own), which notes.js's click handler keeps from being followed.
        await page.evaluate(() => {
          window.__dan = {keys: [], clicks: 0};
          document.addEventListener('keydown', e => {
            // Letters only: the Ctrl click below presses Ctrl.
            if (!e.defaultPrevented && e.key.length === 1) {
              window.__dan.keys.push(e.key);
            }
          });
          document.addEventListener('click', e => {
            if (e.target.closest('#translate')) {
              window.__dan.clicks++;
              e.preventDefault();
            }
          });
        });
        const dan = () => page.evaluate(() => window.__dan);
        let navigations = 0;
        page.on('framenavigated', f => {
          if (f === page.mainFrame()) navigations++;
        });
        const stayed = async what => {
          await page.waitForTimeout(300);
          assert.equal(navigations, 0, `${what}: no navigation`);
          assert.match(
            page.url(),
            /\/posts\/123$/,
            `${what}: still on the post`,
          );
          assert.ok(
            !log.some(r => r.path.startsWith('/notes/new')),
            `${what}: /notes/new not requested`,
          );
        };
        await enterActive(page);

        await page.keyboard.press('n');
        await page.waitForSelector('#dmna-toast.show');
        assert.match(
          await page.locator('#dmna-toast').innerText(),
          /Edit mode is on/,
        );
        assert.deepEqual((await dan()).keys, [], 'n swallowed');

        await page.locator('#translate').click();
        await stayed('Edit mode link click');
        assert.equal((await dan()).clicks, 0, 'link click swallowed');
        // A Ctrl or Cmd click would open the page in a new tab.
        const tabs = page.context().pages().length;
        await page.locator('#translate').click({modifiers: ['ControlOrMeta']});
        await page.waitForTimeout(300);
        assert.equal(page.context().pages().length, tabs, 'no new tab');
        await stayed('Edit mode Ctrl click');

        // A drop-down list takes n for type-ahead, and Danbooru ignores
        // keys there, so the key goes through.
        await page.evaluate(() => {
          const s = document.createElement('select');
          s.id = 'e2e-select';
          s.innerHTML = '<option>a</option><option>nb</option>';
          document.body.prepend(s);
          s.focus();
        });
        await page.keyboard.press('n');
        assert.deepEqual((await dan()).keys, ['n'], 'n reached the page');
        await page.evaluate(() => document.getElementById('e2e-select').blur());

        // Edit mode off: Danbooru's own path again.
        await page.keyboard.press('Shift+N');
        await page.waitForFunction(
          () => !document.body.classList.contains('dmna-mode-active'),
        );
        await page.keyboard.press('n');
        assert.deepEqual((await dan()).keys.slice(-1), ['n'], 'idle n passes');
        await page.locator('#translate').click();
        assert.equal((await dan()).clicks, 1, 'idle link click passes');
        await stayed('idle link click (Danbooru keeps it)');
        assert.deepEqual(errors, []);
      }),
  },
];
