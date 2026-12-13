// Embed view scenarios (v6.0).
import assert from 'node:assert/strict';
import {
  DRAFT_KEY,
  center,
  createConfirmedNote,
  goHidden,
  gotoPost,
  withPage,
} from '../lib.mjs';

/** Opens the arc menu and waits for its items to settle. */
async function openArcMenu(page) {
  await page.waitForSelector('#dmna-float-btn:not(.dmna-hidden)');
  const c = await center(page, '#dmna-float-btn');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForSelector('#dmna-menu.open');
  await page.waitForTimeout(350);
}

async function tapArcItem(page, action) {
  await openArcMenu(page);
  const m = await center(page, `.dmna-menu-item[data-action="${action}"]`);
  await page.touchscreen.tap(m.x, m.y);
  await page.waitForTimeout(150);
}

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

        // An empty tap makes nothing in Embed yet (covers: Task 6.31).
        await page.touchscreen.tap(200, 300);
        await page.waitForTimeout(200);
        assert.equal((await state(page)).boxes, 0, 'boxes after Embed tap');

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
];
