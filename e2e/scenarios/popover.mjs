// Popover scenarios (Tasks 2.1, 4.6).
import assert from 'node:assert/strict';
import {
  center,
  createConfirmedNote,
  enterActive,
  gotoPost,
  tapArcConfirm,
  withPage,
} from '../lib.mjs';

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
        const pop = document.getElementById('dmna-popover').getBoundingClientRect();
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

export default [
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
                : route.fulfill({json: {sanitized_body: `<b>${note.body}</b>`}});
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
              failures.push(`${width}px zoom ${zoom} ${side}: ${JSON.stringify(r)}`);
            }
          }
        }
      }
      assert.deepEqual(failures, [], 'cases with overflow or a stray arrow');
    },
  },
  {
    name: 'style-needs-text',
    task: '5.2.0',
    title: 'Aa refuses a selection that cuts into a tag and shows the text instead',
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

          // From inside the span's attributes into the text.
          await select(20, 70);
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
          assert.ok(held.boxDelta < 0.6, `mirror on the textarea: ${held.boxDelta}`);
          assert.ok(
            held.heightDelta <= 1,
            `mirror wraps like the textarea: ${held.heightDelta}`,
          );
          assert.ok(held.scrollDelta <= 1, `scrolled alike: ${held.scrollDelta}`);
          assert.equal(held.rowHeight, rowHeight, 'the mirror does not grow the row');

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
          assert.ok((await state()).opacity < 0.05, 'no marks for a good selection');

          // Moving the selection into a tag closes the styles again.
          await select(20, 70);
          await page.waitForSelector('#dmna-style-popover.show', {
            state: 'detached',
            timeout: 1500,
          }).catch(() => {});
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
        assert.deepEqual(await look('halloween_night'), DARK, 'halloween_night');
      }),
  },
];
