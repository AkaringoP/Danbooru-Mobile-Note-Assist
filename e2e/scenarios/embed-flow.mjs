// Embed view scenarios across views, states and gestures (v6.0, Task 6.27).
import assert from 'node:assert/strict';
import {
  center,
  enterActive,
  gotoPost,
  tapArcItem,
  touchDrag,
  withPage,
} from '../lib.mjs';
import {
  closePopover,
  openRow,
  selectNote,
  signature,
  tapOn,
} from './embed-popover.mjs';

/** Answers every preview with the body in `<i>`. */
const ITALIC_PREVIEW = {
  'POST /notes/preview.json': (route, req) =>
    route.fulfill({
      json: {sanitized_body: `<i>${JSON.parse(req.postData()).note.body}</i>`},
    }),
};

const pendingCount = page =>
  page.evaluate(
    () => document.getElementById('dmna-float-btn').dataset.pendingCount ?? '0',
  );

/** Each note box: its rectangle and state, by note id. */
const boxes = page =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('.dmna-note-box')].map(el => {
        const r = el.getBoundingClientRect();
        return [
          el.dataset.noteId,
          {
            rect: [r.left, r.top, r.width, r.height].map(
              v => Math.round(v * 10) / 10,
            ),
            deleted: el.classList.contains('is-deleted'),
            dirty: el.classList.contains('is-dirty'),
          },
        ];
      }),
    ),
  );

/** Each preview box: what it shows and its outline, by note id. */
const previews = page =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('#dmna-embed-layer > .note-box')].map(
        el => {
          const cs = getComputedStyle(el);
          const inner = el.querySelector('.note-box-inner-border');
          const r = el.getBoundingClientRect();
          return [
            el.dataset.noteId,
            {
              html: inner.innerHTML,
              outline: `${cs.outlineStyle} ${cs.outlineColor}`,
              background: cs.backgroundColor,
              textOpacity: getComputedStyle(inner).opacity,
              textVisibility: getComputedStyle(inner).visibility,
              rect: [r.left, r.top, r.width, r.height].map(
                v => Math.round(v * 10) / 10,
              ),
            },
          ];
        },
      ),
    ),
  );

const near = (a, b, what, tolerance = 0.6) =>
  a.forEach((v, i) =>
    assert.ok(
      Math.abs(v - b[i]) <= tolerance,
      `${what}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`,
    ),
  );

/** The look of every note box and the page around it in the Edit view. */
const editLook = page =>
  page.evaluate(() => {
    const r2 = v => Math.round(v * 100) / 100;
    const box = el => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return [
        el.dataset.noteId,
        ...[r.left, r.top, r.width, r.height].map(r2),
        cs.borderStyle,
        cs.borderWidth,
        cs.borderColor,
        cs.backgroundColor,
        cs.boxShadow,
        cs.opacity,
        cs.zIndex,
        cs.borderRadius,
        cs.transform,
        cs.touchAction,
      ].join(' ; ');
    };
    return {
      boxes: [...document.querySelectorAll('.dmna-note-box')].map(box),
      layer: !!document.getElementById('dmna-embed-layer'),
      nativeShown: [...document.querySelectorAll('.note-container .note-box')]
        .filter(el => !el.closest('#dmna-embed-layer'))
        .filter(el => getComputedStyle(el).display !== 'none').length,
    };
  });

/** Visible rectangles of the selected box and the note popover. */
const editingRects = page =>
  page.evaluate(() => {
    const vv = window.visualViewport;
    const vis = el => {
      const r = el.getBoundingClientRect();
      return {
        left: (r.left - vv.offsetLeft) * vv.scale,
        top: (r.top - vv.offsetTop) * vv.scale,
        right: (r.right - vv.offsetLeft) * vv.scale,
        bottom: (r.bottom - vv.offsetTop) * vv.scale,
      };
    };
    const id = document.querySelector('.dmna-note-box.is-active').dataset
      .noteId;
    return {
      vw: vv.width * vv.scale,
      vh: vv.height * vv.scale,
      box: vis(document.querySelector('.dmna-note-box.is-active')),
      preview: vis(
        document.querySelector(`#dmna-embed-layer > [data-note-id="${id}"]`),
      ),
      popover: vis(document.getElementById('dmna-popover')),
    };
  });

const overlaps = (a, b) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** A touch drag through CDP that calls `mid()` halfway. */
async function dragWithStop(page, from, delta, mid) {
  const cdp = await page.context().newCDPSession(page);
  const at = f => [{x: from.x + delta.x * f, y: from.y + delta.y * f}];
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: at(0),
  });
  for (let i = 1; i <= 20; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: at(i / 20),
    });
    await page.waitForTimeout(16);
    if (i === 10) {
      await mid();
    }
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
}

/** The selected box and its preview box, as drawn now. */
const coverPair = page =>
  page.evaluate(() => {
    const el = document.querySelector('.dmna-note-box.is-active');
    const pv = document.querySelector(
      `#dmna-embed-layer > [data-note-id="${el.dataset.noteId}"]`,
    );
    const rect = e => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    };
    return {box: rect(el), preview: rect(pv)};
  });

/**
 * The Edit boxes of `edit-view-unchanged`'s notes as v5.3.2 drew them
 * on this mock page (id, rect, border, background, shadow, opacity, z,
 * radius, transform, touch-action). Measured with the v5.3.2 bundle.
 */
const V532_BOXES = [
  '7 ; 41.19 ; 173.89 ; 125.59 ; 63.8 ; solid ; 1px ; rgb(0, 115, 255) ; rgba(0, 115, 255, 0.15) ; rgba(255, 255, 255, 0.4) 0px 0px 0px 1px ; 1 ; 180 ; 0px ; none ; manipulation',
  '8 ; 226.59 ; 173.89 ; 105 ; 63.8 ; solid ; 1px ; rgb(0, 115, 255) ; rgba(0, 115, 255, 0.15) ; rgba(255, 255, 255, 0.4) 0px 0px 0px 1px ; 1 ; 182 ; 0px ; none ; manipulation',
];

const SWITCH_NOTES = [
  {id: 7, x: 200, y: 400, width: 600, height: 300, body: 'alpha'},
  {id: 8, x: 1100, y: 400, width: 500, height: 300, body: 'beta'},
  {id: 9, x: 300, y: 1300, width: 600, height: 300, body: 'gamma'},
];

/**
 * Commits the open popover. The next box tap follows at once: after a
 * touch drag it must not be eaten by the drag's click guard.
 */
async function commit(page) {
  await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
  await page.waitForSelector('#dmna-popover:not(.show)', {state: 'attached'});
}

const OUTLINE = {
  clean: 'dashed rgb(0, 115, 255)',
  dirty: 'dashed rgb(67, 160, 71)',
  deleted: 'dashed rgb(229, 57, 53)',
  selected: 'solid rgb(255, 152, 0)',
};

export default [
  {
    name: 'view-switch-keeps-state',
    task: '6.27',
    title:
      'Edits, a move and a delete made in Edit show in Embed, stay pending, and ↶ in Embed takes them back',
    run: () =>
      withPage(
        {serverNotes: SWITCH_NOTES, api: ITALIC_PREVIEW},
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'edit');
          await page.waitForSelector('.dmna-note-box');
          const start = await boxes(page);

          // Edit: a committed text, a move, a delete.
          await selectNote(page, 7);
          await page.locator('#dmna-popover-input').fill('alpha edited');
          await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
          await page.waitForSelector('#dmna-popover:not(.show)', {
            state: 'attached',
          });
          await selectNote(page, 8);
          await touchDrag(
            page,
            await center(page, '.dmna-note-box.is-active'),
            {x: 30, y: 20},
          );
          await page.waitForTimeout(150);
          await commit(page);
          await selectNote(page, 9);
          await tapOn(page, '.dmna-popover-btn[data-action="delete"]');
          await page.waitForTimeout(200);
          if (await page.locator('#dmna-popover.show').count()) {
            await closePopover(page);
          }
          const edited = await boxes(page);
          assert.notDeepEqual(edited['8'].rect, start['8'].rect, 'moved');
          assert.equal(edited['9'].deleted, true, 'deleted');
          assert.equal(await pendingCount(page), '3');
          const draft = await page.evaluate(() =>
            localStorage.getItem('dmna_draft_123'),
          );

          // Embed shows all three and keeps them pending.
          await tapArcItem(page, 'embed');
          await page.waitForFunction(
            () =>
              document.querySelector('#dmna-embed-layer > [data-note-id="7"] i')
                ?.textContent === 'alpha edited',
          );
          let pv = await previews(page);
          let now = await boxes(page);
          assert.deepEqual(now, edited, 'boxes as left in Edit');
          near(pv['8'].rect, now['8'].rect, 'the moved preview');
          assert.equal(pv['9'].outline, OUTLINE.deleted);
          assert.equal(pv['7'].outline, OUTLINE.dirty);
          assert.equal(await pendingCount(page), '3');
          assert.equal(
            await page.evaluate(() => localStorage.getItem('dmna_draft_123')),
            draft,
            'draft unchanged by the switch',
          );

          // ↶ in Embed: the text and the move go back.
          await selectNote(page, 7);
          await tapOn(page, '#dmna-popover-undo');
          await page.waitForTimeout(200);
          assert.equal(
            await page.locator('#dmna-popover-input').inputValue(),
            'alpha',
          );
          await closePopover(page);
          await page.waitForFunction(
            () =>
              document.querySelector('#dmna-embed-layer > [data-note-id="7"]')
                ?.textContent === 'alpha',
          );
          await selectNote(page, 8);
          await tapOn(page, '#dmna-popover-undo');
          await page.waitForTimeout(200);
          await closePopover(page);
          now = await boxes(page);
          assert.deepEqual(now['8'].rect, start['8'].rect, '8 back in place');
          pv = await previews(page);
          near(pv['8'].rect, now['8'].rect, 'its preview with it');
          assert.equal(pv['7'].outline, OUTLINE.clean);
          assert.equal(pv['8'].outline, OUTLINE.clean);
          assert.equal(await pendingCount(page), '1');

          // Back in Edit: the delete is still there, the rest as undone.
          await tapArcItem(page, 'edit');
          await page.waitForTimeout(200);
          now = await boxes(page);
          assert.deepEqual(now['8'].rect, start['8'].rect);
          assert.equal(now['9'].deleted, true, 'still deleted in Edit');
          assert.equal(now['7'].dirty, false);
          assert.equal(await pendingCount(page), '1');
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'edit-view-unchanged',
    task: '6.27',
    title:
      'The Edit view looks the same on an embedded post, after a visit to Embed, and (with DMNA_BASELINE) as in the last release',
    run: async () => {
      const notes = [
        {id: 7, x: 200, y: 400, width: 600, height: 300, body: 'alpha'},
        {
          id: 8,
          x: 1100,
          y: 400,
          width: 500,
          height: 300,
          body: 'beta<div class="note-box-attributes level-2" style="background-color: #000000; transform: rotate(10deg);"></div>',
        },
      ];
      const lookAt = async (page, enter) => {
        await enter(page);
        await page.waitForSelector('.dmna-note-box');
        await page.waitForTimeout(300);
        const view = await editLook(page);
        await selectNote(page, 7);
        const popover = await signature(page);
        const embedLook = await page.evaluate(() =>
          document
            .getElementById('dmna-popover')
            .classList.contains('is-embed'),
        );
        await closePopover(page);
        return {view, popover, embedLook};
      };
      const viaArc = page => tapArcItem(page, 'edit');

      // A plain post, entered by the double tap every release has.
      const plain = await withPage({serverNotes: notes}, async ({page}) => {
        await gotoPost(page);
        return lookAt(page, enterActive);
      });
      assert.deepEqual(plain.view.boxes, V532_BOXES, 'boxes as in v5.3.2');
      assert.equal(plain.view.layer, false, 'no preview layer');
      assert.equal(plain.embedLook, false, 'no Embed tabs');

      await withPage(
        {serverNotes: notes, page: {embedded: true, nativeNotes: true}},
        async ({page, errors}) => {
          await gotoPost(page);
          await page.waitForSelector('.embedded-notes .note-box');
          const embedded = await lookAt(page, viaArc);
          assert.deepEqual(embedded.view.boxes, plain.view.boxes, 'boxes');
          assert.equal(embedded.view.layer, false, 'no preview layer');
          assert.equal(embedded.view.nativeShown, 0, 'native notes hidden');
          assert.deepEqual(embedded.popover, plain.popover, 'popover');

          // A tap on the image makes a blank text box, not a cover.
          await page.touchscreen.tap(200, 560);
          await page.waitForSelector('#dmna-popover.show');
          assert.equal(
            await page.locator('#dmna-popover-input').inputValue(),
            '',
          );
          await closePopover(page);
          await page.waitForTimeout(200);

          // After a visit to Embed.
          await tapArcItem(page, 'embed');
          await page.waitForSelector('#dmna-embed-layer');
          const back = await lookAt(page, viaArc);
          assert.deepEqual(back.view, embedded.view, 'after Embed');
          assert.deepEqual(back.popover, embedded.popover, 'popover after');
          assert.deepEqual(errors, []);
        },
      );

      if (process.env.DMNA_BASELINE) {
        const base = await withPage(
          {
            serverNotes: notes,
            page: {userscript: process.env.DMNA_BASELINE},
          },
          async ({page}) => {
            await gotoPost(page);
            return lookAt(page, enterActive);
          },
        );
        assert.deepEqual(plain.view.boxes, base.view.boxes, 'boxes vs base');
        // v6.1 (Task 7.8): the Edit textarea dims its tags as the Embed
        // text row does; that mirror is the one part v5.3.2 didn't have.
        const tagDim = new Set(['dmna-popover-tagdim', 'dmna-tag-dim']);
        assert.ok(
          plain.popover.some(part => part[0] === 'dmna-popover-tagdim'),
          'the tag dim is shown',
        );
        // v6.3: in the color and stroke pickers the "no color" swatch
        // moved from the grid to the HEX row, so the grid is two full
        // lines. What is inside those two modals is compared by the
        // picker tests, not with v5.3.2.
        const picker =
          /^dmna-(color|stroke)-(modal|swatch|input-row|hex|apply|advanced)/;
        const kept = part => !tagDim.has(part[0]) && !picker.test(part[0]);
        assert.ok(
          plain.popover.some(part => picker.test(part[0])),
          'the pickers are in the popover',
        );
        assert.deepEqual(
          plain.popover.filter(kept),
          base.popover.filter(kept),
          'popover vs base',
        );
      }
    },
  },
  {
    name: 'embed-cover-drag-follows',
    task: '6.27',
    title:
      'A new cover’s preview follows its box during and after a move and a resize, also pinch-zoomed',
    run: () =>
      withPage({}, async ({page, errors}) => {
        await gotoPost(page);
        await tapArcItem(page, 'embed');
        await page.touchscreen.tap(200, 300);
        await page.waitForSelector('#dmna-popover.show');
        await page.waitForSelector('#dmna-embed-layer > .note-box');

        const follows = async what => {
          const p = await coverPair(page);
          near(p.preview, p.box, what);
        };
        await follows('made');
        let mid = null;
        await dragWithStop(
          page,
          await center(page, '.dmna-note-box.is-active'),
          {x: 60, y: 40},
          async () => {
            mid = await coverPair(page);
          },
        );
        near(mid.preview, mid.box, 'halfway through the move');
        await page.waitForTimeout(150);
        await follows('after the move');

        const se = await center(
          page,
          '.dmna-note-box.is-active .dmna-handle-se',
        );
        const before = await coverPair(page);
        await dragWithStop(page, se, {x: 50, y: 30}, async () => {
          mid = await coverPair(page);
        });
        near(mid.preview, mid.box, 'halfway through the resize');
        await page.waitForTimeout(150);
        await follows('after the resize');
        const after = await coverPair(page);
        assert.ok(after.box[2] > before.box[2] + 30, 'it grew');

        // Pinch-zoomed in: the same, in smaller steps.
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setPageScaleFactor', {pageScaleFactor: 2.5});
        await page.waitForTimeout(400);
        await follows('zoomed');
        const box = await page
          .locator('.dmna-note-box.is-active')
          .boundingBox();
        const vv = await page.evaluate(() => ({
          x: visualViewport.offsetLeft,
          y: visualViewport.offsetTop,
          s: visualViewport.scale,
        }));
        const onScreen = {
          x: (box.x + box.width / 2 - vv.x) * vv.s,
          y: (box.y + box.height / 2 - vv.y) * vv.s,
        };
        await dragWithStop(page, onScreen, {x: 40, y: 30}, async () => {
          mid = await coverPair(page);
        });
        near(mid.preview, mid.box, 'halfway through a zoomed move');
        await page.waitForTimeout(150);
        await follows('after the zoomed move');
        await cdp.detach();
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'embed-box-visible-while-editing',
    task: '6.27',
    title:
      'With the Embed popover open on any row, it covers neither the selected note nor its preview, and both fit one screen, on a 412 and a 320 px phone',
    run: async () => {
      const notes = [
        {id: 1, x: 300, y: 100, width: 600, height: 300, body: 'top'},
        {id: 2, x: 1100, y: 1300, width: 600, height: 300, body: 'middle'},
        {id: 3, x: 300, y: 2400, width: 600, height: 300, body: 'bottom'},
      ];
      const rows = [
        ['box', 'color'],
        ['box', 'corners'],
        ['box', 'rotate'],
        ['box', 'presets'],
        ['text', 'text'],
        ['text', 'size'],
        ['text', 'shape'],
        ['text', 'align'],
      ];
      const bad = [];
      for (const width of [412, 320]) {
        await withPage(
          {
            serverNotes: notes,
            contextOptions: {viewport: {width, height: 780}},
          },
          async ({page, errors}) => {
            await gotoPost(page);
            await tapArcItem(page, 'embed');
            await page.waitForSelector('#dmna-embed-layer > .note-box');
            for (const n of notes) {
              await selectNote(page, n.id);
              for (const row of rows) {
                await openRow(page, row);
                await page.waitForTimeout(60);
                const r = await editingRects(page);
                const at = `${width}px, note ${n.body}, ${row.join(' › ')}`;
                for (const k of ['box', 'preview', 'popover']) {
                  const e = r[k];
                  if (e.left < 0 || e.right > r.vw + 0.5) {
                    bad.push(`${at}: ${k} off screen ${JSON.stringify(e)}`);
                  }
                }
                if (
                  overlaps(r.box, r.popover) ||
                  overlaps(r.preview, r.popover)
                ) {
                  bad.push(`${at}: the popover covers the note`);
                }
                // The popover hangs under the note in the page: scrolled
                // to its bottom, the note is still on the same screen.
                if (
                  r.popover.bottom - Math.min(r.box.top, r.preview.top) >
                  r.vh
                ) {
                  bad.push(`${at}: note and popover don't fit one screen`);
                }
              }
              await closePopover(page);
            }
            assert.deepEqual(errors, []);
          },
        );
      }
      assert.deepEqual(bad, []);
    },
  },
  {
    name: 'embed-live-text-preview',
    task: '6.27',
    title:
      'Typed text shows on the image within a second of the pause; an answer for older text that arrives late never shows',
    run: async () => {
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
              return route.fulfill({
                json: {sanitized_body: `<i>${body}</i>`},
              });
            },
          },
          hold: ['POST /notes/preview.json'],
        },
        async ({page, errors, log, release, waitHeld}) => {
          const asked = () =>
            log
              .filter(l => l.path === '/notes/preview.json')
              .map(l => JSON.parse(l.body).note.body);
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForSelector('#dmna-embed-layer b');
          await page.evaluate(() => {
            window.__shown = [];
            const box = document.querySelector(
              '#dmna-embed-layer > [data-note-id="7"]',
            );
            new MutationObserver(() =>
              window.__shown.push(box.textContent),
            ).observe(box, {subtree: true, childList: true});
          });
          await selectNote(page, 7);
          await openRow(page, ['text', 'text']);
          const input = page.locator('#dmna-popover-input');
          await input.focus();
          await page.keyboard.press('End');

          // The first pause asks; its answer is held back.
          await page.keyboard.type(' one');
          await waitHeld('POST /notes/preview.json');
          assert.deepEqual(asked(), ['on page one']);
          // More text while it is out; then the old answer arrives.
          await page.keyboard.type(' two');
          await page.waitForTimeout(900);
          assert.deepEqual(asked(), ['on page one'], 'one at a time');
          release('POST /notes/preview.json');
          await page.waitForFunction(
            () =>
              document.querySelector('#dmna-embed-layer > [data-note-id="7"] i')
                ?.textContent === 'on page one two',
          );
          const shown = await page.evaluate(() => window.__shown);
          assert.ok(
            !shown.includes('on page one'),
            `the late answer never showed: ${JSON.stringify(shown)}`,
          );

          // Answered at once: on the image within a second of the pause.
          await page.keyboard.type(' three');
          const typed = Date.now();
          await page.waitForFunction(
            () =>
              document.querySelector('#dmna-embed-layer > [data-note-id="7"] i')
                ?.textContent === 'on page one two three',
            null,
            {timeout: 3000},
          );
          const took = Date.now() - typed;
          assert.ok(took < 1000, `shown ${took} ms after the last key`);
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-state-outlines',
    task: '6.27',
    title:
      'Embed marks each note’s state on its preview: clean, changed, new, deleted, selected, original view; Cancel puts it back',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 100, y: 300, width: 500, height: 300, body: 'clean'},
            {id: 8, x: 800, y: 300, width: 500, height: 300, body: 'moved'},
            {id: 9, x: 1400, y: 300, width: 500, height: 300, body: 'typed'},
            {id: 10, x: 100, y: 1000, width: 500, height: 300, body: 'gone'},
          ],
          api: ITALIC_PREVIEW,
        },
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForSelector('#dmna-embed-layer > .note-box');
          let pv = await previews(page);
          for (const id of ['7', '8', '9', '10']) {
            assert.equal(pv[id].outline, OUTLINE.clean, `${id} at first`);
          }

          // Changed by a move and by committed text.
          await selectNote(page, 8);
          assert.equal((await previews(page))['8'].outline, OUTLINE.selected);
          await touchDrag(
            page,
            await center(page, '.dmna-note-box.is-active'),
            {x: 20, y: 20},
          );
          await page.waitForTimeout(150);
          await commit(page);
          await selectNote(page, 9);
          await openRow(page, ['text', 'text']);
          await page.locator('#dmna-popover-input').fill('typed more');
          await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
          await page.waitForTimeout(200);

          // Deleted: red, no cover, faded text; selected it stays dashed.
          await selectNote(page, 10);
          await tapOn(page, '.dmna-popover-btn[data-action="delete"]');
          await page.waitForTimeout(200);
          if (await page.locator('#dmna-popover.show').count()) {
            await closePopover(page);
          }

          // A new cover, committed.
          await page.touchscreen.tap(330, 420);
          await page.waitForSelector('#dmna-popover.show');
          await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
          await page.waitForTimeout(200);

          pv = await previews(page);
          const cover = Object.keys(pv).find(
            id => !['7', '8', '9', '10'].includes(id),
          );
          assert.equal(pv['7'].outline, OUTLINE.clean, 'untouched');
          assert.equal(pv['8'].outline, OUTLINE.dirty, 'moved');
          assert.equal(pv['9'].outline, OUTLINE.dirty, 'text');
          assert.equal(pv[cover].outline, OUTLINE.dirty, 'new cover');
          assert.equal(pv['10'].outline, OUTLINE.deleted, 'deleted');
          assert.equal(pv['10'].background, 'rgba(0, 0, 0, 0)');
          assert.equal(pv['10'].textOpacity, '0.35');
          await selectNote(page, 10);
          assert.equal(
            (await previews(page))['10'].outline,
            OUTLINE.deleted,
            'a selected deleted note stays dashed red',
          );
          await closePopover(page);

          // Original view: the selected cover lets the image through.
          await selectNote(page, cover);
          await page.locator('#dmna-popover-orig').tap();
          await page.waitForTimeout(150);
          pv = await previews(page);
          assert.equal(pv[cover].background, 'rgba(0, 0, 0, 0)');
          assert.equal(pv[cover].textVisibility, 'hidden');
          assert.equal(pv[cover].outline, OUTLINE.selected);
          await closePopover(page);
          assert.notEqual(
            (await previews(page))[cover].background,
            'rgba(0, 0, 0, 0)',
            'off again on close',
          );

          // Cancel on a typed, uncommitted change: back to clean.
          await selectNote(page, 7);
          await openRow(page, ['text', 'text']);
          await page.locator('#dmna-popover-input').fill('clean edit');
          await page.waitForTimeout(100);
          assert.equal((await previews(page))['7'].outline, OUTLINE.selected);
          await tapOn(page, '.dmna-popover-btn[data-action="cancel"]');
          await page.waitForTimeout(200);
          assert.equal((await previews(page))['7'].outline, OUTLINE.clean);
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'side-panel-stays-on-screen',
    task: '6.27',
    title:
      'In the Embed view the style panel stays on screen beside or under the note popover at every width',
    run: async () => {
      const bad = [];
      for (const width of [390, 600, 768, 820, 900, 1280]) {
        for (const x of [8, width / 2, width - 8]) {
          const r = await withPage(
            {contextOptions: {viewport: {width, height: 800}}},
            async ({page}) => {
              await gotoPost(page);
              await page.addStyleTag({
                content: '.note-container{display:block} #image{width:100%}',
              });
              await tapArcItem(page, 'embed');
              await page.touchscreen.tap(x, 300);
              await page.waitForSelector('#dmna-popover.show.is-embed');
              await openRow(page, ['text', 'text']);
              await page.locator('#dmna-popover-input').focus();
              await page.keyboard.type('abc');
              await page.evaluate(() => {
                const t = document.getElementById('dmna-popover-input');
                t.setSelectionRange(0, 3);
                document.dispatchEvent(new Event('selectionchange'));
              });
              await page.waitForTimeout(100);
              await tapOn(page, '#dmna-popover-style-toggle');
              await page.waitForSelector('#dmna-style-popover.show');
              await page.waitForTimeout(300);
              return page.evaluate(() => {
                const vv = window.visualViewport;
                const rect = id => {
                  const b = document.getElementById(id).getBoundingClientRect();
                  return {
                    left: Math.round((b.left - vv.offsetLeft) * vv.scale),
                    right: Math.round((b.right - vv.offsetLeft) * vv.scale),
                    top: Math.round((b.top - vv.offsetTop) * vv.scale),
                    bottom: Math.round((b.bottom - vv.offsetTop) * vv.scale),
                  };
                };
                return {
                  vw: Math.round(vv.width * vv.scale),
                  note: rect('dmna-popover'),
                  style: rect('dmna-style-popover-inner'),
                };
              });
            },
          );
          const at = `${width}px, box at ${x}: ${r.style.left}–${r.style.right}`;
          if (r.style.left < 0 || r.style.right > r.vw) {
            bad.push(`${at} off screen`);
          }
          if (overlaps(r.style, r.note)) {
            bad.push(`${at} covers the note popover`);
          }
        }
      }
      assert.deepEqual(bad, []);
    },
  },
];
