// Embed popover scenarios (v6.0, Tasks 6.15–): tabs, size, the Edit look,
// the Box tab's rows.
import assert from 'node:assert/strict';
import {
  center,
  gotoPost,
  submitConfirmPopover,
  tapArcConfirm,
  tapArcItem,
  withPage,
} from '../lib.mjs';
import {nativeStructure} from './embed.mjs';

const COVER =
  'What is this!?<div class="note-box-attributes" style="background-color: #fabdfe;"></div>';
const NOTES = [
  {id: 7, x: 200, y: 400, width: 700, height: 400, body: COVER},
  // Beside note 7, clear of the popover that opens under it.
  {id: 8, x: 1100, y: 300, width: 500, height: 300, body: 'second'},
];
const ARTICLES = [
  {id: 7, body: COVER, html: COVER},
  {id: 8, body: 'second', html: 'second'},
];
const BOX = color =>
  `<div class="note-box-attributes" style="background-color: ${color}; border-radius: 1em;"></div>`;
/** A pink cover (7) with a white bubble on it (9), and two other notes. */
const COLOR_NOTES = [
  {id: 7, x: 200, y: 200, width: 900, height: 700, body: BOX('#fabdfe')},
  {
    id: 9,
    x: 400,
    y: 400,
    width: 300,
    height: 200,
    body: `Hello${BOX('white')}`,
  },
  {
    id: 10,
    x: 1300,
    y: 300,
    width: 300,
    height: 200,
    body: `Two${BOX('#fcf0d6')}`,
  },
  {id: 11, x: 1300, y: 1500, width: 300, height: 200, body: 'Plain'},
];

/** The Color row and note `id`'s preview box, as shown now. */
const colorState = (page, id) =>
  page.evaluate(id => {
    const pane = document.querySelector('.dmna-embed-pane[data-row="color"]');
    const preview = document.querySelector(
      `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
    );
    return {
      hex: pane.querySelector('.dmna-box-color-hex').value,
      swatches: [...pane.querySelectorAll('.dmna-box-swatch')].map(
        b =>
          (b.dataset.color ?? 'default') +
          (b.classList.contains('is-current') ? '*' : ''),
      ),
      preview: getComputedStyle(preview).backgroundColor,
      inline: preview.style.backgroundColor,
      unconfirmed: preview.classList.contains('dmna-embed-unconfirmed'),
      text: document.getElementById('dmna-popover-input').value,
    };
  }, id);

/** Every row of both tabs, in header order. */
const ROWS = [
  ['box', 'color'],
  ['box', 'corners'],
  ['box', 'rotate'],
  ['box', 'order'],
  ['box', 'presets'],
  ['text', 'text'],
  ['text', 'size'],
];

async function tapOn(page, selector) {
  const c = await center(page, selector);
  await page.touchscreen.tap(c.x, c.y);
}

async function selectNote(page, id) {
  await tapOn(page, `.dmna-note-box[data-note-id="${id}"]`);
  await page.waitForSelector('#dmna-popover.show');
  await page.waitForTimeout(150);
}

async function closePopover(page) {
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dmna-popover:not(.show)', {state: 'attached'});
}

async function openRow(page, [tab, row]) {
  const open = await page.evaluate(() => {
    const p = document.getElementById('dmna-popover');
    return [p.dataset.embedTab, p.dataset.embedRow];
  });
  if (open[0] !== tab) {
    await tapOn(page, `.dmna-tab-btn[data-tab="${tab}"]`);
  }
  if (open[0] !== tab || open[1] !== row) {
    const now = await page.evaluate(
      () => document.getElementById('dmna-popover').dataset.embedRow,
    );
    if (now !== row) {
      await tapOn(page, `.dmna-row-tab[data-row="${row}"]`);
    }
  }
  await page.waitForFunction(
    ([t, r]) => {
      const p = document.getElementById('dmna-popover');
      return p.dataset.embedTab === t && p.dataset.embedRow === r;
    },
    [tab, row],
  );
}

/** What of the popover is on screen: the visible parts, top to bottom. */
const look = page =>
  page.evaluate(() => {
    const pop = document.getElementById('dmna-popover');
    const shown = el => {
      const r = el.getBoundingClientRect();
      return getComputedStyle(el).display !== 'none' && r.width > 0;
    };
    const names = sel =>
      [...pop.querySelectorAll(sel)]
        .filter(shown)
        .sort(
          (a, b) =>
            a.getBoundingClientRect().top - b.getBoundingClientRect().top ||
            a.getBoundingClientRect().left - b.getBoundingClientRect().left,
        )
        .map(el => el.id.replace('dmna-popover-', '') || el.textContent);
    const credit = pop.querySelector('.dmna-popover-credit');
    const help = document.getElementById('dmna-popover-help-link');
    return {
      embed: pop.classList.contains('is-embed'),
      headers: names('#dmna-popover-header, #dmna-popover-embed-header'),
      tabs: names('.dmna-tab-btn'),
      rows: names('.dmna-row-tab'),
      count: shown(pop.querySelector('.dmna-popover-count')),
      side: names('#dmna-popover-side-stack > button'),
      textarea: shown(document.getElementById('dmna-popover-input')),
      panes: [...pop.querySelectorAll('.dmna-embed-pane')]
        .filter(shown)
        .map(p => p.dataset.row),
      helpAt: help.parentElement === credit ? 'credit' : help.parentElement.id,
      helpLeft:
        Math.round(
          help.getBoundingClientRect().left -
            credit.getBoundingClientRect().left,
        ) === 0,
      focused: document.activeElement?.id ?? null,
    };
  });

/** Rects of every visible part of the popover, relative to it. */
const signature = page =>
  page.evaluate(() => {
    const pop = document.getElementById('dmna-popover');
    const p = pop.getBoundingClientRect();
    const r = v => Math.round(v * 100) / 100;
    const out = [[pop.offsetWidth, pop.offsetHeight]];
    for (const el of pop.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      const b = el.getBoundingClientRect();
      if (cs.display === 'none' || (b.width === 0 && b.height === 0)) {
        continue;
      }
      out.push([
        el.id || el.className?.baseVal || el.className || el.tagName,
        r(b.left - p.left),
        r(b.top - p.top),
        r(b.width),
        r(b.height),
        cs.color,
        cs.backgroundColor,
        cs.fontSize,
      ]);
    }
    return out;
  });

/**
 * Sizes of the popover and what leaves its parts. `overflow` lists
 * every visible element that reaches outside the header or the input
 * row it is in.
 */
const measure = page =>
  page.evaluate(() => {
    const pop = document.getElementById('dmna-popover');
    const rect = pop.getBoundingClientRect();
    const overflow = [];
    for (const id of ['dmna-popover-embed-header', 'dmna-popover-input-row']) {
      const part = document.getElementById(id);
      const pr = part.getBoundingClientRect();
      if (part.scrollWidth > part.clientWidth + 1) {
        overflow.push(
          `${id} is ${part.scrollWidth - part.clientWidth}px too wide`,
        );
      }
      for (const el of part.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (cs.display === 'none' || r.width === 0 || el.closest('svg')) {
          continue;
        }
        if (
          r.left < pr.left - 0.5 ||
          r.right > pr.right + 0.5 ||
          r.top < pr.top - 0.5 ||
          r.bottom > pr.bottom + 0.5
        ) {
          overflow.push(`${el.id || el.className} leaves ${id}`);
        }
      }
    }
    for (const pane of pop.querySelectorAll('.dmna-embed-pane')) {
      if (
        getComputedStyle(pane).display !== 'none' &&
        (pane.scrollHeight > pane.clientHeight ||
          pane.scrollWidth > pane.clientWidth)
      ) {
        overflow.push(`${pane.dataset.row} pane is cut off`);
      }
    }
    const strip = pop.querySelector('.dmna-row-strip');
    const row = document.getElementById('dmna-popover-input-row');
    return {
      width: pop.offsetWidth,
      height: pop.offsetHeight,
      onScreen: [rect.width, rect.height].map(v => Math.round(v * 10) / 10),
      at: [rect.left, rect.top].map(v => Math.round(v * 10) / 10),
      header: document.getElementById('dmna-popover-embed-header').offsetHeight,
      inputRow: [row.offsetWidth, row.offsetHeight],
      rowFont: parseFloat(
        getComputedStyle(
          [...strip.children].find(b => getComputedStyle(b).display !== 'none'),
        ).fontSize,
      ),
      overflow,
    };
  });

async function sameSizeCase(width, extraCss = '') {
  return withPage(
    {
      contextOptions: {viewport: {width, height: 800}},
      serverNotes: NOTES,
    },
    async ({page, errors}) => {
      await gotoPost(page);
      await nativeStructure(page, ARTICLES);
      if (extraCss) {
        await page.addStyleTag({content: extraCss});
      }
      await tapArcItem(page, 'edit');
      await selectNote(page, 7);
      const edit = await page.evaluate(() => {
        const pop = document.getElementById('dmna-popover');
        const r = pop.getBoundingClientRect();
        return {
          width: pop.offsetWidth,
          height: pop.offsetHeight,
          onScreen: [r.width, r.height].map(v => Math.round(v * 10) / 10),
          at: [r.left, r.top].map(v => Math.round(v * 10) / 10),
          header: document.getElementById('dmna-popover-header').offsetHeight,
        };
      });
      await closePopover(page);
      await tapArcItem(page, 'embed');
      await selectNote(page, 7);
      const rows = [];
      for (const row of ROWS) {
        await openRow(page, row);
        await page.waitForTimeout(60);
        rows.push({row: row.join(' › '), ...(await measure(page))});
      }
      assert.deepEqual(errors, []);
      return {edit, rows};
    },
  );
}

export default [
  {
    name: 'embed-popover-tabs',
    task: '6.15',
    title:
      'The Embed popover opens on tabs, shows one row at a time and the image under a note on request',
    run: () =>
      withPage({serverNotes: NOTES}, async ({page, errors}) => {
        await gotoPost(page);
        await nativeStructure(page, ARTICLES);
        await tapArcItem(page, 'embed');
        await page.waitForFunction(
          () => document.querySelectorAll('.dmna-embed-box').length === 2,
        );
        await selectNote(page, 7);

        // Box › Color first; original view, undo, touch zones.
        let now = await look(page);
        assert.deepEqual(
          {...now, focused: undefined},
          {
            embed: true,
            headers: ['embed-header'],
            tabs: ['Box', 'Text'],
            rows: ['Color', 'Corners', 'Rotate', 'Order', 'Presets'],
            count: false,
            side: ['orig', 'undo', 'eye'],
            textarea: false,
            panes: ['color'],
            helpAt: 'credit',
            helpLeft: true,
            focused: undefined,
          },
        );
        // A tab takes taps from the popover's padding above it to the
        // gap below it: 27px to look at, about 43px to hit.
        const reach = await page.evaluate(() => {
          const hit = (x, y) =>
            document.elementFromPoint(x, y)?.closest('.dmna-row-tab')?.dataset
              .row ?? null;
          const r = document
            .querySelector('.dmna-row-tab[data-row="order"]')
            .getBoundingClientRect();
          const x = r.left + r.width / 2;
          return {
            height: Math.round(r.height),
            above: hit(x, r.top - 7),
            below: hit(x, r.bottom + 7),
            beyond: [hit(x, r.top - 10), hit(x, r.bottom + 10)],
          };
        });
        assert.deepEqual(reach, {
          height: 27,
          above: 'order',
          below: 'order',
          beyond: [null, null],
        });
        await openRow(page, ['box', 'rotate']);
        assert.deepEqual((await look(page)).panes, ['rotate']);

        // Text tab: the textarea with the note's text, the length, Aa.
        await openRow(page, ['text', 'text']);
        now = await look(page);
        assert.deepEqual(now.rows, ['Text', 'Size & align']);
        assert.deepEqual(now.side, ['orig', 'undo', 'style-toggle']);
        assert.equal(now.textarea, true);
        assert.equal(now.count, true);
        assert.deepEqual(now.panes, []);
        assert.equal(
          await page.inputValue('#dmna-popover-input'),
          COVER,
          'the note text',
        );
        assert.notEqual(now.focused, 'dmna-popover-input', 'no keyboard yet');

        // Typing, then a row without the textarea: the focus (keyboard)
        // goes, and comes back with the text row.
        await tapOn(page, '#dmna-popover-input');
        assert.equal((await look(page)).focused, 'dmna-popover-input');
        await openRow(page, ['text', 'size']);
        now = await look(page);
        assert.notEqual(now.focused, 'dmna-popover-input');
        assert.deepEqual(now.panes, ['size']);
        assert.equal(now.textarea, false);
        await openRow(page, ['text', 'text']);
        assert.equal((await look(page)).focused, 'dmna-popover-input');
        await openRow(page, ['box', 'rotate']);
        assert.notEqual((await look(page)).focused, 'dmna-popover-input');

        // Original view: cover and text go, the outline stays.
        const preview = id =>
          page.evaluate(id => {
            const box = document.querySelector(
              `.dmna-embed-box[data-note-id="${id}"]`,
            );
            const cs = getComputedStyle(box);
            return {
              cover: cs.backgroundColor,
              text: getComputedStyle(box.firstElementChild).visibility,
              outline: `${cs.outlineStyle} ${cs.outlineColor}`,
            };
          }, id);
        const pressed = () =>
          page.getAttribute('#dmna-popover-orig', 'aria-pressed');
        await page.waitForTimeout(250); // outline color transition
        assert.deepEqual(await preview(7), {
          cover: 'rgb(250, 189, 254)',
          text: 'visible',
          outline: 'solid rgb(255, 152, 0)',
        });
        await tapOn(page, '#dmna-popover-orig');
        assert.equal(await pressed(), 'true');
        assert.deepEqual(await preview(7), {
          cover: 'rgba(0, 0, 0, 0)',
          text: 'hidden',
          outline: 'solid rgb(255, 152, 0)',
        });
        await tapOn(page, '#dmna-popover-orig');
        assert.equal(await pressed(), 'false');
        assert.equal((await preview(7)).cover, 'rgb(250, 189, 254)');

        // It belongs to the note: another note, or closing, turns it off.
        await tapOn(page, '#dmna-popover-orig');
        await openRow(page, ['text', 'size']);
        await selectNote(page, 8);
        assert.equal(await pressed(), 'false');
        assert.equal((await preview(7)).cover, 'rgb(250, 189, 254)');
        assert.equal((await preview(7)).text, 'visible');
        // The next note opens where the last one was left.
        now = await look(page);
        assert.deepEqual(now.panes, ['size']);
        await tapOn(page, '#dmna-popover-orig');
        assert.equal((await preview(8)).text, 'hidden');
        await closePopover(page);
        assert.equal((await preview(8)).text, 'visible');
        assert.equal(await pressed(), 'false');

        // The Edit view has its own header and buttons back.
        await tapArcItem(page, 'edit');
        await selectNote(page, 7);
        now = await look(page);
        assert.deepEqual(
          {
            embed: now.embed,
            headers: now.headers,
            tabs: now.tabs,
            rows: now.rows,
            side: now.side,
            textarea: now.textarea,
            panes: now.panes,
            helpAt: now.helpAt,
          },
          {
            embed: false,
            headers: ['header'],
            tabs: [],
            rows: [],
            side: ['eye', 'undo', 'style-toggle'],
            textarea: true,
            panes: [],
            helpAt: 'dmna-popover-header',
          },
        );
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'embed-popover-same-size',
    task: '6.15',
    title:
      'The Embed popover is the Edit popover plus a taller header, the same for every tab and row',
    run: async () => {
      const bad = [];
      const cases = [
        [390, ''],
        [320, ''],
        // A wide page font (Danbooru's on desktop): the row names shrink.
        [390, '#dmna-popover button{letter-spacing:1.3px}'],
      ];
      for (const [width, css] of cases) {
        const {edit, rows} = await sameSizeCase(width, css);
        const at = `${width}px${css ? ' wide font' : ''}`;
        const extra = rows[0].height - edit.height;
        if (extra < 8 || extra > 12) {
          bad.push(`${at}: ${extra}px taller than Edit (${edit.height})`);
        }
        if (rows[0].header - edit.header !== extra) {
          bad.push(`${at}: the extra height is not the header's`);
        }
        for (const r of rows) {
          const where = `${at}, ${r.row}`;
          if (r.width !== edit.width) bad.push(`${where}: width ${r.width}`);
          if (r.height !== rows[0].height)
            bad.push(`${where}: height ${r.height}`);
          if (r.onScreen[0] !== edit.onScreen[0]) {
            bad.push(`${where}: on-screen width ${r.onScreen[0]}`);
          }
          if (r.at[0] !== edit.at[0] || r.at[1] !== edit.at[1]) {
            bad.push(`${where}: moved to ${r.at}`);
          }
          if (r.inputRow[1] !== 120)
            bad.push(`${where}: input row ${r.inputRow}`);
          for (const o of r.overflow) bad.push(`${where}: ${o}`);
        }
        const boxFont = rows[0].rowFont;
        if (css ? boxFont >= 12 : boxFont !== 12) {
          bad.push(`${at}: row names at ${boxFont}px`);
        }
      }
      assert.deepEqual(bad, []);
    },
  },
  {
    name: 'embed-box-color',
    task: '6.16',
    title:
      'Box › Color: swatches and HEX show on the image at once, ↶ takes them back, Confirm sends them',
    run: () => {
      const previews = [];
      return withPage(
        {
          serverNotes: COLOR_NOTES,
          api: {
            'POST /notes/preview.json': (route, req) => {
              const body = JSON.parse(req.postData()).note.body;
              previews.push({at: Date.now(), body});
              return route.fulfill({json: {sanitized_body: body}});
            },
          },
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await nativeStructure(
            page,
            COLOR_NOTES.map(n => ({id: n.id, body: n.body, html: n.body})),
          );
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 9);
          let s = await colorState(page, 9);
          assert.equal(s.hex, '#ffffff', 'white is shown as hex');
          assert.deepEqual(s.swatches, [
            '#fabdfe',
            '#ffffff*',
            '#000000',
            '#fcf0d6',
            'default',
          ]);

          // A swatch: on the box in the same task, before any request.
          const tapped = Date.now();
          const c = await center(
            page,
            '.dmna-box-swatch[data-color="#000000"]',
          );
          await page.touchscreen.tap(c.x, c.y);
          s = await colorState(page, 9);
          assert.equal(s.preview, 'rgb(0, 0, 0)', 'black at once');
          assert.equal(s.unconfirmed, false, 'the text keeps its HTML');
          assert.ok(s.text.includes('background-color: #000000'), s.text);
          assert.equal(previews.length, 0, 'nothing asked at once');
          await page.waitForTimeout(700);
          assert.equal(previews.length, 1, 'one request after the pause');
          assert.ok(previews[0].at - tapped >= 450, 'after the pause');
          assert.equal(previews[0].body, s.text);

          // HEX, typed: applied on Enter.
          await tapOn(page, '.dmna-box-color-hex');
          await page.keyboard.press('Control+A');
          await page.keyboard.type('12AB34');
          s = await colorState(page, 9);
          assert.equal(s.preview, 'rgb(0, 0, 0)', 'not before Enter');
          await page.keyboard.press('Enter');
          s = await colorState(page, 9);
          assert.equal(s.preview, 'rgb(18, 171, 52)');
          assert.equal(s.hex, '#12ab34');
          assert.notEqual(
            await page.evaluate(() => document.activeElement?.className),
            'dmna-box-color-hex',
            'Enter lets the field go',
          );

          // ↶ twice: black, then white again.
          await tapOn(page, '#dmna-popover-undo');
          assert.equal((await colorState(page, 9)).preview, 'rgb(0, 0, 0)');
          await tapOn(page, '#dmna-popover-undo');
          s = await colorState(page, 9);
          assert.equal(s.preview, 'rgb(255, 255, 255)');
          assert.deepEqual(
            s.swatches.filter(x => x.endsWith('*')),
            ['#ffffff*'],
          );

          // The default takes the declaration out; pink is sent.
          await tapOn(page, '.dmna-box-swatch-default');
          s = await colorState(page, 9);
          assert.equal(s.inline, '', 'no box color');
          assert.equal(s.hex, '');
          await tapOn(page, '.dmna-box-swatch[data-color="#fabdfe"]');
          await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
          await page.waitForSelector('#dmna-popover:not(.show)', {
            state: 'attached',
          });
          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-send-success'),
          );
          const put = log.find(
            r => r.method === 'PUT' && r.path.startsWith('/notes/9.json'),
          );
          assert.ok(put, 'note 9 sent');
          assert.equal(
            JSON.parse(put.body).note.body,
            // Taken out, then put back: the declaration goes last.
            'Hello<div class="note-box-attributes" style="border-radius: 1em; background-color: #fabdfe"></div>',
          );
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-box-color-fits',
    task: '6.16',
    title:
      'Box › Color: two full rows of swatches fit the pane at 390 and 320 px',
    run: async () => {
      const notes = [
        {id: 7, x: 200, y: 400, width: 700, height: 400, body: 'Hi'},
        ...Array.from({length: 16}, (_, i) => ({
          id: 20 + i,
          x: 1100,
          y: 100 + i * 150,
          width: 300,
          height: 100,
          body: `x${BOX(`#${(0x203040 + i * 0x0a0a0a).toString(16)}`)}`,
        })),
      ];
      for (const width of [390, 320]) {
        await withPage(
          {
            contextOptions: {viewport: {width, height: 800}},
            serverNotes: notes,
          },
          async ({page, errors}) => {
            await gotoPost(page);
            await nativeStructure(
              page,
              notes.map(n => ({id: n.id, body: n.body, html: n.body})),
            );
            await tapArcItem(page, 'embed');
            await selectNote(page, 7);
            await openRow(page, ['box', 'color']);
            const m = await measure(page);
            const grid = await page.evaluate(() => {
              const pane = document.querySelector(
                '.dmna-embed-pane[data-row="color"]',
              );
              const p = pane.getBoundingClientRect();
              const tops = new Set();
              let inside = true;
              for (const b of pane.querySelectorAll('.dmna-box-swatch')) {
                const r = b.getBoundingClientRect();
                tops.add(Math.round(r.top));
                inside &&=
                  r.left >= p.left &&
                  r.right <= p.right &&
                  r.bottom <= p.bottom;
              }
              return {
                count: pane.querySelectorAll('.dmna-box-swatch').length,
                rows: tops.size,
                inside,
                defaultLast: pane
                  .querySelector('.dmna-box-swatch-default')
                  .getBoundingClientRect().right,
                paneRight: p.right,
              };
            });
            assert.deepEqual(m.overflow, [], `${width}px`);
            assert.equal(m.height, 239, `${width}px: popover height`);
            assert.equal(grid.count, 14, `${width}px: swatches`);
            assert.equal(grid.rows, 2, `${width}px: rows`);
            assert.ok(grid.inside, `${width}px: swatches inside the pane`);
            assert.ok(
              grid.paneRight - grid.defaultLast < 8,
              `${width}px: the default ends the first row`,
            );
            assert.deepEqual(errors, []);
          },
        );
      }
    },
  },
  {
    name: 'edit-popover-unchanged',
    task: '6.15',
    title:
      'The Edit popover is laid out as in v5.3.2, also after a visit to Embed',
    run: () =>
      withPage({serverNotes: NOTES}, async ({page, errors}) => {
        await gotoPost(page);
        await nativeStructure(page, ARTICLES);
        await tapArcItem(page, 'edit');
        await selectNote(page, 7);
        const before = await signature(page);

        // v5.3.2, the numbers that don't depend on the font: 343 wide;
        // header, 8, input row 120, 10, buttons 36, 6, credit 10 inside
        // 10px padding and a 1px border.
        const part = id => before.find(e => e[0] === id);
        const header = part('dmna-popover-header');
        assert.equal(before[0][0], 343);
        assert.equal(before[0][1], header[4] + 212, 'total height');
        assert.deepEqual(header.slice(1, 4), [11, 11, 321]);
        assert.equal(
          header[4],
          part('dmna-popover-mode-toggle')[4],
          'header as tall as its text',
        );
        const top = header[2] + header[4] + 8;
        assert.deepEqual(part('dmna-popover-input-row').slice(1, 5), [
          11,
          top,
          321,
          120,
        ]);
        assert.deepEqual(part('dmna-popover-input').slice(1, 5), [
          11,
          top,
          273,
          120,
        ]);
        assert.deepEqual(part('dmna-popover-eye').slice(1, 5), [
          292,
          top,
          40,
          36,
        ]);
        assert.deepEqual(part('dmna-popover-undo').slice(1, 5), [
          292,
          top + 42,
          40,
          36,
        ]);
        assert.deepEqual(part('dmna-popover-style-toggle').slice(1, 5), [
          292,
          top + 84,
          40,
          36,
        ]);
        assert.deepEqual(part('dmna-popover-buttons').slice(1, 5), [
          11,
          top + 130,
          321,
          36,
        ]);
        assert.deepEqual(part('dmna-popover-credit').slice(1, 5), [
          11,
          top + 172,
          321,
          10,
        ]);
        const names = before.slice(1).map(e => e[0]);
        assert.deepEqual(
          names.slice(names.indexOf('dmna-popover-header'), 5),
          [
            'dmna-popover-header',
            'dmna-popover-mode-toggle dmna-popover-mode-toggle',
            'dmna-popover-count',
            'dmna-popover-help-link dmna-popover-help-link',
          ].map(n => n.split(' ')[0]),
        );
        for (const gone of [
          'dmna-popover-embed-header',
          'dmna-popover-orig',
          'dmna-embed-pane',
          'dmna-tab-btn',
          'dmna-row-tab',
        ]) {
          assert.ok(!names.includes(gone), `${gone} is not shown in Edit`);
        }

        await closePopover(page);
        await tapArcItem(page, 'embed');
        await selectNote(page, 7);
        await openRow(page, ['text', 'size']);
        await tapOn(page, '#dmna-popover-orig');
        await closePopover(page);
        await tapArcItem(page, 'edit');
        await selectNote(page, 7);
        assert.deepEqual(await signature(page), before, 'same after Embed');
        assert.deepEqual(errors, []);
      }),
  },
];
