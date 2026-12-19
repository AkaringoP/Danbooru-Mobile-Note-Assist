// Touch / gesture scenarios (Tasks 2.5, 2.6, 3.1, 3.2, 4.1).
import assert from 'node:assert/strict';
import {
  COUNT_GBCR,
  center,
  createConfirmedNote,
  enterActive,
  gotoPost,
  tapArcItem,
  touchDrag,
  withPage,
} from '../lib.mjs';

/** Double-taps the floating button: Edit on or off, without waiting. */
async function toggleEdit(page) {
  const c = await center(page, '#dmna-float-btn');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForTimeout(80);
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForTimeout(300);
}

/** A point on the image, as fractions of its size. */
async function onImage(page, fx, fy) {
  const img = await page.locator('#image').boundingBox();
  return {x: img.x + img.width * fx, y: img.y + img.height * fy};
}

const LOADING_NOTE = {
  id: 81,
  x: 1200,
  y: 1200,
  width: 300,
  height: 200,
  body: 'Old',
};

const toastText = page =>
  page.evaluate(
    () =>
      document.querySelector('#dmna-toast.show .dmna-toast-msg')?.textContent ??
      '',
  );

async function coveringNote(order) {
  const cover = {
    id: order === 'newest' ? 10 : 1,
    x: 0,
    y: 0,
    width: 2000,
    height: 2800,
    body: 'cover',
  };
  const small = {id: 5, x: 800, y: 800, width: 300, height: 300, body: 'small'};
  // Danbooru returns notes newest first (id desc).
  const serverNotes = [cover, small].sort((a, b) => b.id - a.id);
  return withPage({serverNotes}, async ({page}) => {
    await gotoPost(page);
    await enterActive(page);
    await page.waitForFunction(
      () => document.querySelectorAll('.dmna-note-box').length === 2,
    );
    const hit = await page.evaluate(() => {
      const el = document.querySelector('.dmna-note-box[data-note-id="5"]');
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2,
      );
      return top?.closest('.dmna-note-box')?.dataset.noteId ?? null;
    });
    assert.equal(hit, '5', `tap on the small note (cover is ${order})`);
  });
}

export default [
  {
    name: 'touchstart-passive',
    task: '3.1',
    title: 'The image touchstart listener is passive',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);
        const cdp = await page.context().newCDPSession(page);
        const {result} = await cdp.send('Runtime.evaluate', {
          expression: 'document.getElementById("image")',
        });
        const {listeners} = await cdp.send('DOMDebugger.getEventListeners', {
          objectId: result.objectId,
        });
        const ts = listeners.filter(l => l.type === 'touchstart');
        assert.equal(ts.length, 1, 'touchstart listeners on #image');
        assert.equal(ts[0].passive, true, 'touchstart passive');
      }),
  },
  {
    name: 'touchcancel',
    task: '4.1',
    title: 'A cancelled touch on the floating button does not enter drag mode',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);
        const cdp = await page.context().newCDPSession(page);
        const c = await center(page, '#dmna-float-btn');
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{x: c.x, y: c.y}],
        });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchCancel',
          touchPoints: [],
        });
        await page.waitForTimeout(1300);
        const r = await page.evaluate(() => ({
          dragging: document
            .getElementById('dmna-float-btn')
            .classList.contains('dragging'),
          toast:
            document.querySelector('#dmna-toast.show .dmna-toast-msg')
              ?.textContent ?? null,
        }));
        assert.equal(r.dragging, false, '.dragging after touchcancel');
        assert.equal(r.toast, null, 'toast after touchcancel');
      }),
  },
  {
    name: 'scroll-swipe',
    task: '2.5',
    title: 'A vertical swipe that starts on an unselected box scrolls the page',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 500, y: 900, width: 900, height: 700, body: 'theirs'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const c = await center(page, '.dmna-note-box');
          const before = await page.evaluate(() => ({
            y: window.scrollY,
            top: document.querySelector('.dmna-note-box').style.top,
          }));
          await touchDrag(page, c, {x: 0, y: -200});
          await page.waitForTimeout(400);
          const after = await page.evaluate(() => ({
            y: window.scrollY,
            top: document.querySelector('.dmna-note-box').style.top,
            cls: document.querySelector('.dmna-note-box').className,
          }));
          assert.ok(
            after.y - before.y > 100,
            `page scrolled by ${after.y - before.y}px`,
          );
          assert.equal(after.top, before.top, 'box top unchanged');
          assert.ok(
            !after.cls.includes('is-dirty'),
            `box classes: ${after.cls}`,
          );
        },
      ),
  },
  {
    name: 'covering-note',
    task: '2.6',
    title: 'A note covering the image does not hide smaller notes',
    run: async () => {
      await coveringNote('newest');
      await coveringNote('oldest');
    },
  },
  {
    name: 'boxes-under-overlay',
    task: '5.3.1',
    title: 'A panel that covers Danbooru’s own notes covers the boxes too',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 500, y: 900, width: 900, height: 700, body: 'big'},
            {id: 8, x: 300, y: 300, width: 120, height: 120, body: 'small'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const hits = await page.evaluate(() => {
            // Above Danbooru's notes (100–250), like any page overlay.
            const panel = document.createElement('div');
            panel.id = 'other-script-panel';
            panel.style.cssText =
              'position:fixed;inset:0;z-index:1000;background:#223';
            document.body.appendChild(panel);
            const under = [...document.querySelectorAll('.dmna-note-box')].map(
              el => {
                const r = el.getBoundingClientRect();
                return document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ).id;
              },
            );
            panel.remove();
            return under;
          });
          assert.deepEqual(hits, ['other-script-panel', 'other-script-panel']);

          // The selected box is the highest one, and still in range.
          const small = page.locator('.dmna-note-box[data-note-id="8"]');
          const box = await small.boundingBox();
          await page.touchscreen.tap(
            box.x + box.width / 2,
            box.y + box.height / 2,
          );
          await page.waitForSelector('.dmna-note-box.is-active');
          const activeZ = await page.evaluate(() =>
            Number(
              getComputedStyle(
                document.querySelector('.dmna-note-box.is-active'),
              ).zIndex,
            ),
          );
          assert.ok(activeZ <= 250, `selected box z-index: ${activeZ}`);
        },
      ),
  },
  {
    name: 'button-hides-under-window',
    task: '5.3.1',
    title:
      'The floating button hides while a window of the favorite-pages script is open',
    run: () =>
      withPage({}, async ({page}) => {
        await gotoPost(page);
        await page.evaluate(() => {
          const overlay = document.createElement('div');
          overlay.className = 'pfp-overlay';
          overlay.style.cssText = 'position:fixed;inset:0;z-index:10000';
          document.body.appendChild(overlay);
        });
        await page.waitForFunction(
          () =>
            getComputedStyle(document.getElementById('dmna-float-btn'))
              .display === 'none',
        );
        await page.evaluate(() =>
          document.querySelector('.pfp-overlay').remove(),
        );
        await page.waitForFunction(
          () =>
            getComputedStyle(document.getElementById('dmna-float-btn'))
              .display !== 'none',
        );
        await enterActive(page);
      }),
  },
  {
    name: 'near-box-tap',
    task: '5.1.4',
    title:
      'A tap that just misses a box selects it; the hint creates a new box',
    run: () =>
      withPage(
        {
          serverNotes: [
            // About 10 px wide on screen: too narrow for a fingertip.
            {id: 77, x: 1000, y: 1000, width: 50, height: 800, body: 'narrow'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const b = await page.locator('.dmna-note-box').boundingBox();
          const boxes = () => page.locator('.dmna-note-box').count();
          const hintShown = () =>
            page.evaluate(() => {
              const el = document.getElementById('dmna-create-hint');
              return !!el && getComputedStyle(el).display !== 'none';
            });
          const text = () => page.locator('#dmna-popover-input').inputValue();
          const midY = b.y + b.height / 2;

          // 8 px to the right of the box: selects it, shows the hint.
          await page.touchscreen.tap(b.x + b.width + 8, midY);
          await page.waitForSelector('#dmna-popover.show');
          assert.equal(await boxes(), 1, 'no new box on a near miss');
          assert.equal(await text(), 'narrow');
          assert.equal(await hintShown(), true, 'hint shown');

          // Cancel drops the hint with the selection.
          await page.locator('.dmna-popover-btn[data-action="cancel"]').tap();
          await page.waitForFunction(
            () => !document.querySelector('#dmna-popover.show'),
          );
          assert.equal(await hintShown(), false, 'hint gone after Cancel');

          // So does Commit, after editing the selected note.
          await page.touchscreen.tap(b.x + b.width + 8, midY);
          await page.waitForSelector('#dmna-popover.show');
          assert.equal(await hintShown(), true, 'hint shown again');
          await page.locator('#dmna-popover-input').fill('narrow, edited');
          await page.locator('.dmna-popover-btn[data-action="confirm"]').tap();
          await page.waitForFunction(
            () => !document.querySelector('#dmna-popover.show'),
          );
          assert.equal(await hintShown(), false, 'hint gone after Commit');
          assert.equal(await boxes(), 1, 'Commit creates no extra box');

          // Same near miss, then a second tap on the same spot.
          await page.touchscreen.tap(b.x + b.width + 8, midY);
          await page.waitForSelector('#dmna-popover.show');
          await page.touchscreen.tap(b.x + b.width + 8, midY);
          await page.waitForFunction(
            () => document.querySelectorAll('.dmna-note-box').length === 2,
          );
          assert.equal(await text(), '', 'popover is on the new box');
          assert.equal(await hintShown(), false, 'hint gone after creating');
          // Focus lands on the next animation frame.
          await page.waitForFunction(
            () => document.activeElement?.id === 'dmna-popover-input',
            null,
            {timeout: 3000},
          );
        },
      ),
  },
  {
    name: 'dense-notes-zoomed',
    task: '5.1.4',
    title: 'Packed tiny notes under 5x zoom: the hint never blocks a neighbour',
    run: () => {
      // Like post #9901204 on a phone: boxes ~4 px wide, ~10 px apart.
      const serverNotes = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          serverNotes.push({
            id: 100 + r * 8 + c,
            x: 700 + c * 68,
            y: 900 + r * 68,
            width: 19,
            height: 19,
            body: `r${r}c${c}`,
          });
        }
      }
      return withPage({serverNotes}, async ({page}) => {
        await gotoPost(page);
        await enterActive(page);
        await page.waitForSelector('.dmna-note-box');
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor: 5});
        await page.evaluate(() =>
          [...document.querySelectorAll('.dmna-note-box')][27].scrollIntoView({
            block: 'center',
            inline: 'center',
          }),
        );
        await page.waitForTimeout(400);
        // Tap coords are CSS px from the visual viewport's corner; `px`
        // is one on-screen px in those units.
        const at = i =>
          page.evaluate(i => {
            const vv = window.visualViewport;
            const r = [...document.querySelectorAll('.dmna-note-box')][
              i
            ].getBoundingClientRect();
            return {
              x: r.left - vv.offsetLeft,
              y: r.top - vv.offsetTop,
              w: r.width,
              h: r.height,
              px: 1 / vv.scale,
              onScreen:
                r.left >= vv.offsetLeft &&
                r.right <= vv.offsetLeft + vv.width &&
                r.top >= vv.offsetTop &&
                r.bottom <= vv.offsetTop + vv.height,
            };
          }, i);
        const state = () =>
          page.evaluate(() => {
            const vv = window.visualViewport;
            const hint = document.getElementById('dmna-create-hint');
            const shown = !!hint && getComputedStyle(hint).display !== 'none';
            const target = hint?.querySelector('.dmna-create-hint-target');
            return {
              boxes: document.querySelectorAll('.dmna-note-box').length,
              text: document.querySelector('#dmna-popover.show')
                ? document.getElementById('dmna-popover-input').value
                : null,
              hint: shown
                ? hint.getBoundingClientRect().width * vv.scale
                : null,
              target: shown
                ? target.getBoundingClientRect().width * vv.scale
                : null,
            };
          });

        // A direct tap on a 19 px box selects it.
        let a = await at(27);
        await page.touchscreen.tap(a.x + a.w / 2, a.y + a.h / 2);
        await page.waitForSelector('#dmna-popover.show');
        const picked = (await state()).text;
        assert.match(picked, /^r\dc\d$/);
        await page.evaluate(() =>
          document
            .querySelector('.dmna-popover-btn[data-action="cancel"]')
            .click(),
        );
        await page.waitForTimeout(200);

        // Missing it by 12 on-screen px selects the same box.
        a = await at(27);
        await page.touchscreen.tap(a.x + a.w + 12 * a.px, a.y + a.h / 2);
        await page.waitForSelector('#dmna-popover.show');
        let s = await state();
        assert.equal(s.boxes, 64, 'no new box');
        assert.equal(s.text, picked, 'the box that was aimed at');
        // The outline is the default box, which keeps its on-screen
        // size under zoom (about 41 px here, not 5x that); the "+" fills
        // it up to 44 px.
        assert.ok(s.hint > 35 && s.hint < 50, `outline ${s.hint}px on screen`);
        assert.ok(
          s.target > 30 && s.target <= 44.5,
          `target ${s.target}px on screen`,
        );

        // A neighbour inside the outline is still selected by tapping it.
        const neighbours = [];
        for (const i of [28, 26, 19, 35, 20, 36]) {
          neighbours.push(await at(i));
        }
        const n = neighbours.find(q => q.onScreen);
        assert.ok(n, 'a neighbour is on screen');
        await page.touchscreen.tap(n.x + n.w / 2, n.y + n.h / 2);
        await page.waitForTimeout(300);
        s = await state();
        assert.equal(s.boxes, 64, 'tapping a neighbour creates nothing');
        assert.notEqual(s.text, picked, 'the neighbour is selected');
        assert.match(s.text, /^r\dc\d$/);
      });
    },
  },
  {
    name: 'ambiguous-tap-chooser',
    task: '5.1.4',
    title: 'A tap between two boxes asks which note; a row takes two taps',
    run: () =>
      withPage(
        {
          serverNotes: [
            // Two narrow bubbles about 14 px apart on screen.
            {
              id: 77,
              x: 1000,
              y: 1000,
              width: 50,
              height: 800,
              body: 'left one',
            },
            {
              id: 78,
              x: 1120,
              y: 1000,
              width: 50,
              height: 800,
              body: '<b>right</b> one',
            },
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForFunction(
            () => document.querySelectorAll('.dmna-note-box').length === 2,
          );
          const rects = await page.evaluate(() =>
            [...document.querySelectorAll('.dmna-note-box')]
              .map(el => el.getBoundingClientRect())
              .map(r => ({x: r.left, y: r.top, w: r.width, h: r.height}))
              .sort((a, b) => a.x - b.x),
          );
          const [left, right] = rects;
          const midX = (left.x + left.w + right.x) / 2;
          const midY = left.y + left.h / 2;
          const chooserShown = () =>
            page.evaluate(() => {
              const el = document.getElementById('dmna-note-chooser');
              return !!el && el.classList.contains('is-open');
            });
          const popoverShown = () =>
            page
              .locator('#dmna-popover.show')
              .count()
              .then(n => n === 1);
          const rows = page.locator(
            '#dmna-note-chooser .dmna-chooser-item:not(.dmna-chooser-new)',
          );
          const boxes = () => page.locator('.dmna-note-box').count();

          // Between the two: nothing is selected, the chooser lists both.
          await page.touchscreen.tap(midX, midY);
          await page.waitForFunction(() => {
            const el = document.getElementById('dmna-note-chooser');
            return !!el && el.classList.contains('is-open');
          });
          assert.equal(await popoverShown(), false, 'no popover yet');
          // It slides in: still moving right after opening, settled after.
          const cardState = () =>
            page.evaluate(() => {
              const card = document.querySelector(
                '#dmna-note-chooser .dmna-chooser-card',
              );
              const cs = getComputedStyle(card);
              return {opacity: Number(cs.opacity), transform: cs.transform};
            });
          await page.waitForTimeout(400);
          const settled = await cardState();
          assert.equal(settled.opacity, 1, 'fully shown once settled');
          assert.ok(
            settled.transform === 'none' ||
              /matrix\(1, 0, 0, 1, 0, 0\)/.test(settled.transform),
            `in place once settled (${settled.transform})`,
          );
          const hintShown = () =>
            page.evaluate(() => {
              const el = document.getElementById('dmna-create-hint');
              return !!el && getComputedStyle(el).display !== 'none';
            });
          assert.equal(
            await hintShown(),
            true,
            'the outline shows where a new note would go',
          );
          assert.deepEqual(
            (await rows.locator('.dmna-chooser-text').allTextContents()).sort(),
            ['left one', 'right one'],
          );

          // First tap on a row marks its box; the popover stays closed.
          const rightRow = rows.filter({hasText: 'right one'});
          await rightRow.tap();
          assert.equal(await popoverShown(), false, 'still no popover');
          const marked = await page.evaluate(() => {
            const el = document.querySelector('.dmna-note-box.is-chooser-pick');
            return el ? el.getBoundingClientRect().left : null;
          });
          assert.ok(
            marked !== null && Math.abs(marked - right.x) < 1,
            'the right box is marked',
          );

          // Second tap on the same row opens that note.
          await rightRow.tap();
          await page.waitForSelector('#dmna-popover.show');
          assert.equal(
            await page.locator('#dmna-popover-input').inputValue(),
            '<b>right</b> one',
          );
          assert.equal(await chooserShown(), false, 'chooser closed');
          assert.equal(
            await page.locator('.dmna-note-box.is-chooser-pick').count(),
            0,
            'mark removed',
          );
          await page.locator('.dmna-popover-btn[data-action="cancel"]').tap();
          await page.waitForFunction(
            () => !document.querySelector('#dmna-popover.show'),
          );

          // A tap elsewhere closes the chooser and does nothing else.
          await page.touchscreen.tap(midX, midY);
          await page.waitForFunction(() => {
            const el = document.getElementById('dmna-note-chooser');
            return !!el && el.classList.contains('is-open');
          });
          await page.touchscreen.tap(60, left.y - 80);
          await page.waitForTimeout(300);
          assert.equal(await chooserShown(), false, 'closed by outside tap');
          assert.equal(await hintShown(), false, 'outline gone with the list');
          assert.equal(await boxes(), 2, 'outside tap creates nothing');
          assert.equal(await popoverShown(), false);

          // Esc closes it too.
          await page.touchscreen.tap(midX, midY);
          await page.waitForFunction(() => {
            const el = document.getElementById('dmna-note-chooser');
            return !!el && el.classList.contains('is-open');
          });
          await page.keyboard.press('Escape');
          assert.equal(await chooserShown(), false, 'closed by Esc');
          // Slides out, then leaves the page.
          await page.waitForFunction(
            () => document.getElementById('dmna-note-chooser').hidden,
            null,
            {timeout: 2000},
          );
          assert.equal(await boxes(), 2);

          // The last row creates the new box.
          await page.touchscreen.tap(midX, midY);
          await page.waitForFunction(() => {
            const el = document.getElementById('dmna-note-chooser');
            return !!el && el.classList.contains('is-open');
          });
          await page.locator('#dmna-note-chooser .dmna-chooser-new').tap();
          await page.waitForFunction(
            () => document.querySelectorAll('.dmna-note-box').length === 3,
          );
          assert.equal(
            await page.locator('#dmna-popover-input').inputValue(),
            '',
          );
        },
      ),
  },
  {
    name: 'zoomed-default-size',
    task: '5.1.4',
    title: 'A new box is the same size on screen at 1x and 6x zoom',
    run: async () => {
      const sizeOnScreen = zoom =>
        withPage({}, async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          if (zoom !== 1) {
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Emulation.setPageScaleFactor', {
              pageScaleFactor: zoom,
            });
            await page.evaluate(() => window.scrollTo(0, 200));
            await page.waitForTimeout(300);
          }
          // Tap coords are CSS px from the visual viewport's corner.
          const vv = await page.evaluate(() => ({
            w: window.visualViewport.width,
            h: window.visualViewport.height,
          }));
          await page.touchscreen.tap(vv.w / 2, vv.h / 3);
          await page.waitForSelector('.dmna-note-box');
          // The border grows with zoom, so compare the rectangle inside
          // it (clientWidth would round to whole px).
          return page.evaluate(() => {
            const el = document.querySelector('.dmna-note-box');
            const cs = getComputedStyle(el);
            const inner =
              el.getBoundingClientRect().width -
              parseFloat(cs.borderLeftWidth) -
              parseFloat(cs.borderRightWidth);
            return inner * window.visualViewport.scale;
          });
        });
      const plain = await sizeOnScreen(1);
      const zoomed = await sizeOnScreen(6);
      assert.ok(Math.abs(plain - 48) < 1.5, `1x: ${plain}px`);
      assert.ok(
        Math.abs(zoomed - plain) < 2,
        `6x: ${zoomed}px on screen vs ${plain}px at 1x`,
      );
    },
  },
  {
    name: 'native-box-model',
    task: '5.1.5',
    title: "A box is drawn like Danbooru's: 1 px border outside the rectangle",
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 77, x: 500, y: 500, width: 400, height: 300, body: 'n'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const m = await page.evaluate(() => {
            const img = document
              .getElementById('image')
              .getBoundingClientRect();
            const el = document.querySelector('.dmna-note-box');
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return {
              scale: img.width / 2000,
              left: r.left - img.left,
              top: r.top - img.top,
              width: r.width,
              height: r.height,
              border: cs.borderTopWidth,
              sizing: cs.boxSizing,
            };
          });
          // Danbooru: left/top at x/y, content w × h, 1 px border around.
          const near = (a, b, what) =>
            assert.ok(Math.abs(a - b) < 0.6, `${what}: ${a} vs ${b}`);
          assert.equal(m.sizing, 'content-box');
          assert.equal(m.border, '1px');
          near(m.left, 500 * m.scale, 'left edge');
          near(m.top, 500 * m.scale, 'top edge');
          near(m.width, 400 * m.scale + 2, 'outer width');
          near(m.height, 300 * m.scale + 2, 'outer height');
        },
      ),
  },
  {
    name: 'layout-shift',
    task: '5.1.6',
    title: 'Boxes follow the image when the page above it grows or shrinks',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 77, x: 500, y: 500, width: 400, height: 300, body: 'n'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          // Danbooru pins html and body to the viewport height, so the
          // body box does not grow with its content.
          await page.addStyleTag({content: 'html, body { height: 100%; }'});
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const b = await page.locator('.dmna-note-box').boundingBox();
          await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
          await page.waitForSelector('#dmna-popover.show');
          const offsets = () =>
            page.evaluate(
              () =>
                new Promise(resolve =>
                  requestAnimationFrame(() =>
                    requestAnimationFrame(() => {
                      const top = sel =>
                        document.querySelector(sel).getBoundingClientRect().top;
                      const img = top('#image');
                      resolve({
                        box: top('.dmna-note-box') - img,
                        popover: top('#dmna-popover') - img,
                      });
                    }),
                  ),
                ),
            );
          const near = (a, b, what) =>
            assert.ok(Math.abs(a - b) < 0.6, `${what}: ${a} vs ${b}`);
          const before = await offsets();

          // The mobile nav opening: an element above the image grows.
          await page.evaluate(() => {
            document.querySelector('header').style.height = '300px';
          });
          const opened = await offsets();
          near(opened.box, before.box, 'box after the header grew');
          near(opened.popover, before.popover, 'popover after the header grew');

          await page.evaluate(() => {
            document.querySelector('header').style.height = '60px';
          });
          const closed = await offsets();
          near(closed.box, before.box, 'box after the header shrank');

          // A new element nothing was watching: caught at the next scroll.
          await page.evaluate(() => {
            const el = document.createElement('div');
            el.style.height = '120px';
            document.querySelector('.image-container').before(el);
            window.scrollBy(0, 10);
          });
          await page.waitForTimeout(100);
          const inserted = await offsets();
          near(inserted.box, before.box, 'box after an element was inserted');
        },
      ),
  },
  {
    name: 'resize-at-edge',
    task: '5.2.0',
    title: 'Pulling a resize handle past the image edge leaves the box alone',
    run: () =>
      withPage(
        {
          // Bottom-left corner of the 2000 × 2800 image.
          serverNotes: [
            {id: 77, x: 0, y: 2400, width: 400, height: 400, body: 'corner'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          await page
            .locator('.dmna-note-box')
            .evaluate(el => el.scrollIntoView({block: 'center'}));
          await page.waitForTimeout(200);
          const b = await page.locator('.dmna-note-box').boundingBox();
          await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
          await page.waitForSelector('.dmna-note-box.is-active');
          const rect = () =>
            page.evaluate(() => {
              const img = document
                .getElementById('image')
                .getBoundingClientRect();
              const r = document
                .querySelector('.dmna-note-box')
                .getBoundingClientRect();
              return {
                left: r.left - img.left,
                top: r.top - img.top,
                width: r.width,
                height: r.height,
              };
            });
          const same = (a, b, what) => {
            for (const k of ['left', 'top', 'width', 'height']) {
              assert.ok(
                Math.abs(a[k] - b[k]) < 0.6,
                `${what}: ${k} ${a[k]} -> ${b[k]}`,
              );
            }
          };
          const before = await rect();
          const se = await center(
            page,
            '.dmna-note-box.is-active .dmna-handle-se',
          );

          // Down, past the bottom edge: nothing may change.
          await touchDrag(page, se, {x: 0, y: 60});
          same(before, await rect(), 'pulled down');

          // Down and right: only the width has room to grow.
          const se2 = await center(
            page,
            '.dmna-note-box.is-active .dmna-handle-se',
          );
          await touchDrag(page, se2, {x: 40, y: 60});
          const grown = await rect();
          assert.ok(
            grown.width > before.width + 30,
            `width grew: ${before.width} -> ${grown.width}`,
          );
          same({...before, width: grown.width}, grown, 'pulled down and right');
        },
      ),
  },
  {
    name: 'far-tap-creates',
    task: '5.1.4',
    title: 'A tap away from every box still creates a box at once',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 77, x: 1000, y: 1000, width: 50, height: 800, body: 'narrow'},
          ],
        },
        async ({page}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box');
          const b = await page.locator('.dmna-note-box').boundingBox();
          await page.touchscreen.tap(b.x + b.width + 60, b.y + b.height / 2);
          await page.waitForFunction(
            () => document.querySelectorAll('.dmna-note-box').length === 2,
          );
          assert.equal(
            await page.locator('#dmna-popover-input').inputValue(),
            '',
          );
        },
      ),
  },
  {
    name: 'drag-layout-reads',
    task: '3.2',
    title:
      'Dragging a selected box reads the image rect a constant number of times',
    run: () =>
      withPage({page: {preScript: COUNT_GBCR}}, async ({page}) => {
        await gotoPost(page);
        await enterActive(page);
        await createConfirmedNote(page, 'drag me', {x: 200, y: 300});
        const c = await center(page, '.dmna-note-box');
        await page.touchscreen.tap(c.x, c.y);
        await page.waitForSelector('#dmna-popover.show');
        await page.locator('#dmna-popover-input').blur();
        const leftBefore = await page.evaluate(
          () => document.querySelector('.dmna-note-box').style.left,
        );
        await page.evaluate(() => {
          window.__gbcr = 0;
        });
        await touchDrag(page, c, {x: 90, y: 60}, 30);
        await page.waitForTimeout(100);
        const r = await page.evaluate(() => ({
          gbcr: window.__gbcr,
          left: document.querySelector('.dmna-note-box').style.left,
        }));
        assert.notEqual(r.left, leftBefore, 'box moved');
        assert.ok(r.gbcr <= 3, `getBoundingClientRect calls: ${r.gbcr}`);
      }),
  },
  {
    name: 'mouse-resize-keys',
    task: '7.9',
    title:
      'With a mouse, Shift keeps a resize’s ratio and a move to one axis, Alt resizes around the center, and a key pressed mid-drag applies at once',
    run: () =>
      withPage(
        {
          contextOptions: {
            viewport: {width: 1280, height: 900},
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
          },
          serverNotes: [
            {id: 71, x: 600, y: 600, width: 400, height: 200, body: 'Keys'},
          ],
        },
        async ({page, errors}) => {
          const BOX = '.dmna-note-box[data-note-id="71"]';
          const click = async selector => {
            const c = await center(page, selector);
            await page.mouse.click(c.x, c.y);
          };
          // The note's own rectangle: the border sits outside it.
          const box = () =>
            page.evaluate(sel => {
              const el = document.querySelector(sel);
              const r = el.getBoundingClientRect();
              const b = parseFloat(getComputedStyle(el).borderLeftWidth);
              return {
                x: r.left + b,
                y: r.top + b,
                w: r.width - 2 * b,
                h: r.height - 2 * b,
              };
            }, BOX);
          const near = (a, b, what) =>
            assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} vs ${b}`);

          await gotoPost(page);
          await click('#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click('.dmna-menu-item[data-action="edit"]');
          await page.waitForTimeout(150);
          await click(BOX);
          await page.waitForSelector('#dmna-popover.show');
          const start = await box();

          // Shift on the SE handle: the ratio holds, the NW corner stays.
          const se = await center(page, `${BOX} .dmna-handle-se`);
          await page.mouse.move(se.x, se.y);
          await page.keyboard.down('Shift');
          await page.mouse.down();
          await page.mouse.move(se.x + 60, se.y + 5, {steps: 5});
          const ratio = await box();
          near(ratio.x, start.x, 'Shift: left');
          near(ratio.y, start.y, 'Shift: top');
          near(ratio.w, start.w + 60, 'Shift: width follows the pointer');
          near(ratio.w / ratio.h, start.w / start.h, 'Shift: ratio');

          // Alt pressed mid-drag, the pointer still: around the center.
          await page.keyboard.down('Alt');
          await page.waitForTimeout(50);
          const both = await box();
          near(both.x + both.w / 2, start.x + start.w / 2, 'Alt: center x');
          near(both.y + both.h / 2, start.y + start.h / 2, 'Alt: center y');
          near(both.w, start.w + 120, 'Alt: both sides grow');
          near(both.w / both.h, start.w / start.h, 'Alt + Shift: ratio');

          // Both released: back to the plain resize from the NW corner.
          await page.keyboard.up('Alt');
          await page.keyboard.up('Shift');
          await page.waitForTimeout(50);
          const plain = await box();
          near(plain.x, start.x, 'plain: left');
          near(plain.w, start.w + 60, 'plain: width');
          near(plain.h, start.h + 5, 'plain: height');
          await page.mouse.up();
          await page.waitForTimeout(100);

          // Shift on a move: only across.
          const before = await box();
          const c = await center(page, BOX);
          await page.keyboard.down('Shift');
          await page.mouse.move(c.x, c.y);
          await page.mouse.down();
          await page.mouse.move(c.x + 50, c.y + 20, {steps: 5});
          await page.mouse.up();
          await page.keyboard.up('Shift');
          await page.waitForTimeout(100);
          const moved = await box();
          near(moved.x, before.x + 50, 'Shift move: across');
          near(moved.y, before.y, 'Shift move: not down');
          assert.equal(
            await page.evaluate(
              s => document.querySelector(s).classList.contains('is-active'),
              BOX,
            ),
            true,
            'still selected',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'mouse-drag-create',
    task: '7.20',
    title:
      'A mouse drag on the image makes one box of its size, a click one default box; a drag let go off the image leaves the next finger tap to make a box',
    run: () =>
      withPage(
        {
          // A laptop with a touch screen: a mouse and a finger.
          contextOptions: {
            viewport: {width: 1280, height: 900},
            isMobile: false,
            hasTouch: true,
            deviceScaleFactor: 1,
          },
        },
        async ({page}) => {
          const boxes = () => page.locator('.dmna-note-box').count();
          const closeFresh = async () => {
            // Esc on a fresh blank note takes it away.
            await page.keyboard.press('Escape');
            await page.waitForFunction(
              () => document.querySelectorAll('.dmna-note-box').length === 0,
            );
          };
          await gotoPost(page);
          await enterActive(page);
          const img = await page.locator('#image').boundingBox();
          const x0 = img.x + 100;
          const y0 = Math.max(img.y, 0) + 100;

          // A drag: one box, the size dragged (its border sits outside).
          await page.mouse.move(x0, y0);
          await page.mouse.down();
          await page.mouse.move(x0 + 150, y0 + 80, {steps: 6});
          assert.equal(await page.locator('#dmna-drag-ghost').count(), 1);
          await page.mouse.up();
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(100);
          assert.equal(await boxes(), 1, 'one box from a drag');
          assert.equal(await page.locator('#dmna-drag-ghost').count(), 0);
          const r = await page.locator('.dmna-note-box').boundingBox();
          assert.ok(Math.abs(r.width - 2 - 150) <= 1, `width ${r.width}`);
          assert.ok(Math.abs(r.height - 2 - 80) <= 1, `height ${r.height}`);
          await closeFresh();

          // A click: one default box, not a second from the click.
          await page.mouse.click(x0 + 300, y0 + 100);
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(100);
          assert.equal(await boxes(), 1, 'one box from a click');
          await closeFresh();

          // A drag let go off the image (left of it): the box stops at
          // the edge, and the click goes elsewhere.
          await page.mouse.move(img.x + 60, y0 + 200);
          await page.mouse.down();
          await page.mouse.move(img.x - 40, y0 + 280, {steps: 6});
          await page.mouse.up();
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(100);
          assert.equal(await boxes(), 1, 'one box from a drag off the image');
          await closeFresh();

          // The next finger tap still makes a box.
          await page.touchscreen.tap(x0 + 300, y0 + 300);
          await page.waitForFunction(
            () => document.querySelectorAll('.dmna-note-box').length === 1,
            null,
            {timeout: 2000},
          );
        },
      ),
  },
  {
    name: 'mouse-eight-handles',
    task: '7.11',
    title:
      'With a mouse every corner and side of the selected box resizes toward itself, the body moves it, and Ctrl+Z steps back unless the textarea was just typed in',
    run: () =>
      withPage(
        {
          contextOptions: {
            viewport: {width: 1280, height: 900},
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
          },
          serverNotes: [
            {id: 72, x: 600, y: 600, width: 400, height: 300, body: 'Eight'},
          ],
        },
        async ({page, errors}) => {
          const BOX = '.dmna-note-box[data-note-id="72"]';
          const click = async selector => {
            const c = await center(page, selector);
            await page.mouse.click(c.x, c.y);
          };
          const box = () =>
            page.evaluate(sel => {
              const el = document.querySelector(sel);
              const r = el.getBoundingClientRect();
              const b = parseFloat(getComputedStyle(el).borderLeftWidth);
              return {
                x: r.left + b,
                y: r.top + b,
                w: r.width - 2 * b,
                h: r.height - 2 * b,
              };
            }, BOX);
          const near = (a, b, what) =>
            assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} vs ${b}`);
          const pull = async (position, dx, dy) => {
            const h = await center(page, `${BOX} .dmna-handle-${position}`);
            await page.mouse.move(h.x, h.y);
            await page.mouse.down();
            await page.mouse.move(h.x + dx, h.y + dy, {steps: 5});
            await page.mouse.up();
            await page.waitForTimeout(100);
          };

          await gotoPost(page);
          await click('#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click('.dmna-menu-item[data-action="edit"]');
          await page.waitForTimeout(150);
          await click(BOX);
          await page.waitForSelector('#dmna-popover.show');

          // Eight handles, each small and centered on the border.
          const handles = await page.evaluate(sel => {
            const el = document.querySelector(sel);
            const r = el.getBoundingClientRect();
            return [...el.querySelectorAll('.dmna-handle')].map(h => {
              const hr = h.getBoundingClientRect();
              return {
                at: h.dataset.corner,
                shown: getComputedStyle(h).display !== 'none',
                cursor: getComputedStyle(h).cursor,
                cx: hr.left + hr.width / 2 - r.left,
                cy: hr.top + hr.height / 2 - r.top,
                small: Math.min(hr.width, hr.height) <= 12,
              };
            });
          }, BOX);
          const outer = await page.evaluate(
            sel => document.querySelector(sel).getBoundingClientRect().width,
            BOX,
          );
          assert.equal(handles.length, 8);
          for (const h of handles) {
            assert.ok(h.shown && h.small, `${h.at} shown and small`);
            assert.match(h.cursor, /-resize$/, `${h.at} cursor`);
            if (h.at.includes('w')) near(h.cx, 0.5, `${h.at} on the left`);
            if (h.at.includes('e')) near(h.cx, outer - 0.5, `${h.at} right`);
          }
          assert.equal(
            await page.evaluate(
              sel => getComputedStyle(document.querySelector(sel)).cursor,
              BOX,
            ),
            'move',
          );

          const start = await box();
          await pull('ne', 30, -20);
          let g = await box();
          near(g.x, start.x, 'NE: left stays');
          near(g.y + g.h, start.y + start.h, 'NE: bottom stays');
          near(g.w, start.w + 30, 'NE: wider');
          near(g.h, start.h + 20, 'NE: taller');

          const afterNe = g;
          await pull('e', 25, 40);
          g = await box();
          near(g.w, afterNe.w + 25, 'E: wider');
          near(g.h, afterNe.h, 'E: height stays');
          near(g.y, afterNe.y, 'E: top stays');

          const afterE = g;
          await pull('s', -30, 15);
          g = await box();
          near(g.h, afterE.h + 15, 'S: taller');
          near(g.w, afterE.w, 'S: width stays');

          const afterS = g;
          const c = await center(page, BOX);
          await page.mouse.move(c.x, c.y);
          await page.mouse.down();
          await page.mouse.move(c.x - 40, c.y + 10, {steps: 5});
          await page.mouse.up();
          await page.waitForTimeout(100);
          g = await box();
          near(g.x, afterS.x - 40, 'body: moved across');
          near(g.w, afterS.w, 'body: size stays');

          // Ctrl+Z steps back one gesture at a time.
          await page.keyboard.press('Control+z');
          g = await box();
          near(g.x, afterS.x, 'undo the move');
          await page.keyboard.press('Control+z');
          g = await box();
          near(g.h, afterE.h, 'undo S');

          // Typing in the textarea: Ctrl+Z is the textarea's own.
          await page.focus('#dmna-popover-input');
          await page.keyboard.press('End');
          await page.keyboard.type('xy');
          await page.keyboard.press('Control+z');
          const typed = await page.inputValue('#dmna-popover-input');
          assert.ok(
            typed !== 'Eightxy' && typed.startsWith('Eight'),
            `the typing is undone: ${typed}`,
          );
          g = await box();
          near(g.w, afterE.w, 'the box is left alone');

          // A press elsewhere hands Ctrl+Z back to the note.
          await page.mouse.click(c.x - 20, c.y);
          await page.keyboard.press('Control+z');
          g = await box();
          near(g.w, afterNe.w, 'undo E');
          assert.equal(
            await page.inputValue('#dmna-popover-input'),
            typed,
            'the text stays',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'mouse-eight-handles-embed',
    task: '7.11',
    title:
      'In the Embed view too, a mouse resizes from every corner and side and Ctrl+Z steps back',
    run: () =>
      withPage(
        {
          contextOptions: {
            viewport: {width: 1280, height: 900},
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
          },
          serverNotes: [
            {id: 73, x: 600, y: 600, width: 400, height: 300, body: 'Embed'},
          ],
        },
        async ({page, errors}) => {
          const BOX = '.dmna-note-box[data-note-id="73"]';
          const click = async selector => {
            const c = await center(page, selector);
            await page.mouse.click(c.x, c.y);
          };
          const box = () =>
            page.evaluate(sel => {
              const r = document.querySelector(sel).getBoundingClientRect();
              return {x: r.left, y: r.top, w: r.width, h: r.height};
            }, BOX);
          const near = (a, b, what) =>
            assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} vs ${b}`);
          const pull = async (position, dx, dy) => {
            const h = await center(page, `${BOX} .dmna-handle-${position}`);
            await page.mouse.move(h.x, h.y);
            await page.mouse.down();
            await page.mouse.move(h.x + dx, h.y + dy, {steps: 5});
            await page.mouse.up();
            await page.waitForTimeout(100);
          };

          await gotoPost(page);
          await click('#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click('.dmna-menu-item[data-action="embed"]');
          await page.waitForTimeout(300);
          await click(BOX);
          await page.waitForSelector('#dmna-popover.show.is-embed');
          assert.equal(
            await page.evaluate(
              sel =>
                [...document.querySelectorAll(`${sel} .dmna-handle`)].filter(
                  h => getComputedStyle(h).display !== 'none',
                ).length,
              BOX,
            ),
            8,
          );

          const start = await box();
          await pull('sw', -30, 20);
          let g = await box();
          near(g.x, start.x - 30, 'SW: left moves');
          near(g.y, start.y, 'SW: top stays');
          near(g.w, start.w + 30, 'SW: wider');
          near(g.h, start.h + 20, 'SW: taller');

          const afterSw = g;
          await pull('n', 10, -25);
          g = await box();
          near(g.h, afterSw.h + 25, 'N: taller');
          near(g.x, afterSw.x, 'N: left stays');
          near(g.w, afterSw.w, 'N: width stays');

          await page.keyboard.press('Control+z');
          g = await box();
          near(g.h, afterSw.h, 'undo N');
          near(g.y, afterSw.y, 'undo N: top');
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'touch-handles-unchanged',
    task: '7.11',
    title:
      'On a phone the selected box keeps its four corner touch zones: NW/SE resize, NE/SW move, no side handles',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 74, x: 600, y: 600, width: 600, height: 500, body: 'Touch'},
          ],
        },
        async ({page, errors}) => {
          const BOX = '.dmna-note-box[data-note-id="74"]';
          await gotoPost(page);
          await enterActive(page);
          const c = await center(page, BOX);
          await page.touchscreen.tap(c.x, c.y);
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(150);
          const shown = await page.evaluate(sel => {
            const out = {};
            for (const h of document.querySelectorAll(`${sel} .dmna-handle`)) {
              const r = h.getBoundingClientRect();
              out[h.dataset.corner] =
                getComputedStyle(h).display === 'none'
                  ? null
                  : Math.round(r.width);
            }
            return out;
          }, BOX);
          assert.equal(shown.n, null);
          assert.equal(shown.e, null);
          assert.equal(shown.s, null);
          assert.equal(shown.w, null);
          for (const at of ['nw', 'ne', 'sw', 'se']) {
            assert.ok(shown[at] > 12, `${at} keeps its touch zone`);
          }

          const before = await page.evaluate(
            sel => document.querySelector(sel).getBoundingClientRect().toJSON(),
            BOX,
          );
          const ne = await center(page, `${BOX} .dmna-handle-ne`);
          await touchDrag(page, ne, {x: -30, y: 20});
          await page.waitForTimeout(150);
          const after = await page.evaluate(
            sel => document.querySelector(sel).getBoundingClientRect().toJSON(),
            BOX,
          );
          assert.ok(
            Math.abs(after.width - before.width) <= 1,
            'NE moves, not resizes',
          );
          assert.ok(after.left < before.left - 10, 'NE moved the box');
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'no-box-while-notes-load',
    task: '7.14',
    title:
      'Edit and Embed: a tap on the image while the post’s notes are still loading makes no box and says so; once they are in, a tap makes one',
    run: async () => {
      for (const view of ['edit', 'embed']) {
        await withPage(
          {serverNotes: [LOADING_NOTE], hold: ['GET /notes.json']},
          async ({page, errors, release}) => {
            await gotoPost(page);
            await tapArcItem(page, view);
            await page.waitForFunction(() =>
              document.body.classList.contains('dmna-mode-active'),
            );
            await page.waitForTimeout(300);
            const img = await page.locator('#image').boundingBox();
            const at = {
              x: img.x + img.width * 0.2,
              y: img.y + img.height * 0.2,
            };
            await page.touchscreen.tap(at.x, at.y);
            await page.waitForTimeout(300);
            assert.equal(
              await page.locator('.dmna-note-box').count(),
              0,
              `${view}: no box while loading`,
            );
            assert.match(
              await page
                .locator('#dmna-toast.show .dmna-toast-msg')
                .innerText(),
              /Loading notes/,
            );

            release();
            await page.waitForSelector('.dmna-note-box[data-note-id="81"]');
            await page.touchscreen.tap(at.x, at.y);
            await page.waitForSelector('#dmna-popover.show');
            assert.equal(
              await page.locator('.dmna-note-box').count(),
              2,
              `${view}: a box once the notes are in`,
            );
            assert.deepEqual(errors, []);
          },
        );
      }
    },
  },
  {
    name: 'slow-post-info',
    task: '7.15',
    title:
      'While the post’s image size is still on its way no tap makes a box; once it is in, a tap makes one where it landed',
    run: () =>
      withPage(
        {
          serverNotes: [LOADING_NOTE],
          hold: ['GET /posts/123.json?only=image_width'],
        },
        async ({page, errors, release, waitHeld}) => {
          await gotoPost(page);
          await enterActive(page);
          await waitHeld('GET /posts/123.json?only=image_width');
          const at = await onImage(page, 0.2, 0.2);
          await page.touchscreen.tap(at.x, at.y);
          await page.waitForTimeout(300);
          assert.equal(await page.locator('.dmna-note-box').count(), 0);
          assert.match(await toastText(page), /Loading notes/);

          release();
          await page.waitForSelector('.dmna-note-box[data-note-id="81"]');
          await page.touchscreen.tap(at.x, at.y);
          await page.waitForSelector('#dmna-popover.show');
          const made = await page
            .locator('.dmna-note-box:not([data-note-id="81"])')
            .boundingBox();
          const mid = {
            x: made.x + made.width / 2,
            y: made.y + made.height / 2,
          };
          assert.ok(
            Math.abs(mid.x - at.x) < 3 && Math.abs(mid.y - at.y) < 3,
            `the box is where the tap was: ${JSON.stringify({mid, at})}`,
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'notes-load-view-switch-off',
    task: '7.15',
    title:
      'While the notes load: Embed still makes no box; off and on again, the new load shares the one request, the first load adds nothing and the note shows once',
    run: () =>
      withPage(
        {serverNotes: [LOADING_NOTE], hold: ['GET /notes.json']},
        async ({page, errors, log, release, waitHeld}) => {
          await gotoPost(page);
          await tapArcItem(page, 'edit');
          await waitHeld('GET /notes.json');
          await tapArcItem(page, 'embed');
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-view-embed'),
          );
          const at = await onImage(page, 0.2, 0.2);
          await page.touchscreen.tap(at.x, at.y);
          await page.waitForTimeout(300);
          assert.equal(
            await page.locator('.dmna-note-box').count(),
            0,
            'Embed: no cover while loading',
          );
          assert.match(await toastText(page), /Loading notes/);

          // Off, then on again: the new load shares the request still
          // out (one GET) and waits for it too.
          await toggleEdit(page);
          assert.equal(
            await page.evaluate(() =>
              document.body.classList.contains('dmna-mode-active'),
            ),
            false,
            'off',
          );
          await toggleEdit(page);
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-mode-active'),
          );
          await page.touchscreen.tap(at.x, at.y);
          await page.waitForTimeout(300);
          assert.equal(await page.locator('.dmna-note-box').count(), 0);

          release();
          await page.waitForSelector('.dmna-note-box[data-note-id="81"]');
          await page.waitForTimeout(300);
          assert.equal(
            await page.locator('.dmna-note-box').count(),
            1,
            'the note once, nothing from the first load',
          );
          assert.equal(
            log.filter(l => l.path.startsWith('/notes.json')).length,
            1,
            'one GET for both loads',
          );
          await page.touchscreen.tap(at.x, at.y);
          await page.waitForSelector('#dmna-popover.show');
          assert.equal(await page.locator('.dmna-note-box').count(), 2);
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'popover-fades-on-scroll',
    task: '7.18',
    title:
      'While a finger outside the note popover scrolls the page the popover is all but clear, and it comes back when the scrolling stops; a drag that begins on the popover, or a scroll no gesture began, leaves it as it is',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 85, x: 300, y: 300, width: 600, height: 300, body: 'note'},
          ],
        },
        async ({page, errors}) => {
          const look = () =>
            page.evaluate(() => ({
              fading: document.body.classList.contains('dmna-page-scrolling'),
              opacity: Number(
                getComputedStyle(document.getElementById('dmna-popover'))
                  .opacity,
              ),
              y: window.scrollY,
            }));
          /** Drags up from `from`; `during` runs with the finger down. */
          const dragUp = async (from, during) => {
            const cdp = await page.context().newCDPSession(page);
            const send = (type, y) =>
              cdp.send('Input.dispatchTouchEvent', {
                type,
                touchPoints: type === 'touchEnd' ? [] : [{x: from.x, y}],
              });
            await send('touchStart', from.y);
            for (let i = 1; i <= 20; i++) {
              await send('touchMove', from.y - 6 * i);
              await page.waitForTimeout(16);
            }
            // Past the 0.15 s fade.
            await page.waitForTimeout(250);
            const seen = await during();
            await send('touchEnd');
            await cdp.detach();
            return seen;
          };

          await gotoPost(page);
          await enterActive(page);
          await page.touchscreen.tap(
            ...Object.values(
              await center(page, '.dmna-note-box[data-note-id="85"]'),
            ),
          );
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(200);
          const pop = await page.locator('#dmna-popover').boundingBox();
          assert.deepEqual(
            {...(await look()), y: 0},
            {fading: false, opacity: 1, y: 0},
          );

          // A finger on the page under the popover.
          const outside = {x: pop.x + 40, y: pop.y + pop.height + 60};
          const held = await dragUp(outside, look);
          assert.ok(held.y > 50, `the page scrolled (${held.y})`);
          assert.equal(held.fading, true);
          assert.ok(held.opacity < 0.2, `all but clear (${held.opacity})`);
          await page.waitForTimeout(600);
          assert.deepEqual(
            {...(await look()), y: 0},
            {fading: false, opacity: 1, y: 0},
            'back once the scrolling stopped',
          );

          // A drag that begins on the popover scrolls the page as before.
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(300);
          const header = await center(page, '#dmna-popover-header');
          const onPopover = await dragUp(header, look);
          assert.ok(onPopover.y > 50, `the page scrolled (${onPopover.y})`);
          assert.equal(onPopover.fading, false);
          assert.equal(onPopover.opacity, 1);

          // A scroll no gesture began: the page's own, or the keyboard's.
          await page.waitForTimeout(500);
          await page.evaluate(() => window.scrollBy(0, 40));
          await page.waitForTimeout(100);
          assert.equal((await look()).fading, false);
          assert.deepEqual(errors, []);
        },
      ),
  },
];
