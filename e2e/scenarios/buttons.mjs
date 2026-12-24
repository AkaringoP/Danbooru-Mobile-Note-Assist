// Button look on a page that carries Danbooru's own button rules.
import assert from 'node:assert/strict';
import {
  center,
  createConfirmedNote,
  enterActive,
  goHidden,
  gotoPost,
  submitConfirmPopover,
  tapArcConfirm,
  tapArcItem,
  withPage,
} from '../lib.mjs';

const PROPS = ['backgroundColor', 'boxShadow', 'color', 'cursor'];

/**
 * Every visible script button, in each state, with Danbooru's state rules
 * on and off. Returns the differences; the Commit / Cancel / Delete /
 * History row is left out, it follows Danbooru's look on purpose.
 */
async function repaintedButtons(context, page, surface) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  await page.addStyleTag({content: '*{transition:none !important}'});
  const count = await page.evaluate(() => {
    let i = 0;
    for (const el of document.querySelectorAll('button')) {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2,
      );
      const ours = el.closest('[id^="dmna-"]');
      const native = el.classList.contains('dmna-popover-btn');
      if (ours && !native && r.width > 0 && top && el.contains(top)) {
        el.setAttribute('data-probe', String(i++));
      }
    }
    return i;
  });
  const {root} = await cdp.send('DOM.getDocument');
  const found = [];
  for (let i = 0; i < count; i++) {
    const selector = `[data-probe="${i}"]`;
    const {nodeId} = await cdp.send('DOM.querySelector', {
      nodeId: root.nodeId,
      selector,
    });
    for (const state of ['rest', 'hover', 'active', 'disabled']) {
      await cdp.send('CSS.forcePseudoState', {
        nodeId,
        forcedPseudoClasses:
          state === 'hover'
            ? ['hover']
            : state === 'active'
              ? ['hover', 'active']
              : [],
      });
      const diff = await page.locator(selector).evaluate(
        (el, {props, disable}) => {
          const was = el.disabled;
          if (disable) el.disabled = true;
          const sheet = document.getElementById('danbooru-button-states').sheet;
          const read = () => {
            const cs = getComputedStyle(el);
            return props.map(p => cs[p]);
          };
          const withRules = read();
          sheet.disabled = true;
          const without = read();
          sheet.disabled = false;
          el.disabled = was;
          const name = el.id || el.className;
          return props
            .map((p, k) =>
              withRules[k] === without[k]
                ? null
                : `${name}: ${p} ${without[k]} -> ${withRules[k]}`,
            )
            .filter(Boolean);
        },
        {props: PROPS, disable: state === 'disabled'},
      );
      found.push(...diff.map(d => `${surface} / ${state} / ${d}`));
    }
    await cdp.send('CSS.forcePseudoState', {nodeId, forcedPseudoClasses: []});
  }
  assert.ok(count > 0, `${surface}: no button found`);
  return found;
}

/** A new box with "hello world" typed and "hello" selected. */
async function openNoteWithSelection(page) {
  await gotoPost(page);
  await enterActive(page);
  const c = await center(page, '#image');
  await page.touchscreen.tap(c.x, 300);
  await page.waitForSelector('#dmna-popover.show');
  await page.fill('#dmna-popover-input', 'hello world');
  await page.evaluate(() => {
    const t = document.getElementById('dmna-popover-input');
    t.focus();
    t.setSelectionRange(0, 5);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.waitForTimeout(200);
}

async function openStylePanel(page) {
  await openNoteWithSelection(page);
  await page.locator('#dmna-popover-style-toggle').tap();
  await page.waitForSelector('#dmna-style-popover.show');
  await page.waitForTimeout(300);
}

const SURFACES = [
  ['note popover', openNoteWithSelection],
  ['style panel', openStylePanel],
  [
    'color picker',
    async page => {
      await openStylePanel(page);
      await page.locator('.dmna-style-color-text').tap();
      await page.waitForSelector('#dmna-color-apply');
      await page.waitForTimeout(300);
    },
  ],
  [
    'stroke picker',
    async page => {
      await openStylePanel(page);
      await page.locator('.dmna-style-color-stroke').tap();
      await page.waitForSelector('#dmna-stroke-advanced-toggle');
      await page.waitForTimeout(300);
      await page.locator('#dmna-stroke-advanced-toggle').tap();
      await page.waitForTimeout(300);
    },
  ],
  [
    'link box',
    async page => {
      await openStylePanel(page);
      await page.locator('.dmna-style-btn-link').tap();
      await page.waitForSelector('#dmna-link-modal-confirm');
      await page.waitForTimeout(300);
    },
  ],
  [
    'ruby box',
    async page => {
      await openStylePanel(page);
      await page.locator('.dmna-style-btn-ruby').tap();
      await page.waitForSelector('#dmna-ruby-modal-confirm');
      await page.waitForTimeout(300);
    },
  ],
  [
    'Confirm popover',
    async page => {
      await gotoPost(page);
      await enterActive(page);
      await createConfirmedNote(page, 'hello');
      await tapArcConfirm(page);
      await page.waitForSelector('#dmna-tag-popover.show');
      await page
        .locator('.dmna-tag-row[data-tag="partially_translated"] button')
        .tap();
    },
  ],
  [
    // A cover: the Embed notes switch shows, already on (v6.0).
    'Confirm popover, Embed view',
    async page => {
      await gotoPost(page);
      await tapArcItem(page, 'embed');
      await page.touchscreen.tap(200, 300);
      await page.waitForSelector('#dmna-popover.show');
      await page.locator('.dmna-popover-btn[data-action="confirm"]').tap();
      await page.waitForTimeout(200);
      await tapArcConfirm(page);
      await page.waitForSelector('#dmna-tag-popover.show');
      await page.waitForSelector('.dmna-embed-switch-row', {state: 'visible'});
    },
  ],
];

export default [
  {
    name: 'buttons-keep-their-look',
    task: '5.3.2',
    title: "Danbooru's button rules repaint no button of the script",
    run: async () => {
      const found = [];
      for (const [surface, open] of SURFACES) {
        await withPage({}, async ({context, page}) => {
          await open(page);
          found.push(...(await repaintedButtons(context, page, surface)));
        });
      }
      // The Embed popover's tabs and side buttons (v6.0), on both tabs.
      for (const tab of ['box', 'text']) {
        await withPage(
          {
            serverNotes: [
              {id: 7, x: 200, y: 400, width: 700, height: 400, body: 'note'},
              // On 7's corner, so the Order row has a list.
              {id: 8, x: 800, y: 700, width: 300, height: 200, body: 'over'},
            ],
          },
          async ({context, page}) => {
            await gotoPost(page);
            await tapArcItem(page, 'embed');
            await page.locator('.dmna-note-box[data-note-id="7"]').tap();
            await page.waitForSelector('#dmna-popover.show.is-embed');
            await page.locator(`.dmna-tab-btn[data-tab="${tab}"]`).tap();
            await page.waitForTimeout(300);
            const repainted = await repaintedButtons(
              context,
              page,
              `Embed popover, ${tab} tab`,
            );
            found.push(...repainted);
            const probed = await page.evaluate(
              () =>
                document.querySelectorAll(
                  '.dmna-tab-btn[data-probe], .dmna-row-tab[data-probe], #dmna-popover-orig[data-probe]',
                ).length,
            );
            assert.equal(probed, tab === 'box' ? 8 : 7, `${tab}: tabs probed`);
            // Box opens on Color: white, black and the default swatch.
            const swatches = await page.evaluate(
              () =>
                document.querySelectorAll('.dmna-box-swatch[data-probe]')
                  .length,
            );
            assert.equal(swatches, tab === 'box' ? 3 : 0, `${tab}: swatches`);
            const eyedrop = await page.evaluate(
              () =>
                document.querySelectorAll('.dmna-box-eyedrop[data-probe]')
                  .length,
            );
            assert.equal(eyedrop, tab === 'box' ? 1 : 0, `${tab}: eyedropper`);
            // Every other row: its own buttons, counted.
            const rows = [
              ['corners', {'.dmna-corner-pick': 9, '.dmna-corner-link': 1}],
              ['rotate', {'.dmna-rotate-step': 2}],
              ['order', {'.dmna-order-move': 4}],
              ['presets', {'.dmna-preset-slot': 4, '.dmna-preset-btn': 4}],
            ];
            const textRows = [
              [
                'size',
                {
                  '.dmna-size-step': 2,
                  '.dmna-measure-btn': 5,
                  '.dmna-align-btn': 3,
                  '.dmna-nowrap-btn': 1,
                  '.dmna-pos-cell': 9,
                },
              ],
              // The font strip scrolls: only the picks on screen count.
              ['font', {'.dmna-mirror-btn': 3, '.dmna-font-pick': 3}],
              ['shadow', {'.dmna-shadow-cell': 9, '.dmna-shadow-swatch': 2}],
            ];
            for (const [row, expected] of tab === 'box' ? rows : textRows) {
              await page.locator(`.dmna-row-tab[data-row="${row}"]`).tap();
              await page.waitForTimeout(300);
              await page.evaluate(() =>
                document
                  .querySelectorAll('[data-probe]')
                  .forEach(el => el.removeAttribute('data-probe')),
              );
              found.push(
                ...(await repaintedButtons(
                  context,
                  page,
                  `Embed popover, ${tab} › ${row}`,
                )),
              );
              const counted = await page.evaluate(
                sels =>
                  Object.fromEntries(
                    sels.map(s => [
                      s,
                      document.querySelectorAll(`${s}[data-probe]`).length,
                    ]),
                  ),
                Object.keys(expected),
              );
              assert.deepEqual(counted, expected, `${row}: buttons probed`);
            }
          },
        );
      }
      await withPage(
        {
          api: {
            'POST /notes.json': route =>
              route.fulfill({status: 422, json: {errors: {body: ['no']}}}),
          },
        },
        async ({context, page}) => {
          await gotoPost(page);
          await enterActive(page);
          await createConfirmedNote(page, 'hello');
          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          await page.waitForSelector('#dmna-error-modal.show');
          found.push(...(await repaintedButtons(context, page, 'error box')));
        },
      );
      await withPage({}, async ({context, page}) => {
        await gotoPost(page);
        await enterActive(page);
        await createConfirmedNote(page, 'hello');
        await goHidden(page);
        const next = await context.newPage();
        await gotoPost(next);
        await next.waitForSelector('#dmna-toast.show.has-actions');
        found.push(
          ...(await repaintedButtons(context, next, 'restore prompt')),
        );
      });
      assert.deepEqual(found, []);
    },
  },
];
