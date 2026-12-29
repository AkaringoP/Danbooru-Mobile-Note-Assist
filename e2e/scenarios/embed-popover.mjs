// Embed popover scenarios (v6.0, Tasks 6.15–): tabs, size, the Edit look,
// the Box tab's rows.
import assert from 'node:assert/strict';
import {
  center,
  createConfirmedNote,
  DRAFT_KEY,
  enterActive,
  getBrowser,
  goHidden,
  gotoPost,
  sanitizedBody,
  submitConfirmPopover,
  tapArcConfirm,
  tapArcItem,
  touchDrag,
  withPage,
} from '../lib.mjs';

const WHITE_COVER =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';
/** The new-cover facts the Task 6.31 scenarios check. */
const coverState = page =>
  page.evaluate(() => {
    const input = document.getElementById('dmna-popover-input');
    const pop = document.getElementById('dmna-popover');
    return {
      boxes: document.querySelectorAll('.dmna-note-box').length,
      popover: pop?.classList.contains('show') ?? false,
      tab: pop?.dataset.embedTab ?? null,
      text: input?.value ?? null,
      focused: document.activeElement === input,
      caret: input ? [input.selectionStart, input.selectionEnd] : null,
    };
  });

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
/** NOTES plus one on note 7's corner, so the Order row can open. */
const SIZE_NOTES = [
  ...NOTES,
  {id: 12, x: 820, y: 700, width: 200, height: 200, body: 'corner'},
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

/**
 * Eyedropper scene (Task 6.17), drawn at half the post size like a
 * sample: busy stripes everywhere, a pink bubble with lettering under
 * a black cover (21), a white bubble turned 30° under a blue cover
 * (22) and a red-to-blue gradient under a white one (23). Bubbles are
 * 10% larger than their notes, as a translator draws them. The bottom
 * right corner is see-through, but for a green patch (Task 7.23).
 */
const CDN_IMAGE = 'https://cdn.donmai.us/sample/12/34/sample-1234.png';
const EYEDROP_BOX = (color, extra = '') =>
  `<div class="note-box-attributes" style="background-color: ${color}; border-radius: 50%${extra}"></div>`;
const EYEDROP_NOTES = [
  {
    id: 21,
    x: 200,
    y: 300,
    width: 600,
    height: 360,
    body: `Hello${EYEDROP_BOX('#000000')}`,
  },
  {
    id: 22,
    x: 1000,
    y: 1000,
    width: 700,
    height: 160,
    body: `Spin${EYEDROP_BOX('#336699', '; transform: rotate(30deg)')}`,
  },
  {
    id: 23,
    x: 200,
    y: 1800,
    width: 600,
    height: 400,
    body: `Fade${EYEDROP_BOX('#ffffff')}`,
  },
];
let eyedropPng = null;

async function eyedropImage() {
  if (eyedropPng) {
    return eyedropPng;
  }
  const page = await (await getBrowser()).newPage();
  try {
    const url = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1000;
      c.height = 1400;
      const g = c.getContext('2d');
      for (let i = -1400; i < 1000; i += 12) {
        g.fillStyle = (i / 12) % 2 ? '#3b4a5c' : '#8a6d4f';
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 6, 0);
        g.lineTo(i + 6 + 1400, 1400);
        g.lineTo(i + 1400, 1400);
        g.fill();
      }
      const bubble = (cx, cy, rx, ry, angle, fill, lines, font) => {
        g.save();
        g.translate(cx, cy);
        g.rotate(angle);
        g.fillStyle = fill;
        g.beginPath();
        g.ellipse(0, 0, rx * 1.1, ry * 1.1, 0, 0, 2 * Math.PI);
        g.fill();
        g.fillStyle = '#111';
        g.font = font;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        lines.forEach((t, i) =>
          g.fillText(t, 0, (i - (lines.length - 1) / 2) * 30),
        );
        g.restore();
      };
      bubble(
        250,
        240,
        150,
        90,
        0,
        '#f4b6c8',
        ['HELLO THERE', 'WHAT IS', 'THIS!?'],
        'bold 26px sans-serif',
      );
      bubble(
        675,
        540,
        175,
        40,
        Math.PI / 6,
        '#ffffff',
        ['ROTATED TEXT'],
        'bold 24px sans-serif',
      );
      const grad = g.createLinearGradient(100, 0, 400, 0);
      grad.addColorStop(0, '#ff0000');
      grad.addColorStop(1, '#0000ff');
      g.fillStyle = grad;
      g.fillRect(90, 890, 320, 220);
      // A see-through corner (Task 7.23), with a faint fringe around
      // a solid patch inside it.
      g.clearRect(700, 1150, 300, 250);
      g.fillStyle = 'rgba(255, 0, 0, 0.1)';
      g.fillRect(880, 1290, 80, 80);
      g.fillStyle = '#2e7d32';
      g.fillRect(900, 1310, 40, 40);
      return c.toDataURL('image/png');
    });
    eyedropPng = Buffer.from(url.split(',')[1], 'base64');
  } finally {
    await page.close();
  }
  return eyedropPng;
}

/**
 * Serves the scene at CDN_IMAGE, recording each request's Origin.
 * Without `cors` the answer allows another origin: Playwright adds an
 * allow-origin header of its own to a fulfilled request that has none.
 * The eyedropper's own (CORS) load waits for `corsGate` when given.
 */
async function eyedropRoutes(requests, cors, corsGate = null) {
  const png = await eyedropImage();
  return [
    [
      CDN_IMAGE,
      async (route, req) => {
        const origin = req.headers().origin ?? null;
        requests.push(origin);
        if (origin !== null && corsGate) {
          await corsGate;
        }
        return route.fulfill({
          status: 200,
          contentType: 'image/png',
          headers: {
            'access-control-allow-origin': cors ? '*' : 'https://example.org',
          },
          body: png,
        });
      },
    ],
  ];
}

/** The Color row's HEX, the eyedropper and the toast, as shown now. */
const eyedropState = (page, id) =>
  page.evaluate(id => {
    const pane = document.querySelector('.dmna-embed-pane[data-row="color"]');
    const eye = pane.querySelector('.dmna-box-eyedrop');
    const preview = document.querySelector(
      `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
    );
    return {
      hex: pane.querySelector('.dmna-box-color-hex').value,
      hexDisabled: pane.querySelector('.dmna-box-color-hex').disabled,
      eyeDisabled: eye.disabled,
      swatchesDisabled: [...pane.querySelectorAll('.dmna-box-swatch')].some(
        b => b.disabled,
      ),
      preview: getComputedStyle(preview).backgroundColor,
      toast:
        document.querySelector('#dmna-toast.show .dmna-toast-msg')
          ?.textContent ?? null,
      text: document.getElementById('dmna-popover-input').value,
    };
  }, id);

/** Presses the eyedropper; done when it waits for a tap or warned. */
async function pressEyedrop(page) {
  await tapOn(page, '.dmna-box-eyedrop');
  await page.waitForFunction(
    () =>
      document.getElementById('dmna-eyedrop-layer') ||
      document
        .querySelector('#dmna-toast.show .dmna-toast-msg')
        ?.textContent.startsWith('⚠️'),
    null,
    {timeout: 5000},
  );
}

/** Taps the image at a point of the 1000 px wide sample; done when the
 * eyedropper stopped waiting and reading. */
async function tapSample(page, sx, sy) {
  const at = await page.evaluate(
    ([sx, sy]) => {
      const r = document.getElementById('image').getBoundingClientRect();
      return {
        x: r.left + (sx / 1000) * r.width,
        y: r.top + (sy / 1400) * r.height,
      };
    },
    [sx, sy],
  );
  await page.touchscreen.tap(at.x, at.y);
  await page.waitForFunction(
    () =>
      !document.getElementById('dmna-eyedrop-layer') &&
      !document.querySelector('.dmna-box-eyedrop.is-busy'),
    null,
    {timeout: 5000},
  );
}

/** Whether the selected note is shown as the image (original view). */
const originalShown = page =>
  page.evaluate(
    () =>
      document
        .getElementById('dmna-popover-orig')
        .getAttribute('aria-pressed') === 'true',
  );

/** A wide note with px corners (31), a tall one (32), a plain one (33). */
const CORNER_BOX = r =>
  `<div class="note-box-attributes" style="border-radius: ${r};"></div>`;
const CORNER_NOTES = [
  {
    id: 31,
    x: 200,
    y: 300,
    width: 900,
    height: 450,
    body: `Wide${CORNER_BOX('20px')}`,
  },
  {id: 32, x: 1300, y: 300, width: 500, height: 700, body: 'Tall'},
];

/** The Corners row and note `id`'s preview box, as shown now. */
const cornerState = (page, id) =>
  page.evaluate(id => {
    const pane = document.querySelector('.dmna-embed-pane[data-row="corners"]');
    const preview = document.querySelector(
      `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
    );
    const slider = a =>
      pane.querySelector(`.dmna-corner-slider[data-axis="${a}"]`);
    return {
      h: Number(slider('h').value),
      v: Number(slider('v').value),
      mixed: slider('h').classList.contains('is-mixed'),
      linked: pane
        .querySelector('.dmna-corner-link')
        .classList.contains('is-on'),
      picks: [...pane.querySelectorAll('.dmna-corner-pick.is-on')].map(
        b => b.dataset.pick,
      ),
      preview: getComputedStyle(preview).borderTopRightRadius,
      previewBottom: getComputedStyle(preview).borderBottomRightRadius,
      shape: getComputedStyle(pane.querySelector('.dmna-corner-shape'))
        .borderTopRightRadius,
      text: document.getElementById('dmna-popover-input').value,
      half: Math.min(preview.offsetWidth, preview.offsetHeight) / 2,
    };
  }, id);

/**
 * A finger on slider `axis`, moved to `to` (0–1 of its track) and
 * lifted once the slider has its `change`; `during` runs with the
 * finger still down.
 */
function dragSlider(page, axis, to, during) {
  return dragRange(
    page,
    `.dmna-corner-slider[data-axis="${axis}"]`,
    to,
    during,
  );
}

/** dragSlider for any range input. */
async function dragRange(page, selector, to, during = async () => {}) {
  const r = await page.evaluate(sel => {
    const el = document.querySelector(sel);
    const b = el.getBoundingClientRect();
    const min = Number(el.min);
    const f = (Number(el.value) - min) / (Number(el.max) - min);
    return {left: b.left, width: b.width, y: b.top + b.height / 2, f};
  }, selector);
  // Thumb is ~16 px: its center runs from 8 px in to 8 px from the end.
  const at = f => r.left + 8 + (r.width - 16) * f;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{x, y: r.y}],
    });
  const from = r.f;
  // Under Chromium's touch slop (~15 px) a slider takes a drag for a tap.
  assert.ok(Math.abs(to - from) >= 0.25, `drag ${from} → ${to} is too short`);
  await touch('touchStart', at(from));
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', at(from + ((to - from) * i) / 12));
    await page.waitForTimeout(16);
  }
  await during();
  // A thumb let go where it started (a snap point it never left) sends
  // no `change`; the pointer's release always comes.
  await page.evaluate(sel => {
    window.__released = false;
    const done = () => setTimeout(() => (window.__released = true), 30);
    document.querySelector(sel).addEventListener('change', done, {once: true});
    window.addEventListener('pointerup', done, {once: true, capture: true});
  }, selector);
  await touch('touchEnd');
  await cdp.detach();
  await page.waitForFunction(() => window.__released);
}

const ROTATE_NOTES = [
  {
    id: 41,
    x: 200,
    y: 300,
    width: 700,
    height: 300,
    body: 'Spin<div class="note-box-attributes" style="transform: rotate(10deg);"></div>',
  },
  {id: 42, x: 1300, y: 300, width: 400, height: 300, body: 'Flat'},
];

/** The Rotate row and note `id`'s preview box, as shown now. */
const rotateState = (page, id) =>
  page.evaluate(id => {
    const pane = document.querySelector('.dmna-embed-pane[data-row="rotate"]');
    const slider = pane.querySelector('.dmna-rotate-slider');
    const preview = document.querySelector(
      `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
    );
    return {
      slider: Number(slider.value),
      beyond: slider.classList.contains('is-beyond'),
      field: pane.querySelector('.dmna-rotate-field').value,
      preview: getComputedStyle(preview).transform,
      toast:
        document.querySelector('#dmna-toast.show .dmna-toast-msg')
          ?.textContent ?? null,
      text: document.getElementById('dmna-popover-input').value,
    };
  }, id);

/** Types `value` into the Angle field and leaves it with Enter. */
async function typeAngle(page, value) {
  await tapOn(page, '.dmna-rotate-field');
  await page.keyboard.press('Control+A');
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
}

/** A cover (51) with two bubbles on it, 53 overlapping 52, and one alone. */
const ORDER_NOTES = [
  {id: 51, x: 200, y: 200, width: 900, height: 700, body: 'Big'},
  {id: 52, x: 400, y: 400, width: 300, height: 200, body: 'Middle'},
  {id: 53, x: 600, y: 500, width: 200, height: 150, body: 'Top'},
  {id: 54, x: 1300, y: 1500, width: 300, height: 200, body: 'Alone'},
];

/**
 * The Order row and the preview: the listed ids top first, their
 * labels, which ▲ ▼ are on, every note's level (from its preview
 * box) and the preview's painting order, top first, as Danbooru paints
 * levels: by level, then by place in the page.
 */
const orderState = page =>
  page.evaluate(() => {
    const pane = document.querySelector('.dmna-embed-pane[data-row="order"]');
    const rows = [...pane.querySelectorAll('.dmna-order-row')];
    const boxes = [
      ...document.querySelectorAll('#dmna-embed-layer .dmna-embed-box'),
    ];
    const levelOf = b =>
      Number([...b.classList].find(c => /^level-\d$/.test(c))?.slice(6) ?? 0);
    const levels = {};
    for (const b of boxes) levels[b.dataset.noteId] = levelOf(b);
    return {
      list: rows.map(r => Number(r.dataset.noteId)),
      self: rows.findIndex(r => r.classList.contains('is-self')),
      labels: rows.map(r => r.querySelector('.dmna-order-text').textContent),
      moves: rows.map(r =>
        [...r.querySelectorAll('.dmna-order-move')]
          .map(b => (b.disabled ? '-' : b.textContent))
          .join(''),
      ),
      levels,
      painted: boxes
        .map((b, i) => [levelOf(b) * 10000 + i, Number(b.dataset.noteId)])
        .sort((a, b) => b[0] - a[0])
        .map(e => e[1]),
      empty:
        getComputedStyle(pane.querySelector('.dmna-order-empty')).display !==
        'none',
      tabOff: document.querySelector('.dmna-row-tab[data-row="order"]')
        .disabled,
      text: document.getElementById('dmna-popover-input').value,
    };
  });

/** Taps ▲ (-1) or ▼ (1) on note `id`'s row. */
async function moveRow(page, id, step) {
  await tapOn(
    page,
    `.dmna-order-row[data-note-id="${id}"] .dmna-order-move[data-step="${step}"]`,
  );
  await page.waitForTimeout(100);
}

/** A small white oval with two lines of text (61), and a plain note. */
const TEXT_COVER =
  '<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 50%"></div>';
const TEXT_NOTES = [
  {
    id: 61,
    x: 300,
    y: 300,
    width: 260,
    height: 120,
    body: `Short\nA much longer second line${TEXT_COVER}`,
  },
  {id: 62, x: 1300, y: 300, width: 400, height: 300, body: 'Hello world'},
];

/** One line of the Size and Shape rows (Task 7.62). */
const measureLine = (id, part) =>
  `.dmna-measure-line[data-measure="${id}"] .dmna-measure-${part}`;

/** The Size and Align rows and note `id`'s preview box, as shown now. */
const sizeState = (page, id) =>
  page.evaluate(id => {
    const line = document.querySelector(
      '.dmna-measure-line[data-measure="size"]',
    );
    const pane = document.querySelector('.dmna-embed-pane[data-row="align"]');
    const box = document.querySelector(
      `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
    );
    const inner = box.querySelector('.note-box-inner-border');
    const on = sel =>
      [...pane.querySelectorAll(sel)]
        .filter(b => b.classList.contains('is-on'))
        .map(b => b.dataset.align ?? `${b.dataset.h}${b.dataset.v}`);
    const cs = getComputedStyle(inner);
    const b = box.getBoundingClientRect();
    const i = inner.getBoundingClientRect();
    return {
      field: line.querySelector('.dmna-measure-field').value,
      slider: Number(line.querySelector('.dmna-measure-slider').value),
      selection:
        line.querySelector('.dmna-measure-note').textContent === 'Selection',
      aligns: on('.dmna-align-btn'),
      nowrap: pane
        .querySelector('.dmna-nowrap-btn')
        .classList.contains('is-on'),
      cells: on('.dmna-pos-cell'),
      textAlign: cs.textAlign,
      whiteSpace: cs.whiteSpace,
      fontSize: parseFloat(cs.fontSize),
      // Chromium reports a computed flex-start as flow-start.
      justify: box.style.justifyContent,
      alignItems: box.style.alignItems,
      lines: (() => {
        const tops = new Set();
        const walk = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) tops.add(Math.round(r.top));
        }
        return tops.size;
      })(),
      wider: i.width > b.width,
      text: document.getElementById('dmna-popover-input').value,
    };
  }, id);

/** A white bubble (71), two plain notes and a dark box (74). */
const PRESET_BOX = style =>
  `<div class="note-box-attributes" style="${style}"></div>`;
const PRESET_NOTES = [
  {
    id: 71,
    x: 200,
    y: 200,
    width: 300,
    height: 200,
    body: `Hello${PRESET_BOX('background-color: #ffffff; border-radius: 25px')}`,
  },
  {id: 72, x: 700, y: 200, width: 300, height: 200, body: 'Plain one'},
  {id: 73, x: 200, y: 700, width: 300, height: 200, body: 'Another'},
  {
    id: 74,
    x: 1150,
    y: 20,
    width: 300,
    height: 150,
    body: `Dark${PRESET_BOX('background-color: #000000')}`,
  },
];

/** The Presets row, every note's text and its preview box's look. */
const presetState = page =>
  page.evaluate(() => {
    const pane = document.querySelector('.dmna-embed-pane[data-row="presets"]');
    const slots = [...pane.querySelectorAll('.dmna-preset-slot')];
    const texts = {};
    const boxes = {};
    const dirty = [];
    for (const el of document.querySelectorAll('.dmna-note-box')) {
      if (el.classList.contains('is-dirty'))
        dirty.push(Number(el.dataset.noteId));
    }
    for (const b of document.querySelectorAll(
      '#dmna-embed-layer .dmna-embed-box',
    )) {
      const cs = getComputedStyle(b);
      boxes[b.dataset.noteId] = {
        bg: cs.backgroundColor,
        radius: cs.borderTopLeftRadius,
      };
    }
    return {
      names: slots.map(b => b.querySelector('.dmna-preset-name').textContent),
      off: slots.map(b => b.disabled),
      current: slots
        .filter(b => b.classList.contains('is-current'))
        .map(b => b.dataset.slot),
      line: (() => {
        const line = pane.querySelector('.dmna-preset-slots');
        const last = slots[slots.length - 1].getBoundingClientRect();
        return {
          scrolls: line.scrollWidth > line.clientWidth + 1,
          left: line.scrollLeft,
          lastShown: last.right <= line.getBoundingClientRect().right + 1,
        };
      })(),
      buttons: Object.fromEntries(
        [...pane.querySelectorAll('.dmna-preset-btn')].map(b => [
          b.dataset.action,
          b.disabled ? 'off' : b.classList.contains('is-on') ? 'on' : 'ready',
        ]),
      ),
      text: document.getElementById('dmna-popover-input').value,
      bound: document.getElementById('dmna-popover-input').dataset.boundNoteId,
      boxes,
      dirty: dirty.sort(),
      toast: document.querySelector('#dmna-toast.show')?.textContent ?? '',
    };
  });

/** Every row of both tabs, in header order. */
const ROWS = [
  ['box', 'color'],
  ['box', 'corners'],
  ['box', 'rotate'],
  ['box', 'order'],
  ['box', 'presets'],
  ['text', 'text'],
  ['text', 'size'],
  ['text', 'shape'],
  ['text', 'align'],
  ['text', 'font'],
  ['text', 'shadow'],
];

export async function tapOn(page, selector) {
  const c = await center(page, selector);
  await page.touchscreen.tap(c.x, c.y);
}

export async function selectNote(page, id) {
  await tapOn(page, `.dmna-note-box[data-note-id="${id}"]`);
  await page.waitForSelector('#dmna-popover.show');
  await page.waitForTimeout(150);
}

export async function closePopover(page) {
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dmna-popover:not(.show)', {state: 'attached'});
}

export async function openRow(page, [tab, row]) {
  const open = await page.evaluate(() => {
    const p = document.getElementById('dmna-popover');
    return [p.dataset.embedTab, p.dataset.embedRow];
  });
  if (open[0] !== tab) {
    await tapOn(page, `.dmna-tab-btn[data-tab="${tab}"]`);
    await settleMotion(page);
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
  await settleMotion(page);
}

/**
 * Waits until the popover stops moving: a tapped row slides in, and a
 * tap computed from a sliding control's rect would miss it.
 */
export async function settleMotion(page) {
  const stuck = await page.evaluate(() => {
    const p = document.getElementById('dmna-popover');
    const list = document
      .getAnimations()
      .filter(a => p.contains(a.effect?.target));
    return Promise.race([
      Promise.all(list.map(a => a.finished.catch(() => {}))).then(() => []),
      new Promise(r => setTimeout(r, 3000)).then(() =>
        list
          .filter(a => a.playState !== 'finished' && a.playState !== 'idle')
          .map(a => [
            a.constructor.name,
            a.playState,
            a.transitionProperty || a.animationName || '',
            String(a.effect.target.className || a.effect.target.id),
            JSON.stringify(a.effect.getComputedTiming()),
          ]),
      ),
    ]);
  });
  if (stuck.length) throw new Error(`still moving: ${JSON.stringify(stuck)}`);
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
      countAt: (c =>
        c.parentElement === credit ? 'credit' : c.parentElement.id)(
        pop.querySelector('.dmna-popover-count'),
      ),
      helpLeft:
        Math.round(
          help.getBoundingClientRect().left -
            credit.getBoundingClientRect().left,
        ) === 0,
      focused: document.activeElement?.id ?? null,
    };
  });

/** Rects of every visible part of the popover, relative to it. */
export const signature = page =>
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
        // Scrolled out of a scroller (the Font row's strip) is no overflow.
        let scroller = el.parentElement;
        while (
          scroller !== part &&
          getComputedStyle(scroller).overflowX === 'visible'
        ) {
          scroller = scroller.parentElement;
        }
        if (scroller !== part) {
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
    // Touch targets (Task 6.32): 44px tall. The swatches, corner picks
    // and position cells sit close together and reach past their
    // drawing (or, the cells, fill their grid); sliders are dragged
    // (the Shadow row's labels are just a slider and its name);
    // the number fields sit inside a 44px label.
    const SMALL_OK =
      /dmna-box-swatch|dmna-corner-pick|dmna-pos-cell|dmna-rotate-field|dmna-measure-field|dmna-shadow-cell|dmna-shadow-line|dmna-shadow-swatch/;
    const small = [];
    for (const pane of pop.querySelectorAll('.dmna-embed-pane')) {
      if (getComputedStyle(pane).display === 'none') continue;
      for (const el of pane.querySelectorAll('button, input, label')) {
        // CSS px: a narrow screen scales the whole popover down.
        if (
          el.offsetWidth === 0 ||
          el.type === 'range' ||
          SMALL_OK.test(el.className) ||
          el.offsetHeight >= 44
        ) {
          continue;
        }
        small.push(`${el.className} ${el.offsetHeight}px tall`);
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
          [...strip.querySelectorAll('.dmna-row-tab')].find(
            b => getComputedStyle(b).display !== 'none',
          ),
        ).fontSize,
      ),
      overflow,
      small,
    };
  });

async function sameSizeCase(width, extraCss = '') {
  return withPage(
    {
      contextOptions: {viewport: {width, height: 800}},
      serverNotes: SIZE_NOTES,
    },
    async ({page, errors}) => {
      await gotoPost(page);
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
            count: true,
            side: ['orig', 'undo', 'eye'],
            textarea: false,
            panes: ['color'],
            helpAt: 'credit',
            countAt: 'credit',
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
        assert.deepEqual(now.rows, [
          'Edit',
          'Size',
          'Shape',
          'Align',
          'Font',
          'Shadow',
        ]);
        assert.deepEqual(now.side, ['orig', 'undo', 'style-toggle']);
        assert.equal(now.textarea, true);
        assert.equal(now.count, true);
        assert.equal(now.countAt, 'credit');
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
        // The icon: the picture under a box while the note is drawn,
        // the picture alone while the image shows. The two drawings
        // crossfade, so it is read once they have.
        const icon = async () => {
          await settleMotion(page);
          return page.evaluate(() =>
            ['covered', 'plain'].filter(
              k =>
                getComputedStyle(
                  document.querySelector(`#dmna-popover-orig .dmna-orig-${k}`),
                ).opacity === '1',
            ),
          );
        };
        await page.waitForTimeout(250); // outline color transition
        assert.deepEqual(await preview(7), {
          cover: 'rgb(250, 189, 254)',
          text: 'visible',
          outline: 'solid rgb(255, 152, 0)',
        });
        assert.deepEqual(await icon(), ['covered']);
        await tapOn(page, '#dmna-popover-orig');
        assert.equal(await pressed(), 'true');
        assert.deepEqual(await icon(), ['plain']);
        assert.deepEqual(await preview(7), {
          cover: 'rgba(0, 0, 0, 0)',
          text: 'hidden',
          outline: 'solid rgb(255, 152, 0)',
        });
        await tapOn(page, '#dmna-popover-orig');
        assert.equal(await pressed(), 'false');
        assert.equal((await preview(7)).cover, 'rgb(250, 189, 254)');
        assert.deepEqual(await icon(), ['covered']);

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
            countAt: now.countAt,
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
            countAt: 'dmna-popover-header',
          },
        );
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'embed-tag-dim',
    task: '6.0.1',
    title:
      'Embed text row and the Edit view (v6.1): the tags are dimmed by a mirror that wraps and scrolls with the textarea; with a mouse the caret lands before the text, a phone keeps the keyboard down',
    run: async () => {
      const BODY =
        '<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 50%; transform: rotate(-3deg); justify-content: flex-start"></div>\n' +
        '<span style="color: #E0A0A0; font-size: 150%"><b>It is the note!!</b></span>\n' +
        'Then a second line, with <i>some</i> words that wrap. '.repeat(4);
      const NOTE = {
        id: 93,
        x: 300,
        y: 300,
        width: 500,
        height: 400,
        body: BODY,
      };
      const at = BODY.indexOf('It is');
      const DESKTOP = {
        viewport: {width: 1280, height: 900},
        isMobile: false,
        hasTouch: false,
        deviceScaleFactor: 1,
      };
      const read = page =>
        page.evaluate(() => {
          const ta = document.getElementById('dmna-popover-input');
          const dim = document.getElementById('dmna-popover-tagdim');
          const r = el => el.getBoundingClientRect();
          return {
            shown: getComputedStyle(dim).display !== 'none',
            dims: dim.querySelectorAll('.dmna-tag-dim').length,
            heightDelta: Math.abs(dim.scrollHeight - ta.scrollHeight),
            boxDelta: Math.max(
              ...['left', 'top', 'width', 'height'].map(k =>
                Math.abs(r(dim)[k] - r(ta)[k]),
              ),
            ),
            scrollDelta: Math.abs(dim.scrollTop - ta.scrollTop),
            scrolled: ta.scrollTop > 0,
            focused: document.activeElement === ta,
            caret: [ta.selectionStart, ta.selectionEnd],
          };
        });
      const click = async (page, selector) => {
        const c = await center(page, selector);
        await page.mouse.click(c.x, c.y);
      };

      // Phone: dimmed, scrolled to the text, no focus.
      await withPage({serverNotes: [NOTE]}, async ({page, errors}) => {
        await gotoPost(page);
        await tapArcItem(page, 'embed');
        await selectNote(page, 93);
        await openRow(page, ['text', 'text']);
        await settleMotion(page);
        const got = await read(page);
        assert.equal(got.shown, true, 'dim shown');
        assert.equal(got.dims, 10, 'one block per run of tags');
        assert.ok(got.heightDelta <= 1, `wraps alike: ${got.heightDelta}`);
        assert.ok(got.boxDelta <= 0.5, `same box: ${got.boxDelta}`);
        assert.ok(got.scrolled, 'scrolled to the text');
        assert.equal(got.scrollDelta, 0, 'scrolls with the textarea');
        assert.equal(got.focused, false, 'keyboard stays down');
        // Typing a tag dims it too.
        await page.evaluate(() => {
          const ta = document.getElementById('dmna-popover-input');
          ta.value = 'x <u>y</u>';
          ta.dispatchEvent(new Event('input', {bubbles: true}));
        });
        assert.equal((await read(page)).dims, 2);
        // Another row hides it.
        await openRow(page, ['box', 'color']);
        assert.equal((await read(page)).shown, false, 'Box tab');
        await closePopover(page);
        // The Edit view (v6.1, Task 7.8): dimmed and scrolled alike, in
        // its own 120px textarea, still no focus.
        await tapArcItem(page, 'edit');
        await selectNote(page, 93);
        const edit = await read(page);
        assert.equal(edit.shown, true, 'Edit view');
        assert.equal(edit.dims, 10);
        assert.ok(
          edit.heightDelta <= 1,
          `Edit wraps alike: ${edit.heightDelta}`,
        );
        assert.ok(edit.boxDelta <= 0.5, `Edit same box: ${edit.boxDelta}`);
        assert.ok(edit.scrolled, 'Edit scrolled to the text');
        assert.equal(edit.scrollDelta, 0);
        assert.equal(edit.focused, false, 'Edit keyboard stays down');
        assert.deepEqual(errors, []);
      });

      // Desktop with a mouse: the caret goes before the text.
      await withPage(
        {contextOptions: DESKTOP, serverNotes: [NOTE]},
        async ({page, errors}) => {
          await gotoPost(page);
          await click(page, '#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click(page, '.dmna-menu-item[data-action="embed"]');
          await page.waitForTimeout(150);
          await click(page, '.dmna-note-box[data-note-id="93"]');
          await page.waitForSelector('#dmna-popover.show');
          await click(page, '#dmna-popover .dmna-tab-btn[data-tab="text"]');
          await settleMotion(page);
          let got = await read(page);
          assert.equal(got.shown, true);
          assert.equal(got.focused, true, 'focused');
          assert.deepEqual(got.caret, [at, at], 'before the text');
          assert.ok(got.heightDelta <= 1, `wraps alike: ${got.heightDelta}`);
          assert.equal(got.scrollDelta, 0);
          // Opened again on the text row: after the click, too.
          await page.keyboard.press('Escape');
          await click(page, '.dmna-note-box[data-note-id="93"]');
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(100);
          got = await read(page);
          assert.equal(got.focused, true, 'focused on open');
          assert.deepEqual(got.caret, [at, at]);
          // Typing goes into the text.
          await page.keyboard.type('Oh! ');
          const text = await page.inputValue('#dmna-popover-input');
          assert.equal(text.slice(at, at + 9), 'Oh! It is');
          assert.deepEqual(errors, []);
        },
      );

      // The Edit view with a mouse does the same (v6.1, Task 7.8).
      await withPage(
        {contextOptions: DESKTOP, serverNotes: [NOTE]},
        async ({page, errors}) => {
          await gotoPost(page);
          await click(page, '#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click(page, '.dmna-menu-item[data-action="edit"]');
          await page.waitForTimeout(150);
          await click(page, '.dmna-note-box[data-note-id="93"]');
          await page.waitForSelector('#dmna-popover.show');
          await page.waitForTimeout(100);
          const got = await read(page);
          assert.equal(got.shown, true, 'Edit: dimmed');
          assert.equal(got.focused, true, 'Edit: focused on open');
          assert.deepEqual(got.caret, [at, at], 'Edit: before the text');
          assert.ok(got.scrolled, 'Edit: scrolled to the text');
          assert.ok(
            got.heightDelta <= 1,
            `Edit wraps alike: ${got.heightDelta}`,
          );
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-row-names-fit',
    task: '6.0.1',
    title:
      'The row names fit the tab header at full size, the body length is on the credit line',
    run: async () => {
      const DESKTOP = {
        viewport: {width: 1280, height: 900},
        isMobile: false,
        hasTouch: true,
        deviceScaleFactor: 1,
      };
      const NOTE = {
        id: 91,
        x: 300,
        y: 300,
        width: 300,
        height: 300,
        body: 'x'.repeat(158),
      };
      for (const [where, contextOptions] of [
        ['phone', {}],
        ['desktop', DESKTOP],
      ]) {
        // A page font about 15% wider than the test font (Verdana on
        // Windows is wider than DejaVu Sans).
        for (const spacing of ['normal', '0.12em']) {
          await withPage(
            {contextOptions, serverNotes: [NOTE]},
            async ({page, errors}) => {
              await gotoPost(page);
              await page.addStyleTag({
                content: `#dmna-popover .dmna-row-tab { letter-spacing: ${spacing} !important; }`,
              });
              await tapArcItem(page, 'embed');
              await selectNote(page, 91);
              for (const tab of ['box', 'text']) {
                await openRow(page, [tab, tab === 'box' ? 'color' : 'font']);
                const got = await page.evaluate(() => {
                  const strip = document.querySelector(
                    '#dmna-popover .dmna-row-strip',
                  );
                  const shown = [
                    ...strip.querySelectorAll('.dmna-row-tab'),
                  ].filter(t => getComputedStyle(t).display !== 'none');
                  const count = document.querySelector(
                    '#dmna-popover .dmna-popover-count',
                  );
                  return {
                    font: getComputedStyle(shown[0]).fontSize,
                    fits: strip.scrollWidth <= strip.clientWidth,
                    inside:
                      shown.at(-1).getBoundingClientRect().right <=
                      strip.getBoundingClientRect().right + 0.5,
                    count: count.parentElement.className,
                    countShown: count.getBoundingClientRect().width > 0,
                  };
                });
                // Wider than the test font, the row names may step
                // down (fitEmbedTabs), but they must still fit.
                assert.deepEqual(
                  got,
                  {
                    font: spacing === 'normal' ? '12px' : got.font,
                    fits: true,
                    inside: true,
                    count: 'dmna-popover-credit',
                    countShown: true,
                  },
                  `${where}, ${spacing}, ${tab} tab`,
                );
              }
              assert.deepEqual(errors, []);
            },
          );
        }
      }
    },
  },
  {
    name: 'embed-popover-same-size',
    task: '6.15',
    title:
      'The Embed popover is the Edit popover plus a taller header and input row, the same for every tab and row, with 44px controls',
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
        // EMBED_HEADER_HEIGHT; the Edit header follows the page's line
        // height (21.5 px under Danbooru's body rule).
        if (rows[0].header !== 27 || extra <= 0) {
          bad.push(
            `${at}: header ${rows[0].header}, ${extra}px taller than Edit (${edit.height})`,
          );
        }
        // EMBED_INPUT_ROW_HEIGHT (150) against the Edit view's 120.
        if (rows[0].header - edit.header + 30 !== extra) {
          bad.push(`${at}: the extra height is not the header's and 30px`);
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
          if (r.inputRow[1] !== 150)
            bad.push(`${where}: input row ${r.inputRow}`);
          for (const o of r.overflow) bad.push(`${where}: ${o}`);
          for (const o of r.small) bad.push(`${where}: ${o}`);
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
              return route.fulfill({
                json: {sanitized_body: sanitizedBody(body)},
              });
            },
          },
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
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
    name: 'embed-eyedropper',
    task: '7.1',
    title:
      'Eyedropper waits for a tap with the note hidden, reads the image file at that spot (on the note box, far from it), one CORS load, one ↶ step; Esc ends the wait',
    run: async () => {
      const requests = [];
      return withPage(
        {
          serverNotes: EYEDROP_NOTES,
          page: {imageSrc: CDN_IMAGE},
          routes: await eyedropRoutes(requests, true),
        },
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);

          // Pink bubble, black cover: the screen shows black, the file pink.
          await selectNote(page, 21);
          let s = await eyedropState(page, 21);
          assert.equal(s.preview, 'rgb(0, 0, 0)', 'the cover hides the bubble');
          assert.equal(s.eyeDisabled, false);
          assert.equal(await originalShown(page), false);
          await pressEyedrop(page);
          s = await eyedropState(page, 21);
          assert.equal(s.toast, 'Tap a spot to pick its color — note hidden');
          assert.equal(await originalShown(page), true, 'the note is hidden');
          assert.equal(s.hex, '#000000', 'nothing written yet');
          // Under the lettering, inside the bubble: on the note's own box.
          await tapSample(page, 250, 310);
          s = await eyedropState(page, 21);
          assert.equal(s.hex, '#f4b6c8', 'the bubble under the cover');
          assert.equal(s.preview, 'rgb(244, 182, 200)', 'on the image at once');
          assert.ok(s.text.includes('background-color: #f4b6c8'), s.text);
          assert.equal(await originalShown(page), false, 'the note is back');
          assert.ok(
            await page.isVisible('#dmna-popover.show'),
            'the note stays open',
          );
          await tapOn(page, '#dmna-popover-undo');
          s = await eyedropState(page, 21);
          assert.equal(s.hex, '#000000', 'one ↶ step');

          // Anywhere on the image: the red end of the gradient, far
          // from the note (the popover covers the turned bubble).
          await pressEyedrop(page);
          await tapSample(page, 100, 1080);
          s = await eyedropState(page, 21);
          assert.match(s.hex, /^#f[0-9a-f]0[0-9a-f]0[0-9a-f]$/, 'red');

          // Esc ends the wait and leaves the note open.
          await pressEyedrop(page);
          await page.keyboard.press('Escape');
          assert.equal(await page.$('#dmna-eyedrop-layer'), null);
          assert.ok(await page.isVisible('#dmna-popover.show'));
          assert.equal(await originalShown(page), false);
          s = await eyedropState(page, 21);
          assert.match(s.hex, /^#f/, 'nothing written');
          await closePopover(page);

          assert.equal(
            requests.filter(o => o !== null).length,
            1,
            `one CORS load for every reading: ${JSON.stringify(requests)}`,
          );
          assert.ok(requests.includes(null), "#image's own load");
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-eyedropper-slow-image',
    task: '7.15',
    title:
      'Eyedropper: another note chosen while the image file is still loading — neither note gets the reading, and the eyedropper works again after',
    run: async () => {
      const requests = [];
      let letThrough;
      const corsGate = new Promise(r => (letThrough = r));
      return withPage(
        {
          serverNotes: EYEDROP_NOTES,
          page: {imageSrc: CDN_IMAGE},
          routes: await eyedropRoutes(requests, true, corsGate),
        },
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 21);
          const before21 = await eyedropState(page, 21);
          await pressEyedrop(page);
          const at = await page.evaluate(() => {
            const r = document.getElementById('image').getBoundingClientRect();
            return {
              x: r.left + 0.25 * r.width,
              y: r.top + (310 / 1400) * r.height,
            };
          });
          await page.touchscreen.tap(at.x, at.y);
          await page.waitForSelector('.dmna-box-eyedrop.is-busy');
          assert.equal(requests.filter(o => o !== null).length, 1);

          // A spot of note 23 the popover doesn't cover.
          await page
            .locator('.dmna-note-box[data-note-id="23"]')
            .scrollIntoViewIfNeeded();
          await page.waitForTimeout(200);
          const free = await page.evaluate(() => {
            const box = document.querySelector(
              '.dmna-note-box[data-note-id="23"]',
            );
            const r = box.getBoundingClientRect();
            for (let fy = 0.1; fy < 1; fy += 0.2) {
              for (let fx = 0.05; fx < 1; fx += 0.05) {
                const x = r.left + r.width * fx;
                const y = r.top + r.height * fy;
                if (box.contains(document.elementFromPoint(x, y))) {
                  return {x, y};
                }
              }
            }
            return null;
          });
          assert.ok(free, 'note 23 can be tapped');
          await page.touchscreen.tap(free.x, free.y);
          await page.waitForFunction(() =>
            document
              .getElementById('dmna-popover-input')
              .value.startsWith('Fade'),
          );
          const before23 = await eyedropState(page, 23);
          letThrough();
          await page.waitForFunction(
            () => !document.querySelector('.dmna-box-eyedrop.is-busy'),
            null,
            {timeout: 5000},
          );
          await page.waitForTimeout(200);
          const after23 = await eyedropState(page, 23);
          assert.equal(after23.text, before23.text, 'note 23 untouched');
          assert.equal(after23.hex, before23.hex);
          const preview21 = await page.evaluate(
            () =>
              getComputedStyle(
                document.querySelector(
                  '#dmna-embed-layer .dmna-embed-box[data-note-id="21"]',
                ),
              ).backgroundColor,
          );
          assert.equal(preview21, before21.preview, 'note 21 untouched');

          // The loaded file serves the next reading.
          await selectNote(page, 21);
          await pressEyedrop(page);
          await tapSample(page, 250, 310);
          assert.equal((await eyedropState(page, 21)).hex, '#f4b6c8');
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-eyedropper-no-image',
    task: '7.1',
    title:
      'Without CORS on the image only the eyedropper goes off (toast), HEX and swatches stay',
    run: async () => {
      const requests = [];
      return withPage(
        {
          serverNotes: EYEDROP_NOTES,
          page: {imageSrc: CDN_IMAGE},
          routes: await eyedropRoutes(requests, false),
        },
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 21);
          await pressEyedrop(page);
          await page.waitForFunction(() =>
            document
              .querySelector('#dmna-toast.show .dmna-toast-msg')
              ?.textContent.startsWith('⚠️'),
          );
          let s = await eyedropState(page, 21);
          assert.match(s.toast, /^⚠️ Couldn't read the image/);
          assert.equal(await page.$('#dmna-eyedrop-layer'), null, 'no wait');
          assert.equal(await originalShown(page), false, 'the note is back');
          assert.equal(s.hex, '#000000', 'nothing written');
          assert.equal(s.eyeDisabled, true, 'the eyedropper is off');
          assert.equal(s.hexDisabled, false, 'HEX stays');
          assert.equal(s.swatchesDisabled, false, 'swatches stay');
          await closePopover(page);
          await selectNote(page, 23);
          s = await eyedropState(page, 23);
          assert.equal(s.eyeDisabled, true, 'off for the next note too');
          assert.equal(
            requests.filter(o => o !== null).length,
            1,
            'not asked again',
          );
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-eyedropper-clear-spot',
    task: '7.23',
    title:
      "Eyedropper on a see-through spot: the page background and the page's text color, in each theme, Edge and Gradient off, HEX reads page; a color leaves it, one ↶ step each; a blank cover's typed text gets the color",
    run: async () => {
      const requests = [];
      const PAGE = 'var(--body-background-color)';
      const THEMED = inner =>
        `<div style="color: var(--text-color)">${inner}</div>`;
      /** The Color row, the Edge and Gradient controls, the preview. */
      const clearState = (page, id) =>
        page.evaluate(id => {
          const pane = document.querySelector(
            '.dmna-embed-pane[data-row="color"]',
          );
          const preview = document.querySelector(
            `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
          );
          const walk = document.createTreeWalker(preview, NodeFilter.SHOW_TEXT);
          let textEl = null;
          while (walk.nextNode()) {
            if (walk.currentNode.textContent.trim()) {
              textEl = walk.currentNode.parentElement;
              break;
            }
          }
          const chip = pane.querySelector('.dmna-box-color-chip');
          return {
            hex: pane.querySelector('.dmna-box-color-hex').value,
            chip: getComputedStyle(chip).backgroundColor,
            chipPage: chip.classList.contains('is-page'),
            edge: pane.querySelector('.dmna-edge-slider').disabled,
            edgeNote: pane.querySelector('.dmna-edge-note').textContent,
            gradient: pane.querySelector('.dmna-gradient-toggle').disabled,
            preview: getComputedStyle(preview).backgroundColor,
            textColor: textEl ? getComputedStyle(textEl).color : null,
            toast:
              document.querySelector('#dmna-toast.show .dmna-toast-msg')
                ?.textContent ?? null,
            text: document.getElementById('dmna-popover-input').value,
          };
        }, id);
      return withPage(
        {
          serverNotes: EYEDROP_NOTES,
          page: {imageSrc: CDN_IMAGE},
          routes: await eyedropRoutes(requests, true),
        },
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);

          await selectNote(page, 21);
          await pressEyedrop(page);
          await tapSample(page, 760, 1330);
          let s = await clearState(page, 21);
          assert.equal(
            s.text,
            `${THEMED('Hello')}${EYEDROP_BOX(PAGE)}`,
            'the page background and its text color',
          );
          assert.equal(s.hex, 'page');
          assert.equal(s.chipPage, true);
          assert.equal(
            s.toast,
            'Clear spot — page background, Edge & Gradient off',
          );
          assert.equal(s.edge, true, 'Edge off');
          assert.equal(s.edgeNote, 'page background');
          assert.equal(s.gradient, true, 'Gradient off');
          assert.equal(s.preview, 'rgb(255, 255, 255)', 'light theme');
          assert.equal(s.chip, 'rgb(255, 255, 255)');
          assert.equal(s.textColor, 'rgb(0, 0, 0)');

          // Another theme: the box and its text follow it.
          await page.evaluate(() => {
            const html = document.documentElement.style;
            html.setProperty('--body-background-color', '#1b1c26');
            html.setProperty('--text-color', '#c8c9d6');
          });
          s = await clearState(page, 21);
          assert.equal(s.preview, 'rgb(27, 28, 38)', 'dark theme');
          assert.equal(s.chip, 'rgb(27, 28, 38)');
          assert.equal(s.textColor, 'rgb(200, 201, 214)');

          // A color leaves it, and the text color goes with it.
          await pressEyedrop(page);
          await tapSample(page, 920, 1330);
          s = await clearState(page, 21);
          assert.equal(s.text, `Hello${EYEDROP_BOX('#2e7d32')}`);
          assert.equal(s.hex, '#2e7d32');
          assert.equal(s.edge, false, 'Edge back');
          assert.equal(s.gradient, false, 'Gradient back');
          await tapOn(page, '#dmna-popover-undo');
          s = await clearState(page, 21);
          assert.equal(s.hex, 'page', 'one ↶ step');
          await tapOn(page, '#dmna-popover-undo');
          s = await clearState(page, 21);
          assert.equal(s.text, `Hello${EYEDROP_BOX('#000000')}`, 'one more');
          await closePopover(page);

          // A cover made near the top, the popover under it clear of
          // the corner: what is typed takes the color.
          await page.touchscreen.tap(300, 150);
          await page.waitForSelector('#dmna-popover.show');
          await openRow(page, ['box', 'color']);
          const id = await page.evaluate(
            () =>
              document.querySelector('.dmna-note-box.is-active').dataset.noteId,
          );
          await pressEyedrop(page);
          await tapSample(page, 760, 1330);
          s = await clearState(page, id);
          assert.equal(
            s.text,
            `${THEMED('')}${WHITE_COVER.replace('#ffffff', PAGE)}`,
          );
          await page.locator('.dmna-tab-btn[data-tab="text"]').tap();
          await page.waitForTimeout(150);
          const caret = await coverState(page);
          assert.equal(caret.focused, true);
          assert.deepEqual(
            caret.caret,
            [THEMED('').length - 6, THEMED('').length - 6],
            'the caret inside the empty div',
          );
          await page.keyboard.type('Yo');
          s = await clearState(page, id);
          assert.equal(
            s.text,
            `${THEMED('Yo')}${WHITE_COVER.replace('#ffffff', PAGE)}`,
          );
          assert.equal(s.textColor, 'rgb(200, 201, 214)', 'drawn so at once');
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'picker-eyedropper',
    task: '7.28',
    title:
      'Style panel Text and Strk pickers: the eyedropper waits for a tap on the image (note hidden in Embed), puts the color read there in HEX for ✔, keeps the picker open; a see-through spot only says so; Esc ends the wait — touch in both views, and a mouse',
    run: async () => {
      const MOUSE = {
        viewport: {width: 1280, height: 900},
        isMobile: false,
        hasTouch: false,
        deviceScaleFactor: 1,
      };
      for (const [view, input] of [
        ['edit', 'touch'],
        ['embed', 'touch'],
        ['edit', 'mouse'],
      ]) {
        const requests = [];
        await withPage(
          {
            serverNotes: EYEDROP_NOTES,
            page: {imageSrc: CDN_IMAGE},
            routes: await eyedropRoutes(requests, true),
            ...(input === 'mouse' ? {contextOptions: MOUSE} : {}),
          },
          async ({page, log, errors}) => {
            const where = `${view}, ${input}`;
            const press = async selector => {
              const l = page.locator(selector).first();
              await l.scrollIntoViewIfNeeded();
              const b = await l.boundingBox();
              const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
              if (input === 'mouse') await page.mouse.click(x, y);
              else await page.touchscreen.tap(x, y);
            };
            /** A spot of the 1000 × 1400 sample; done when it is read. */
            const pressSample = async (sx, sy) => {
              const at = await page.evaluate(
                ([sx, sy]) => {
                  const spot = () => {
                    const r = document
                      .getElementById('image')
                      .getBoundingClientRect();
                    return [
                      r.left + (sx / 1000) * r.width,
                      r.top + (sy / 1400) * r.height,
                    ];
                  };
                  const [, y] = spot();
                  if (y < 0 || y > innerHeight) {
                    scrollBy(0, y - innerHeight / 2);
                  }
                  return spot();
                },
                [sx, sy],
              );
              assert.ok(
                await page.locator('#dmna-eyedrop-layer').count(),
                `${where}: waiting before the tap`,
              );
              if (input === 'mouse') await page.mouse.click(...at);
              else await page.touchscreen.tap(...at);
              await page.waitForFunction(
                () =>
                  !document.getElementById('dmna-eyedrop-layer') &&
                  !document.querySelector('.dmna-picker-eyedrop.is-busy'),
                null,
                {timeout: 5000},
              );
              await page.waitForTimeout(100);
            };
            const state = modal =>
              page.evaluate(modal => {
                const m = document.getElementById(`dmna-${modal}-modal`);
                const eye = m.querySelector('.dmna-picker-eyedrop');
                return {
                  shown: m.classList.contains('show'),
                  hex: m.querySelector('input[type="text"]').value,
                  eyeOn: eye.classList.contains('is-on'),
                  eyeDisabled: eye.disabled,
                  layer: !!document.getElementById('dmna-eyedrop-layer'),
                  original:
                    document
                      .getElementById('dmna-popover-orig')
                      ?.getAttribute('aria-pressed') === 'true',
                  toast:
                    document.querySelector('#dmna-toast.show .dmna-toast-msg')
                      ?.textContent ?? null,
                  text: document.getElementById('dmna-popover-input').value,
                  note: document.querySelector('.dmna-note-box.is-active')
                    ?.dataset.noteId,
                };
              }, modal);
            const selectHello = async () => {
              await page.evaluate(() => {
                const t = document.getElementById('dmna-popover-input');
                t.focus();
                const at = t.value.indexOf('Hello');
                t.setSelectionRange(at, at + 'Hello'.length);
                document.dispatchEvent(new Event('selectionchange'));
              });
            };
            const openPicker = async (button, modal) => {
              await selectHello();
              if (!(await page.locator('#dmna-style-popover.show').count())) {
                await press('#dmna-popover-style-toggle');
                await page.waitForSelector('#dmna-style-popover.show');
              }
              await page.waitForFunction(
                () => !document.querySelector('#dmna-toast.show'),
                null,
                {timeout: 15000},
              );
              await press(`#dmna-style-popover ${button}`);
              await page.waitForSelector(`#dmna-${modal}-modal.show`);
            };

            await gotoPost(page);
            if (input === 'mouse') {
              await page.locator('#dmna-float-btn').click();
              await page.waitForTimeout(300);
              await page.locator('.dmna-menu-item[data-action="edit"]').click();
            } else {
              await tapArcItem(page, view);
            }
            await page.waitForSelector('.dmna-note-box[data-note-id="21"]');
            await page.waitForTimeout(300);
            await press('.dmna-note-box[data-note-id="21"]');
            await page.waitForSelector('#dmna-popover.show');
            if (view === 'embed') await openRow(page, ['text', 'text']);

            // Text: the eyedropper waits, the tap fills HEX, ✔ applies.
            await openPicker('.dmna-style-color-text', 'color');
            let s = await state('color');
            assert.equal(s.eyeDisabled, false, `${where}: eyedropper on`);
            await press('#dmna-color-eyedrop');
            s = await state('color');
            assert.ok(s.eyeOn && s.layer, `${where}: waits for a tap`);
            assert.equal(
              s.toast,
              view === 'embed'
                ? 'Tap a spot to pick its color — note hidden'
                : 'Tap a spot to pick its color',
            );
            assert.equal(s.original, view === 'embed', `${where}: note hidden`);
            const text = s.text;
            await pressSample(250, 310);
            s = await state('color');
            assert.equal(s.shown, true, `${where}: the picker stays open`);
            assert.equal(s.hex, '#F4B6C8', `${where}: the bubble's pink`);
            assert.equal(s.text, text, `${where}: nothing written yet`);
            assert.equal(s.eyeOn, false);
            assert.equal(s.original, false, `${where}: the note is back`);
            assert.equal(s.note, '21', `${where}: the note stays open`);
            await press('#dmna-color-apply');
            await page.waitForTimeout(200);
            s = await state('color');
            assert.equal(s.shown, false);
            assert.match(
              s.text,
              /^<span style="color: #F4B6C8">Hello<\/span>/i,
              `${where}: ✔ applies it`,
            );

            // A see-through spot: a toast, nothing in HEX.
            await openPicker('.dmna-style-color-text', 'color');
            await press('#dmna-color-eyedrop');
            await pressSample(760, 1330);
            s = await state('color');
            assert.equal(s.hex, '', `${where}: clear spot reads nothing`);
            assert.equal(s.toast, 'Clear spot — no color there, try another');
            assert.equal(s.shown, true);

            // Esc ends the wait and keeps the picker.
            await press('#dmna-color-eyedrop');
            assert.ok((await state('color')).layer);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(100);
            s = await state('color');
            assert.equal(s.layer, false, `${where}: Esc ends the wait`);
            assert.equal(s.eyeOn, false);
            assert.equal(s.shown, true, `${where}: Esc keeps the picker`);
            assert.equal(s.note, '21');

            // A second press ends it too; closing the picker as well.
            await press('#dmna-color-eyedrop');
            await press('#dmna-color-eyedrop');
            assert.equal((await state('color')).layer, false);
            await press('#dmna-color-eyedrop');
            await press('#dmna-style-popover .dmna-style-color-text');
            await page.waitForTimeout(100);
            s = await state('color');
            assert.equal(s.shown, false);
            assert.equal(s.layer, false, `${where}: closing ends the wait`);

            // Strk: the color read goes in HEX; ✔ writes the stroke.
            await openPicker('.dmna-style-color-stroke', 'stroke');
            await press('#dmna-stroke-eyedrop');
            await pressSample(920, 1330);
            s = await state('stroke');
            assert.equal(s.shown, true);
            assert.equal(s.hex, '#2E7D32', `${where}: the green patch`);
            await press('#dmna-stroke-apply');
            await page.waitForTimeout(200);
            assert.match(
              (await state('stroke')).text,
              /text-shadow: [^"]*#2E7D32/i,
              `${where}: the stroke takes it`,
            );
            assert.equal(
              requests.filter(o => o !== null).length,
              1,
              `${where}: one CORS load`,
            );
            assert.ok(
              !log.some(
                r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
              ),
              `${where}: nothing sent`,
            );
            assert.deepEqual(errors, []);
          },
        );
      }
    },
  },
  {
    name: 'embed-box-color-fits',
    task: '6.16',
    title:
      'Box › Color: a strip of seven swatches (the default seventh) with half of the eighth showing, the rest a sideways scroll, and the Edge slider fit the pane at 390 and 320 px',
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
              const all = [...pane.querySelectorAll('.dmna-box-swatch')];
              let inside = true;
              for (const b of all.slice(0, 7)) {
                const r = b.getBoundingClientRect();
                tops.add(Math.round(r.top));
                inside &&=
                  r.left >= p.left &&
                  r.right <= p.right &&
                  r.bottom <= p.bottom;
              }
              const strip = pane.querySelector('.dmna-box-swatch-row');
              const slider = pane
                .querySelector('.dmna-edge-slider')
                .getBoundingClientRect();
              // 44 px as the HEX line, whatever the popover's scale.
              const line = pane
                .querySelector('.dmna-box-color-line')
                .getBoundingClientRect();
              return {
                count: all.length,
                rows: tops.size,
                inside,
                // How much of the eighth is inside the pane, of 1.
                peek: (() => {
                  const r = all[7].getBoundingClientRect();
                  return (p.right - r.left) / r.width;
                })(),
                hidden: all
                  .slice(8)
                  .every(b => b.getBoundingClientRect().left >= p.right - 1),
                scrolls: strip.scrollWidth > strip.clientWidth,
                defaultAt: all.findIndex(b =>
                  b.classList.contains('dmna-box-swatch-default'),
                ),
                slider:
                  slider.bottom <= p.bottom + 0.5 &&
                  slider.right <= p.right + 0.5 &&
                  Math.abs(slider.height - line.height) < 0.5,
              };
            });
            assert.deepEqual(m.overflow, [], `${width}px`);
            assert.equal(m.height, 269, `${width}px: popover height`);
            assert.equal(grid.count, 14, `${width}px: swatches`);
            assert.equal(grid.rows, 1, `${width}px: one line`);
            assert.ok(grid.inside, `${width}px: seven inside the pane`);
            assert.ok(
              grid.peek > 0.25 && grid.peek < 0.75,
              `${width}px: part of the eighth shows (${grid.peek})`,
            );
            assert.ok(grid.hidden, `${width}px: the rest past its edge`);
            assert.ok(grid.scrolls, `${width}px: the strip scrolls`);
            assert.equal(grid.defaultAt, 6, `${width}px: default seventh`);
            assert.ok(grid.slider, `${width}px: the Edge slider fits`);
            assert.deepEqual(errors, []);
          },
        );
      }
    },
  },
  {
    name: 'embed-box-corners',
    task: '6.18',
    title:
      'Box › Corners: a slider drag shows on the image only, release writes once (one ↶), a pick from every corner picks its corners alone and later picks add up or take out (none left or the middle: all), unlinked writes %',
    run: () => {
      const previews = [];
      return withPage(
        {
          serverNotes: CORNER_NOTES,
          api: {
            'POST /notes/preview.json': (route, req) => {
              const body = JSON.parse(req.postData()).note.body;
              previews.push(body);
              return route.fulfill({
                json: {sanitized_body: sanitizedBody(body)},
              });
            },
          },
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 31);
          await openRow(page, ['box', 'corners']);
          const start = await cornerState(page, 31);
          assert.equal(start.linked, true, 'a circle is linked');
          assert.equal(start.picks.length, 9, 'every corner picked');
          assert.equal(start.preview, '20px');
          assert.equal(
            start.h,
            Math.round((20 / start.half) * 100),
            'px read as drawn on the phone',
          );
          assert.equal(start.v, start.h);
          const original = start.text;

          // Mid-drag: the image follows, the text and the server don't.
          let mid;
          await dragSlider(page, 'h', 0.8, async () => {
            mid = await cornerState(page, 31);
          });
          assert.equal(mid.text, original, 'no text while moving');
          assert.notEqual(mid.preview, start.preview, 'the image follows');
          assert.equal(mid.v, mid.h, 'linked: the other slider follows');
          assert.notEqual(mid.shape, start.shape, 'the drawing follows');
          assert.equal(previews.length, 0, 'nothing asked while moving');

          let s = await cornerState(page, 31);
          assert.match(s.text, /border-radius: [\d.]+em;?"/, s.text);
          assert.equal(s.preview, mid.preview, 'released where it was');
          await page.waitForTimeout(700);
          assert.equal(previews.length, 1, 'one request after release');
          await tapOn(page, '#dmna-popover-undo');
          s = await cornerState(page, 31);
          assert.equal(s.text, original, 'one ↶ step');
          assert.equal(s.preview, start.preview);

          // The bottom pick: the bottom corners alone change, the top
          // keep px.
          await tapOn(page, '.dmna-corner-pick[data-pick="b"]');
          assert.deepEqual((await cornerState(page, 31)).picks, [
            'bl',
            'b',
            'br',
          ]);
          await dragSlider(page, 'h', 0.1);
          s = await cornerState(page, 31);
          assert.match(
            s.text,
            /border-radius: 20px 20px [\d.]+em [\d.]+em;?"/,
            s.text,
          );
          assert.equal(s.preview, start.preview, 'top right kept');
          assert.notEqual(s.previewBottom, start.preview, 'bottom changed');

          // Mixed, then unlinked: an oval in %.
          await tapOn(page, '.dmna-corner-pick[data-pick="all"]');
          assert.equal((await cornerState(page, 31)).mixed, true, 'mixed');
          await tapOn(page, '.dmna-corner-link');
          await dragSlider(page, 'h', 0.9);
          await dragSlider(page, 'v', 0.05);
          s = await cornerState(page, 31);
          assert.equal(s.linked, false);
          assert.match(s.text, /border-radius: [\d.]+% \/ [\d.]+%;?"/, s.text);
          assert.equal(s.mixed, false);

          // A pick leaves the link as the user set it, and from every
          // corner picks its corners alone; later picks add up or take
          // out (Task 7.13), and none left is every corner.
          await tapOn(page, '.dmna-corner-pick[data-pick="t"]');
          s = await cornerState(page, 31);
          assert.deepEqual(s.picks, ['tl', 't', 'tr']);
          assert.equal(s.linked, false, 'a pick keeps the link');
          await tapOn(page, '.dmna-corner-link');
          await tapOn(page, '.dmna-corner-pick[data-pick="bl"]');
          assert.deepEqual((await cornerState(page, 31)).picks, [
            'tl',
            't',
            'tr',
            'l',
            'bl',
          ]);
          await tapOn(page, '.dmna-corner-pick[data-pick="bl"]');
          assert.deepEqual((await cornerState(page, 31)).picks, [
            'tl',
            't',
            'tr',
          ]);
          await tapOn(page, '.dmna-corner-pick[data-pick="t"]');
          s = await cornerState(page, 31);
          assert.equal(s.picks.length, 9, 'the lone pick again: all');
          assert.equal(s.linked, true, 'on stays on over oval corners');
          await tapOn(page, '.dmna-corner-link');

          // Another note: picks and link start over.
          await selectNote(page, 32);
          await openRow(page, ['box', 'corners']);
          s = await cornerState(page, 32);
          assert.equal(s.picks.length, 9);
          assert.equal(s.linked, true);
          assert.equal(s.h, 0);
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-box-rotate',
    task: '6.19',
    title:
      'Box › Rotate: a slider drag turns the image only, release writes once (one ↶); ±1°, and the Angle field, where 0 takes the rotation out',
    run: () => {
      const previews = [];
      return withPage(
        {
          serverNotes: ROTATE_NOTES,
          api: {
            'POST /notes/preview.json': (route, req) => {
              const body = JSON.parse(req.postData()).note.body;
              previews.push(body);
              return route.fulfill({
                json: {sanitized_body: sanitizedBody(body)},
              });
            },
          },
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 41);
          await openRow(page, ['box', 'rotate']);
          const start = await rotateState(page, 41);
          assert.equal(start.slider, 10);
          assert.equal(start.field, '10');
          assert.notEqual(start.preview, 'none', 'drawn turned');
          const original = start.text;

          // Mid-drag: the image turns, the text and the server don't.
          let mid;
          await dragRange(page, '.dmna-rotate-slider', 0.9, async () => {
            mid = await rotateState(page, 41);
          });
          assert.equal(mid.text, original, 'no text while moving');
          assert.notEqual(mid.preview, start.preview, 'the image turns');
          assert.equal(mid.field, String(mid.slider), 'the field follows');
          assert.ok(mid.slider > 25, `moved to ${mid.slider}`);
          assert.equal(previews.length, 0, 'nothing asked while moving');

          let s = await rotateState(page, 41);
          assert.ok(
            s.text.includes(`transform: rotate(${s.slider}deg)`),
            s.text,
          );
          assert.equal(s.preview, mid.preview, 'released where it was');
          await page.waitForTimeout(700);
          assert.equal(previews.length, 1, 'one request after release');
          await tapOn(page, '#dmna-popover-undo');
          s = await rotateState(page, 41);
          assert.equal(s.text, original, 'one ↶ step');
          assert.equal(s.slider, 10);
          assert.equal(s.preview, start.preview);

          // ±1° from the exact angle.
          await tapOn(page, '.dmna-rotate-step[data-step="1"]');
          assert.match((await rotateState(page, 41)).text, /rotate\(11deg\)/);
          await tapOn(page, '.dmna-rotate-step[data-step="-1"]');
          await tapOn(page, '.dmna-rotate-step[data-step="-1"]');
          s = await rotateState(page, 41);
          assert.match(s.text, /rotate\(9deg\)/);
          assert.equal(s.field, '9');

          // The field: past the slider's range, then out of range.
          await typeAngle(page, '250');
          s = await rotateState(page, 41);
          assert.match(s.text, /rotate\(250deg\)/);
          assert.equal(s.slider, 180, 'the slider stops at its end');
          assert.equal(s.beyond, true, 'and says so');
          await typeAngle(page, '400');
          s = await rotateState(page, 41);
          assert.equal(s.toast, '⚠️ Angle must be from −360 to 360');
          assert.match(s.text, /rotate\(250deg\)/, 'nothing written');
          assert.equal(s.field, '250', 'the field shows the angle again');

          // 0 takes the rotation out.
          await typeAngle(page, '0');
          s = await rotateState(page, 41);
          assert.ok(!s.text.includes('rotate('), s.text);
          assert.equal(s.slider, 0);
          assert.equal(s.beyond, false);

          // Another note: from its own text.
          await selectNote(page, 42);
          await openRow(page, ['box', 'rotate']);
          s = await rotateState(page, 42);
          assert.equal(s.slider, 0);
          assert.equal(s.field, '0');
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-rotate-flip-fit',
    task: '6.32',
    title:
      'Box › Rotate: the slider reaches ±180°, the flips mirror the box but not the text (one ↶ each), a turn at the edge moves the note in, and there is no switch to leave it out',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 61,
              x: 400,
              y: 400,
              width: 500,
              height: 300,
              body: 'Mirror<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 2em 0 0 2em; transform: rotate(15deg); justify-content: flex-start;"></div>',
            },
            {
              id: 62,
              x: 1500,
              y: 1000,
              width: 490,
              height: 200,
              body: 'Edge<div class="note-box-attributes" style="transform: rotate(1deg);"></div>',
            },
          ],
        },
        async ({page, log, errors}) => {
          const row = () =>
            page.evaluate(() => {
              const pane = document.querySelector(
                '.dmna-embed-pane[data-row="rotate"]',
              );
              const box = pane.getBoundingClientRect();
              const r = sel => pane.querySelector(sel).getBoundingClientRect();
              const parts = [
                '.dmna-rotate-field',
                '.dmna-rotate-flip[data-axis="h"]',
                '.dmna-rotate-flip[data-axis="v"]',
                '.dmna-rotate-flip[data-axis="both"]',
              ].map(r);
              return {
                slider: pane.querySelector('.dmna-rotate-slider').max,
                inside: parts.every(
                  p =>
                    p.left >= box.left - 0.5 &&
                    p.right <= box.right + 0.5 &&
                    p.bottom <= box.bottom + 0.5 &&
                    p.width > 0,
                ),
                inOneLine: parts
                  .slice(0, 4)
                  // The flips are joined: each overlaps the last by 1px.
                  .every(
                    (p, i, a) => i === 0 || p.left >= a[i - 1].right - 1.5,
                  ),
                checkbox: pane.querySelector('input[type="checkbox"]') !== null,
              };
            });
          const note = id =>
            page.evaluate(id => {
              const preview = document.querySelector(
                `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
              );
              return {
                text: document.getElementById('dmna-popover-input').value,
                preview: getComputedStyle(preview).transform,
                radius: getComputedStyle(preview).borderTopRightRadius,
                outOfBounds: preview.classList.contains('out-of-bounds'),
                left: preview.getBoundingClientRect().left,
              };
            }, id);

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 61);
          await openRow(page, ['box', 'rotate']);
          let r = await row();
          assert.equal(r.slider, '180');
          assert.ok(r.inside, 'every control fits in the pane');
          assert.ok(r.inOneLine, 'the angle and the flips side by side');
          assert.equal(r.checkbox, false, 'no Move note to fit switch');
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/rotate-row.png`,
            });
          }

          const start = await note(61);
          await tapOn(page, '.dmna-rotate-flip[data-axis="h"]');
          let n = await note(61);
          assert.ok(n.text.startsWith('Mirror<'), 'the text stays as it is');
          assert.match(n.text, /border-radius: 0 2em 2em 0/);
          assert.match(n.text, /rotate\(-15deg\)/);
          assert.match(n.text, /justify-content: flex-end/);
          assert.notEqual(n.preview, start.preview, 'the image turns back');
          assert.notEqual(n.radius, start.radius, 'its corners swap');
          await tapOn(page, '#dmna-popover-undo');
          n = await note(61);
          assert.equal(n.text, start.text, 'one ↶ step');
          await tapOn(page, '.dmna-rotate-flip[data-axis="both"]');
          n = await note(61);
          assert.match(n.text, /rotate\(15deg\)/, 'a half turn keeps it');
          assert.match(n.text, /border-radius: 0 2em 2em 0/);
          await tapOn(page, '#dmna-popover-undo');

          // At the right edge: a turn moves it in, where Danbooru leaves it.
          await selectNote(page, 62);
          await openRow(page, ['box', 'rotate']);
          const edge = await note(62);
          await tapOn(page, '.dmna-rotate-step[data-step="1"]');
          n = await note(62);
          assert.match(n.text, /rotate\(2deg\)/);
          assert.ok(n.left < edge.left - 1, 'moved in');
          assert.equal(n.outOfBounds, false);
          await tapOn(page, '#dmna-popover-undo');
          n = await note(62);
          assert.equal(n.text, edge.text, 'one ↶ step');
          assert.ok(Math.abs(n.left - edge.left) < 1, 'and back at the edge');
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-rotate-snap-and-home',
    task: '6.32',
    title:
      'Box › Rotate: a dragged thumb catches at 90° and 0°, and a note the turn moved comes back when turned back; the font size slider catches at 200%',
    run: () =>
      withPage(
        {
          serverNotes: [
            // Tall, near the right edge: a turn needs it further left.
            {id: 71, x: 1750, y: 600, width: 200, height: 900, body: 'Tall'},
          ],
        },
        async ({page, log, errors}) => {
          const state = () =>
            page.evaluate(() => {
              const pane = document.querySelector(
                '.dmna-embed-pane[data-row="rotate"]',
              );
              const preview = document
                .querySelector(
                  '#dmna-embed-layer .dmna-embed-box[data-note-id="71"]',
                )
                .getBoundingClientRect();
              const box = document
                .querySelector('.dmna-note-box[data-note-id="71"]')
                .getBoundingClientRect();
              return {
                text: document.getElementById('dmna-popover-input').value,
                slider: pane.querySelector('.dmna-rotate-slider').value,
                field: pane.querySelector('.dmna-rotate-field').value,
                // Centers: a turn about the center keeps them.
                previewX: Math.round(preview.left + preview.width / 2),
                boxX: Math.round(box.left + box.width / 2),
              };
            });
          const SLIDER = '.dmna-rotate-slider';
          const at = degrees => (degrees + 180) / 360;

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 71);
          await openRow(page, ['box', 'rotate']);
          const start = await state();
          assert.equal(start.previewX, start.boxX);

          // Let go a few degrees past 90°: the thumb is on 90°, and
          // the image shows the note where the release puts it.
          let mid;
          await dragRange(page, SLIDER, at(92), async () => {
            mid = await state();
          });
          assert.equal(mid.slider, '90');
          assert.equal(mid.field, '90');
          assert.equal(mid.text, 'Tall', 'no text while moving');
          assert.ok(mid.previewX < start.previewX - 20, 'shown moved left');
          let s = await state();
          assert.match(s.text, /rotate\(90deg\)/);
          assert.equal(s.previewX, mid.previewX, 'released where it showed');
          assert.equal(s.boxX, s.previewX, 'the note moved with it');

          // Back to 0° (caught from −3°): the note is where it began.
          await dragRange(page, SLIDER, at(-3), async () => {
            mid = await state();
          });
          assert.equal(mid.slider, '0');
          assert.equal(mid.previewX, start.previewX, 'shown back home');
          s = await state();
          assert.equal(s.text, 'Tall');
          assert.equal(s.boxX, start.boxX, 'back home');
          assert.equal(s.previewX, start.previewX);

          // The font size slider: let go between 195 and 200%.
          await openRow(page, ['text', 'size']);
          await dragRange(
            page,
            measureLine('size', 'slider'),
            (197.5 - 50) / 250,
          );
          assert.equal(
            await page.inputValue(measureLine('size', 'field')),
            '200',
            'caught at 200%',
          );
          assert.match(
            await page.inputValue('#dmna-popover-input'),
            /font-size: 200%/,
          );
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-tab-motion',
    task: '6.32',
    title:
      'Tapping a tab or row name slides the marks to it and the row in from its side; the old row leaves and takes no taps; nothing moves under reduced motion',
    run: async () => {
      const note = {
        serverNotes: [
          {
            id: 82,
            x: 500,
            y: 600,
            width: 900,
            height: 400,
            body: 'Slide me<div class="note-box-attributes" style="background-color: #ffffff;"></div>',
          },
        ],
      };
      const read = page =>
        page.evaluate(() => {
          const p = document.getElementById('dmna-popover');
          const box = s => {
            const r = document.querySelector(s).getBoundingClientRect();
            return {x: r.left, w: r.width};
          };
          const pane = document.querySelector(
            `.dmna-embed-pane[data-row="${p.dataset.embedRow}"]`,
          );
          return {
            row: p.dataset.embedRow,
            tabThumb: box('.dmna-tab-thumb'),
            tabSel: box('.dmna-tab-btn[aria-selected="true"]'),
            rowThumb: box('.dmna-row-thumb'),
            rowSel: box('.dmna-row-tab[aria-selected="true"]'),
            tabBg: getComputedStyle(document.querySelector('.dmna-tab-thumb'))
              .backgroundColor,
            paneX: pane?.getBoundingClientRect().left,
            leaving: [...p.querySelectorAll('.dmna-leaving')].map(
              e => e.dataset.row || e.id,
            ),
            moving: document
              .getAnimations()
              .filter(a => p.contains(a.effect?.target)).length,
          };
        });
      const near = (a, b, what) =>
        assert.ok(Math.abs(a - b) < 0.5, `${what}: ${a} vs ${b}`);
      const under = (s, what) => {
        near(s.tabThumb.x, s.tabSel.x, `${what} tab mark x`);
        near(s.tabThumb.w, s.tabSel.w, `${what} tab mark width`);
        near(s.rowThumb.x, s.rowSel.x, `${what} row mark x`);
        near(s.rowThumb.w, s.rowSel.w, `${what} row mark width`);
      };

      await withPage(note, async ({page, errors}) => {
        await gotoPost(page);
        await tapArcItem(page, 'embed');
        await page.waitForTimeout(300);
        await selectNote(page, 82);
        await openRow(page, ['box', 'color']);
        const start = await read(page);
        under(start, 'open');
        assert.equal(start.tabBg, 'rgb(255, 152, 0)');
        const restX = start.paneX;

        // A later row comes in from the right; the one left slides
        // out under it and takes no taps.
        await tapOn(page, '.dmna-row-tab[data-row="rotate"]');
        await page.waitForTimeout(40);
        const mid = await read(page);
        assert.equal(mid.row, 'rotate');
        assert.deepEqual(mid.leaving, ['color']);
        assert.ok(mid.moving > 0, 'moving');
        assert.ok(
          mid.rowThumb.x < mid.rowSel.x - 1,
          `row mark on its way (${mid.rowThumb.x} < ${mid.rowSel.x})`,
        );
        assert.ok(mid.paneX > restX + 1, `from the right (${mid.paneX})`);
        assert.equal(
          await page.evaluate(
            () =>
              getComputedStyle(
                document.querySelector('.dmna-embed-pane[data-row="color"]'),
              ).pointerEvents,
          ),
          'none',
        );
        await settleMotion(page);
        const end = await read(page);
        under(end, 'rotate');
        assert.deepEqual(end.leaving, []);
        near(end.paneX, restX, 'pane back in place');

        // An earlier row comes in from the left.
        await tapOn(page, '.dmna-row-tab[data-row="corners"]');
        await page.waitForTimeout(40);
        assert.ok((await read(page)).paneX < restX - 1, 'from the left');
        await settleMotion(page);

        // A row keeps its layout while it leaves: its controls must
        // not restack on the way out.
        const layoutOf = row =>
          page.evaluate(r => {
            const pane = document.querySelector(
              `.dmna-embed-pane[data-row="${r}"]`,
            );
            const at = pane.getBoundingClientRect();
            const cs = getComputedStyle(pane);
            return {
              display: cs.display,
              direction: cs.flexDirection,
              kids: [...pane.children].map(el => {
                const k = el.getBoundingClientRect();
                return [
                  Math.round(k.left - at.left),
                  Math.round(k.top - at.top),
                  Math.round(k.width),
                  Math.round(k.height),
                ];
              }),
            };
          }, row);
        const cornersAtRest = await layoutOf('corners');
        assert.notEqual(cornersAtRest.display, 'block');

        // Box → Text: the orange mark slides over, the text row comes
        // in from the right, and the marks end under the picked names.
        await tapOn(page, '.dmna-tab-btn[data-tab="text"]');
        await page.waitForTimeout(40);
        assert.deepEqual(await layoutOf('corners'), cornersAtRest);
        const t = await read(page);
        assert.ok(
          t.tabThumb.x < t.tabSel.x - 1,
          `tab mark on its way (${t.tabThumb.x} < ${t.tabSel.x})`,
        );
        assert.deepEqual(t.leaving, ['corners']);
        await settleMotion(page);
        const t2 = await read(page);
        under(t2, 'text');
        assert.deepEqual(t2.leaving, []);
        assert.equal(
          await page.evaluate(
            () =>
              getComputedStyle(document.getElementById('dmna-popover-input'))
                .display,
          ),
          'block',
        );

        for (const [from, to] of [
          ['size', 'shadow'],
          ['shadow', 'size'],
          ['shape', 'align'],
          ['align', 'shape'],
        ]) {
          await tapOn(page, `.dmna-row-tab[data-row="${from}"]`);
          await settleMotion(page);
          const atRest = await layoutOf(from);
          await tapOn(page, `.dmna-row-tab[data-row="${to}"]`);
          await page.waitForTimeout(40);
          assert.deepEqual((await read(page)).leaving, [from]);
          assert.deepEqual(await layoutOf(from), atRest, `${from} leaving`);
          await settleMotion(page);
        }

        // Rows switched faster than they slide end in the right place.
        for (const row of ['size', 'font', 'shadow', 'text', 'size']) {
          await tapOn(page, `.dmna-row-tab[data-row="${row}"]`);
          await page.waitForTimeout(30);
        }
        await settleMotion(page);
        const fast = await read(page);
        assert.equal(fast.row, 'size');
        assert.deepEqual(fast.leaving, []);
        under(fast, 'after fast taps');
        near(fast.paneX, restX, 'size pane in place');
        assert.equal(
          await page.evaluate(
            () =>
              getComputedStyle(document.getElementById('dmna-popover-input'))
                .display,
          ),
          'none',
        );
        assert.deepEqual(errors, []);
      });

      await withPage(
        {...note, contextOptions: {reducedMotion: 'reduce'}},
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 82);
          await openRow(page, ['box', 'color']);
          await tapOn(page, '.dmna-row-tab[data-row="rotate"]');
          const s = await read(page);
          assert.equal(s.moving, 0);
          assert.deepEqual(s.leaving, []);
          under(s, 'reduced motion');
          await tapOn(page, '.dmna-tab-btn[data-tab="text"]');
          const s2 = await read(page);
          assert.equal(s2.moving, 0);
          under(s2, 'reduced motion, text');
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-text-mirror',
    task: '6.32',
    title:
      'Text › Font › Mirror turns the letters over on the image at once and in the answered HTML, one ↶ each; a Rotate flip that would change nothing is dimmed and says why',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 81,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: 'Mirror me<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 1em;"></div>',
            },
          ],
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, log, errors}) => {
          const state = () =>
            page.evaluate(() => {
              const inner = document.querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="81"] .note-box-inner-border',
              );
              const wrapper = inner.querySelector(':scope > div[style]');
              const pane = document.querySelector(
                '.dmna-embed-pane[data-row="shape"]',
              );
              const edge = pane.getBoundingClientRect();
              const note = pane.querySelector('.dmna-mirror-note');
              return {
                text: document.getElementById('dmna-popover-input').value,
                inner: getComputedStyle(inner).transform,
                wrapper:
                  wrapper && !wrapper.classList.contains('note-box-attributes')
                    ? getComputedStyle(wrapper).transform
                    : null,
                lit: [...pane.querySelectorAll('.dmna-mirror-btn.is-on')].map(
                  b => b.dataset.flip,
                ),
                fits:
                  note.getBoundingClientRect().bottom <= edge.bottom + 0.5 &&
                  [...pane.querySelectorAll('.dmna-mirror-btn')].every(
                    b => b.getBoundingClientRect().right <= edge.right + 0.5,
                  ),
              };
            });
          const H = 'matrix(-1, 0, 0, 1, 0, 0)';
          const BOTH = 'matrix(-1, 0, 0, -1, 0, 0)';

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 81);

          // The box is the same every way: its flips are dimmed, and a
          // press says why instead of doing nothing.
          await openRow(page, ['box', 'rotate']);
          const flips = () =>
            page.evaluate(() =>
              [...document.querySelectorAll('.dmna-rotate-flip')].map(b => [
                b.classList.contains('is-same'),
                Number(getComputedStyle(b).opacity),
              ]),
            );
          for (const [same, opacity] of await flips()) {
            assert.equal(same, true);
            assert.ok(opacity < 0.6, `dimmed (${opacity})`);
          }
          await tapOn(page, '.dmna-rotate-flip[data-axis="h"]');
          assert.match(
            await page.textContent('.dmna-toast-msg'),
            /Nothing to flip/,
          );
          await tapOn(page, '.dmna-rotate-step[data-step="1"]');
          assert.deepEqual(
            (await flips()).map(f => f[0]),
            [false, false, true],
            'turned: only both ways still changes nothing',
          );
          await tapOn(page, '#dmna-popover-undo');

          await openRow(page, ['text', 'shape']);
          let s = await state();
          assert.deepEqual(s.lit, []);
          assert.equal(s.inner, 'none');
          assert.ok(s.fits, 'the row fits its pane');
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/mirror-off.png`,
            });
          }

          // At once, before the server has answered: on the inner border.
          await tapOn(page, '.dmna-mirror-btn[data-flip="h"]');
          s = await state();
          assert.match(
            s.text,
            /^<div style="transform: scaleX\(-1\)">Mirror me<\/div>/,
          );
          assert.deepEqual(s.lit, ['h']);
          assert.equal(s.inner, H, 'mirrored at once');
          // Answered: the HTML's own div carries it, nothing doubled.
          await page.waitForFunction(() => {
            const w = document.querySelector(
              '#dmna-embed-layer .dmna-embed-box[data-note-id="81"] .note-box-inner-border > div[style*="scaleX"]',
            );
            return !!w;
          });
          s = await state();
          assert.equal(s.wrapper, H);
          assert.equal(s.inner, 'none', 'not mirrored twice');
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/mirror-h.png`,
            });
          }

          await tapOn(page, '.dmna-mirror-btn[data-flip="both"]');
          s = await state();
          assert.deepEqual(s.lit, ['both']);
          assert.equal(s.inner, BOTH);
          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.deepEqual(s.lit, ['h'], 'one ↶ step');
          await tapOn(page, '.dmna-mirror-btn[data-flip="h"]');
          s = await state();
          assert.deepEqual(s.lit, []);
          assert.ok(s.text.startsWith('Mirror me<'), 'the div is gone again');
          assert.equal(s.inner, 'none');
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-text-soften',
    task: '7.16',
    title:
      'Text › Font › Soften blurs the letters by image pixels: shown while dragging, written on release in em, the same on the image after a size change, one ↶; it sits under the fonts inside the pane',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 82,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: 'Soft me<div class="note-box-attributes" style="background-color: #ffffff;"></div>',
            },
          ],
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, log, errors}) => {
          // The blur the text is drawn with, in on-screen px, and one
          // pixel of the original image on screen.
          const state = () =>
            page.evaluate(() => {
              const box = document.querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="82"]',
              );
              const inner = box.querySelector('.note-box-inner-border');
              const blurOf = el => {
                const m = /blur\(([\d.]+)px\)/.exec(
                  getComputedStyle(el).filter,
                );
                return m ? Number(m[1]) : 0;
              };
              let blur = blurOf(inner);
              for (const el of inner.querySelectorAll('*')) {
                blur += blurOf(el);
              }
              const pane = document.querySelector(
                '.dmna-embed-pane[data-row="font"]',
              );
              const edge = pane.getBoundingClientRect();
              const slider = pane.querySelector('.dmna-soften-slider');
              const sr = slider.getBoundingClientRect();
              const fonts = pane
                .querySelector('.dmna-font-strip')
                .getBoundingClientRect();
              const image = document.getElementById('image');
              return {
                text: document.getElementById('dmna-popover-input').value,
                blur,
                // The page shows the sample; the original is 2000 wide.
                pixel: image.getBoundingClientRect().width / 2000,
                note: pane.querySelector('.dmna-soften-note').textContent,
                value: Number(slider.value),
                fits:
                  sr.bottom <= edge.bottom + 0.5 &&
                  sr.right <= edge.right + 0.5 &&
                  sr.top >= fonts.bottom,
                height: Math.round(sr.height),
              };
            });

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 82);
          await openRow(page, ['text', 'font']);
          let s = await state();
          assert.equal(s.note, 'off');
          assert.equal(s.blur, 0);
          assert.ok(s.fits, 'Soften fits the pane under the fonts');
          assert.equal(s.height, 44);
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/soften-off.png`,
            });
          }

          // While the thumb moves only the image changes.
          let during = null;
          await dragRange(page, '.dmna-soften-slider', 0.5, async () => {
            during = await state();
          });
          assert.equal(
            during.text.startsWith('Soft me<'),
            true,
            'not written yet',
          );
          assert.equal(during.note, '1 px');
          assert.ok(
            Math.abs(during.blur - during.pixel) < 0.02,
            `previewed at 1 image px (${during.blur} vs ${during.pixel})`,
          );
          s = await state();
          assert.match(
            s.text,
            /^<div style="filter: blur\(0\.0304em\)">Soft me<\/div>/,
          );
          assert.equal(s.note, '1 px');
          assert.ok(
            Math.abs(s.blur - s.pixel) < 0.02,
            `drawn at 1 image px (${s.blur} vs ${s.pixel})`,
          );
          // Answered: drawn once, from the HTML's own div.
          await page.waitForFunction(() =>
            document.querySelector(
              '#dmna-embed-layer .dmna-embed-box[data-note-id="82"] .note-box-inner-border > div[style*="blur"]',
            ),
          );
          s = await state();
          assert.ok(Math.abs(s.blur - s.pixel) < 0.02, 'not blurred twice');
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/soften-1px.png`,
            });
          }

          // A bigger font keeps the blur the same on the image.
          await openRow(page, ['text', 'size']);
          await page.fill(measureLine('size', 'field'), '200');
          await page.press(measureLine('size', 'field'), 'Enter');
          await openRow(page, ['text', 'font']);
          s = await state();
          assert.match(s.text, /font-size: 200%/);
          assert.match(s.text, /filter: blur\(0\.0152em\)/);
          assert.equal(s.note, '1 px');
          assert.ok(
            Math.abs(s.blur - s.pixel) < 0.02,
            `still 1 image px at 200% (${s.blur} vs ${s.pixel})`,
          );

          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.doesNotMatch(s.text, /font-size/);
          assert.match(s.text, /filter: blur\(0\.0304em\)/);
          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.ok(s.text.startsWith('Soft me<'), 'one ↶ step per write');
          assert.equal(s.note, 'off');
          assert.equal(s.blur, 0);
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-box-edge',
    task: '7.17',
    title:
      'Box › Color › Edge gives the box a soft edge in its color: shown on the box while dragging, written on release as an element over the box (not turned twice), following the box color, one ↶ each',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 83,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: 'Cover me<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 1em;"></div>',
            },
          ],
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, log, errors}) => {
          const state = () =>
            page.evaluate(() => {
              const box = document.querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="83"]',
              );
              const edge = box.querySelector(
                '.note-box-inner-border > div[style*="z-index"]',
              );
              const rect = el => {
                const r = el.getBoundingClientRect();
                return [r.left, r.top, r.right, r.bottom];
              };
              // The box's padding box: its 1 px border is outside the note.
              const b = rect(box).map((v, i) => (i < 2 ? v + 1 : v - 1));
              return {
                text: document.getElementById('dmna-popover-input').value,
                boxShadow: getComputedStyle(box).boxShadow,
                edge: edge
                  ? {
                      shown: getComputedStyle(edge).display !== 'none',
                      shadow: getComputedStyle(edge).boxShadow,
                      zIndex: getComputedStyle(edge).zIndex,
                      off: Math.max(
                        ...rect(edge).map((v, i) => Math.abs(v - b[i])),
                      ),
                    }
                  : null,
                note: document.querySelector('.dmna-edge-note').textContent,
              };
            });

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 83);
          await openRow(page, ['box', 'color']);
          // Two colors and the default: it still ends the strip.
          const gap = await page.evaluate(() => {
            const pane = document.querySelector(
              '.dmna-embed-pane[data-row="color"]',
            );
            return (
              pane.getBoundingClientRect().right -
              pane
                .querySelector('.dmna-box-swatch-default')
                .getBoundingClientRect().right
            );
          });
          assert.ok(gap < 8, `the default ends the strip (${gap})`);
          let s = await state();
          assert.equal(s.note, 'off');
          assert.equal(s.boxShadow, 'none');
          assert.equal(s.edge, null);

          // While the thumb moves, the box itself shows it.
          let during = null;
          await dragRange(page, '.dmna-edge-slider', 1 / 3, async () => {
            during = await state();
          });
          assert.equal(during.note, '1 px');
          assert.match(during.boxShadow, /rgb\(255, 255, 255\)/);
          assert.equal(
            during.text.includes('z-index'),
            false,
            'not written yet',
          );
          s = await state();
          assert.match(
            s.text,
            /style="background-color: #ffffff; border-radius: 1em;"><\/div><div style="position: absolute; inset: 0; z-index: -1; border-radius: 1em; box-shadow: 0 0 0\.0202em 0\.0101em #ffffff"><\/div>$/,
          );
          assert.equal(s.note, '1 px');
          // Answered: the element over the box draws it, the box none.
          await page.waitForFunction(() => {
            const box = document.querySelector(
              '#dmna-embed-layer .dmna-embed-box[data-note-id="83"]',
            );
            return (
              getComputedStyle(box).boxShadow === 'none' &&
              box.querySelector(
                '.note-box-inner-border > div[style*="z-index"]',
              )
            );
          });
          s = await state();
          assert.ok(s.edge.shown);
          assert.equal(s.edge.zIndex, '-1');
          assert.match(s.edge.shadow, /rgb\(255, 255, 255\)/);
          assert.ok(s.edge.off < 1, `over the box (${s.edge.off})`);
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/edge-1px.png`,
            });
          }

          // The box color: the edge follows, one ↶ for both.
          await tapOn(page, '.dmna-box-swatch[data-color="#000000"]');
          s = await state();
          assert.match(s.text, /box-shadow: 0 0 0\.0202em 0\.0101em #000000"/);
          assert.match(s.boxShadow, /rgb\(0, 0, 0\)/, 'shown at once');
          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.match(s.text, /box-shadow: 0 0 0\.0202em 0\.0101em #ffffff"/);

          // Turned: the element turns with the box, not twice.
          await openRow(page, ['box', 'rotate']);
          await page.fill('.dmna-rotate-field', '10');
          await page.press('.dmna-rotate-field', 'Enter');
          await page.waitForFunction(() =>
            document
              .querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="83"] .note-box-inner-border > div[style*="z-index"]',
              )
              ?.closest('.dmna-embed-box')
              .querySelector('.note-box-attributes')
              ?.getAttribute('style')
              .includes('rotate(10deg)'),
          );
          s = await state();
          assert.ok(s.edge.off < 1.5, `turned with the box (${s.edge.off})`);
          await openRow(page, ['box', 'color']);
          await tapOn(page, '#dmna-popover-undo');
          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.ok(s.text.endsWith('1em;"></div>'), 'one ↶ for the edge');
          assert.equal(s.note, 'off');
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-box-gradient',
    task: '7.19',
    title:
      'Box › Color › Gradient: the switch writes a gradient element over the box and its border, the swatches and HEX change the picked color (the first is the box color), the pad picks a direction, all inside the popover at 320 px, one ↶ each',
    run: () =>
      withPage(
        {
          contextOptions: {viewport: {width: 320, height: 800}},
          serverNotes: [
            {
              id: 84,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: 'Fade<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 1em;"></div>',
            },
          ],
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, log, errors}) => {
          const ORIGINAL =
            'Fade<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 1em;"></div>';
          const text = () => page.inputValue('#dmna-popover-input');
          const layout = () =>
            page.evaluate(() => {
              const pop = document
                .getElementById('dmna-popover')
                .getBoundingClientRect();
              const pane = document.querySelector(
                '.dmna-embed-pane[data-row="color"]',
              );
              const p = pane.getBoundingClientRect();
              const inside = el => {
                const r = el.getBoundingClientRect();
                return (
                  r.width > 0 &&
                  r.left >= p.left - 0.5 &&
                  r.right <= p.right + 0.5 &&
                  r.top >= p.top - 0.5 &&
                  r.bottom <= p.bottom + 0.5 &&
                  r.right <= pop.right
                );
              };
              const shown = sel => {
                const el = pane.querySelector(sel);
                return !!el && el.getClientRects().length > 0;
              };
              const pad = pane.querySelector('.dmna-gradient-pad');
              return {
                edge: shown('.dmna-edge-slider'),
                stops: shown('.dmna-gradient-stops'),
                controls: [
                  ...pane.querySelectorAll(
                    '.dmna-gradient-toggle, .dmna-gradient-stops > button',
                  ),
                ]
                  .filter(b => b.getClientRects().length > 0)
                  .every(inside),
                pad: pad.hidden
                  ? null
                  : [pad, ...pad.querySelectorAll('button')].every(inside),
              };
            });
          const drawn = () =>
            page.evaluate(() => {
              const box = document.querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="84"]',
              );
              const el = box.querySelector(
                '.note-box-inner-border > div[style*="background-image"]',
              );
              const r = x => {
                const b = x.getBoundingClientRect();
                return [b.left, b.top, b.right, b.bottom];
              };
              return {
                box: getComputedStyle(box).backgroundImage,
                element:
                  el && getComputedStyle(el).display !== 'none'
                    ? {
                        image: getComputedStyle(el).backgroundImage,
                        zIndex: getComputedStyle(el).zIndex,
                        // Over the box with its 1 px border.
                        off: Math.max(
                          ...r(el).map((v, i) => Math.abs(v - r(box)[i])),
                        ),
                      }
                    : null,
              };
            });

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 84);
          await openRow(page, ['box', 'color']);
          let l = await layout();
          assert.equal(l.edge, true, 'the Edge slider while off');
          assert.equal(l.stops, false);
          assert.ok(l.controls, 'the switch inside the pane');

          // On: white to a darker gray, downward; the second color picked.
          await tapOn(page, '.dmna-gradient-toggle');
          assert.equal(
            await text(),
            `${ORIGINAL}<div style="position: absolute; inset: -1px; z-index: -1; border-radius: 1em; background-image: linear-gradient(to bottom, #ffffff, #a6a6a6)"></div>`,
          );
          l = await layout();
          assert.equal(l.edge, false, 'no Edge with a gradient');
          assert.equal(l.stops, true);
          assert.ok(l.controls, 'the colors, direction and swap fit');
          assert.equal(await page.inputValue('.dmna-box-color-hex'), '#a6a6a6');
          await page.waitForFunction(() => {
            const box = document.querySelector(
              '#dmna-embed-layer .dmna-embed-box[data-note-id="84"]',
            );
            return (
              getComputedStyle(box).backgroundImage === 'none' &&
              box.querySelector(
                '.note-box-inner-border > div[style*="background-image"]',
              )
            );
          });
          let d = await drawn();
          assert.match(
            d.element.image,
            /^linear-gradient\(rgb\(255, 255, 255\), rgb\(166, 166, 166\)\)$/,
          );
          assert.equal(d.element.zIndex, '-1');
          assert.ok(
            d.element.off < 1,
            `over box and border (${d.element.off})`,
          );

          // A swatch: the second color. HEX on the first: the box color too.
          await tapOn(page, '.dmna-box-swatch[data-color="#000000"]');
          assert.match(await text(), /, #ffffff, #000000\)"><\/div>$/);
          await tapOn(page, '.dmna-gradient-stop[data-stop="from"]');
          await page.fill('.dmna-box-color-hex', 'ff0000');
          await page.press('.dmna-box-color-hex', 'Enter');
          assert.match(
            await text(),
            /style="background-color: #ff0000; border-radius: 1em;?"><\/div><div [^>]*, #ff0000, #000000\)"><\/div>$/,
          );

          // The pad: over the row, a corner picks and closes it.
          await tapOn(page, '.dmna-gradient-dir');
          l = await layout();
          assert.equal(l.pad, true, 'the pad inside the pane');
          await tapOn(page, '.dmna-gradient-cell[data-h="1"][data-v="1"]');
          assert.match(
            await text(),
            /linear-gradient\(to bottom right, #ff0000, #000000\)"><\/div>$/,
          );
          assert.equal((await layout()).pad, null, 'closed');
          await page.waitForFunction(() =>
            document
              .querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="84"] .note-box-inner-border > div[style*="background-image"]',
              )
              ?.getAttribute('style')
              .includes('to right bottom'),
          );
          d = await drawn();
          assert.match(d.element.image, /^linear-gradient\(to right bottom, /);
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/gradient.png`,
            });
          }

          // One ↶ each: direction, HEX, swatch, switch.
          for (let i = 0; i < 4; i++) {
            await tapOn(page, '#dmna-popover-undo');
          }
          assert.equal(await text(), ORIGINAL);
          l = await layout();
          assert.equal(l.edge, true, 'the Edge slider back');
          d = await drawn();
          assert.equal(d.element, null);
          assert.equal(d.box, 'none');
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'font-strip-mouse',
    task: '7.10',
    title:
      'Text › Font with a mouse: the wheel and a press-and-drag scroll the strip, the drag presses no font, a plain click still does',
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
            {
              id: 83,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: 'Font me<div class="note-box-attributes" style="background-color: #ffffff;"></div>',
            },
          ],
        },
        async ({page, errors}) => {
          const STRIP = '.dmna-embed-pane[data-row="font"] .dmna-font-strip';
          const click = async selector => {
            const c = await center(page, selector);
            await page.mouse.click(c.x, c.y);
          };
          const read = () =>
            page.evaluate(strip => {
              const s = document.querySelector(strip);
              return {
                left: s.scrollLeft,
                room: s.scrollWidth - s.clientWidth,
                page: [window.scrollX, window.scrollY],
                text: document.getElementById('dmna-popover-input').value,
              };
            }, STRIP);

          await gotoPost(page);
          await click('#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click('.dmna-menu-item[data-action="embed"]');
          await page.waitForTimeout(300);
          await click('.dmna-note-box[data-note-id="83"]');
          await page.waitForSelector('#dmna-popover.show');
          await click('.dmna-tab-btn[data-tab="text"]');
          await settleMotion(page);
          await click('.dmna-row-tab[data-row="font"]');
          await settleMotion(page);
          const start = await read();
          assert.ok(start.room > 100, `the strip overflows (${start.room})`);

          // The wheel: sideways, the page stays.
          const r = await page.locator(STRIP).boundingBox();
          await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
          await page.mouse.wheel(0, 100);
          await page.waitForTimeout(150);
          let now = await read();
          assert.equal(now.left, 100, 'the wheel scrolled the strip');
          assert.deepEqual(now.page, start.page, 'the page stayed');
          await page.mouse.wheel(0, -100);
          await page.waitForTimeout(150);
          assert.equal((await read()).left, 0, 'and back');

          // A drag from a button: pulls the strip, presses nothing.
          const from = await center(
            page,
            `${STRIP} .dmna-font-pick[data-value="narrow"]`,
          );
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(from.x - 150, from.y, {steps: 8});
          assert.equal(
            await page.locator(`${STRIP}.is-drag-scrolling`).count(),
            1,
          );
          await page.mouse.up();
          await page.waitForTimeout(150);
          now = await read();
          assert.ok(
            Math.abs(now.left - 150) <= 1,
            `the drag scrolled the strip (${now.left})`,
          );
          assert.equal(now.text, start.text, 'no font written');
          assert.equal(
            await page.locator(`${STRIP}.is-drag-scrolling`).count(),
            0,
          );

          // A plain click right after still picks a font.
          await click(`${STRIP} .dmna-font-pick[data-value="mono"]`);
          await page.waitForTimeout(150);
          assert.match((await read()).text, /font-family: mono/);
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'color-strip-mouse',
    task: '7.17',
    title:
      'Box › Color with a mouse: the wheel and a press-and-drag scroll the swatch strip, the drag picks no color, a plain click still does',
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
            {id: 7, x: 500, y: 600, width: 900, height: 400, body: 'Hi'},
            ...Array.from({length: 12}, (_, i) => ({
              id: 20 + i,
              x: 100 + (i % 6) * 300,
              y: 1400 + Math.floor(i / 6) * 300,
              width: 200,
              height: 100,
              body: `x${BOX(`#${(0x203040 + i * 0x0a0a0a).toString(16)}`)}`,
            })),
          ],
        },
        async ({page, errors}) => {
          const STRIP =
            '.dmna-embed-pane[data-row="color"] .dmna-box-swatch-row';
          const click = async selector => {
            const c = await center(page, selector);
            await page.mouse.click(c.x, c.y);
          };
          const read = () =>
            page.evaluate(strip => {
              const s = document.querySelector(strip);
              return {
                left: s.scrollLeft,
                room: s.scrollWidth - s.clientWidth,
                page: [window.scrollX, window.scrollY],
                text: document.getElementById('dmna-popover-input').value,
              };
            }, STRIP);

          await gotoPost(page);
          await click('#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click('.dmna-menu-item[data-action="embed"]');
          await page.waitForTimeout(300);
          await click('.dmna-note-box[data-note-id="7"]');
          await page.waitForSelector('#dmna-popover.show');
          await click('.dmna-tab-btn[data-tab="box"]');
          await settleMotion(page);
          await click('.dmna-row-tab[data-row="color"]');
          await settleMotion(page);
          const start = await read();
          assert.ok(start.room > 100, `the strip overflows (${start.room})`);

          // The wheel: sideways, the page stays.
          const r = await page.locator(STRIP).boundingBox();
          await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
          await page.mouse.wheel(0, 100);
          await page.waitForTimeout(150);
          let now = await read();
          assert.equal(now.left, 100, 'the wheel scrolled the strip');
          assert.deepEqual(now.page, start.page, 'the page stayed');
          await page.mouse.wheel(0, -100);
          await page.waitForTimeout(150);
          assert.equal((await read()).left, 0, 'and back');

          // A drag from a swatch: pulls the strip, picks nothing.
          const from = await center(
            page,
            `${STRIP} .dmna-box-swatch:nth-child(5)`,
          );
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(from.x - 120, from.y, {steps: 8});
          assert.equal(
            await page.locator(`${STRIP}.is-drag-scrolling`).count(),
            1,
          );
          await page.mouse.up();
          await page.waitForTimeout(150);
          now = await read();
          assert.ok(
            Math.abs(now.left - 120) <= 1,
            `the drag scrolled the strip (${now.left})`,
          );
          assert.equal(now.text, start.text, 'no color written');

          // A plain click right after still picks a color: one the
          // drag left in view.
          const pick = `${STRIP} .dmna-box-swatch:nth-child(6)`;
          const color = await page.locator(pick).getAttribute('data-color');
          await click(pick);
          await page.waitForTimeout(150);
          assert.ok(
            (await read()).text.includes(`background-color: ${color}`),
            `picked ${color}`,
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'preset-slots-mouse',
    task: '7.10',
    title:
      'Box › Presets with a mouse: the wheel and a press-and-drag scroll the slot line; a drag neither applies a look nor asks to delete one',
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
            {
              id: 84,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: 'Look<div class="note-box-attributes" style="background-color: #ffffff;"></div>',
            },
          ],
        },
        async ({page, errors}) => {
          const LINE =
            '.dmna-embed-pane[data-row="presets"] .dmna-preset-slots';
          const click = async selector => {
            const c = await center(page, selector);
            await page.mouse.click(c.x, c.y);
          };
          const read = () =>
            page.evaluate(line => {
              const s = document.querySelector(line);
              return {
                left: s.scrollLeft,
                room: s.scrollWidth - s.clientWidth,
                page: [window.scrollX, window.scrollY],
                text: document.getElementById('dmna-popover-input').value,
                prompt: /Delete Look/.test(
                  document.querySelector('.dmna-toast-msg')?.textContent ?? '',
                ),
              };
            }, LINE);

          // Four saved looks: eight slots, more than the line shows.
          await gotoPost(page);
          await page.evaluate(() => {
            const saved = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'].map(
              backgroundColor => ({backgroundColor}),
            );
            localStorage.setItem(
              'dmna_embed_presets',
              JSON.stringify({recent: null, saved}),
            );
          });
          await page.reload();
          await page.waitForSelector('#dmna-float-btn');
          await click('#dmna-float-btn');
          await page.waitForSelector('#dmna-menu.open');
          await page.waitForTimeout(350);
          await click('.dmna-menu-item[data-action="embed"]');
          await page.waitForTimeout(300);
          await click('.dmna-note-box[data-note-id="84"]');
          await page.waitForSelector('#dmna-popover.show');
          await click('.dmna-row-tab[data-row="presets"]');
          await settleMotion(page);
          const start = await read();
          assert.ok(start.room > 50, `the line overflows (${start.room})`);

          const r = await page.locator(LINE).boundingBox();
          await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
          await page.mouse.wheel(0, 100);
          await page.waitForTimeout(150);
          let now = await read();
          assert.equal(now.left, Math.min(100, start.room), 'the wheel');
          assert.deepEqual(now.page, start.page, 'the page stayed');
          await page.mouse.wheel(0, 500);
          await page.waitForTimeout(150);
          assert.equal((await read()).left, start.room, 'to the end');

          // A slow drag from a saved slot, held past the delete hold.
          const from = await center(page, `${LINE} [data-slot="s3"]`);
          await page.mouse.move(from.x, from.y);
          await page.mouse.down();
          await page.mouse.move(from.x + 7, from.y);
          await page.waitForTimeout(700);
          await page.mouse.move(from.x + 60, from.y, {steps: 6});
          await page.mouse.up();
          await page.waitForTimeout(150);
          now = await read();
          assert.ok(
            Math.abs(now.left - (start.room - 60)) <= 1,
            `the drag scrolled the line (${now.left})`,
          );
          assert.equal(now.text, start.text, 'no look applied');
          assert.equal(now.prompt, false, 'no delete prompt');

          // A plain click right after still applies a look.
          await click(`${LINE} [data-slot="s2"]`);
          await page.waitForTimeout(150);
          assert.match((await read()).text, /#0000ff/);
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-text-font',
    task: '7.3',
    title:
      'Text › Font: a sideways swipe scrolls the font strip, not the page; a tap writes the whole-note font and asks the server at once; ↶ takes it back',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 82,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: 'Font me<div class="note-box-attributes" style="background-color: #ffffff;"></div>',
            },
          ],
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, log, errors}) => {
          const STRIP = '.dmna-embed-pane[data-row="font"] .dmna-font-strip';
          const state = () =>
            page.evaluate(strip => {
              const s = document.querySelector(strip);
              const pop = document
                .getElementById('dmna-popover')
                .getBoundingClientRect();
              const inner = document.querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="82"] .note-box-inner-border',
              );
              return {
                text: document.getElementById('dmna-popover-input').value,
                lit: [...s.querySelectorAll('.dmna-font-pick.is-on')].map(
                  b => b.dataset.value,
                ),
                picks: s.querySelectorAll('.dmna-font-pick').length,
                strip: s.scrollLeft,
                page: [window.scrollX, window.scrollY],
                popover: [Math.round(pop.left), Math.round(pop.top)],
                drawn: inner.querySelector(':scope > div[style*="font-family"]')
                  ?.style.fontFamily,
              };
            }, STRIP);

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 82);
          await openRow(page, ['text', 'font']);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(150);
          const before = await state();
          assert.equal(before.picks, 13);
          assert.deepEqual(before.lit, ['']);

          // Sideways: the strip scrolls; the page and popover stay.
          const r = await page.locator(STRIP).boundingBox();
          await touchDrag(
            page,
            {x: r.x + r.width * 0.8, y: r.y + r.height / 2},
            {x: -160, y: 0},
          );
          await page.waitForTimeout(300);
          let s = await state();
          assert.ok(s.strip > 40, `the strip scrolled (${s.strip})`);
          assert.deepEqual(s.page, before.page, 'the page stayed');
          assert.deepEqual(s.popover, before.popover, 'the popover stayed');
          // Up and down on the strip: nothing moves the page either.
          await touchDrag(
            page,
            {x: r.x + r.width * 0.5, y: r.y + r.height / 2},
            {x: 0, y: -100},
          );
          await page.waitForTimeout(300);
          assert.deepEqual((await state()).page, before.page, 'no page pan');

          const asked = () =>
            log.filter(q => q.path.startsWith('/notes/preview')).length;
          const n = asked();
          await page.evaluate(strip => {
            document
              .querySelector(`${strip} .dmna-font-pick[data-value="mono"]`)
              .scrollIntoView({block: 'nearest', inline: 'center'});
          }, STRIP);
          await tapOn(page, `${STRIP} .dmna-font-pick[data-value="mono"]`);
          s = await state();
          assert.match(
            s.text,
            /^<div style="font-family: mono">Font me<\/div>/,
          );
          assert.deepEqual(s.lit, ['mono']);
          await page.waitForFunction(
            () =>
              !!document.querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="82"] .note-box-inner-border > div[style*="font-family"]',
              ),
          );
          assert.ok(asked() > n, 'asked the server at once');
          assert.equal((await state()).drawn, 'mono');

          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.ok(s.text.startsWith('Font me<'), 'one ↶ step');
          assert.deepEqual(s.lit, ['']);
          assert.deepEqual(
            log.filter(
              q => q.method !== 'GET' && !q.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-text-shadow',
    task: '6.32',
    title:
      'Text › Shadow adds a drop shadow after the stroke already there (one text-shadow, nothing doubled), the image shows it once the server answers, one ↶, nothing sent',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 82,
              x: 500,
              y: 600,
              width: 900,
              height: 400,
              body: '<div style="text-shadow: 0 -1px 0 #ff0000, 1px 0 0 #ff0000, 0 1px 0 #ff0000, -1px 0 0 #ff0000">Shadow me</div><div class="note-box-attributes" style="background-color: #ffffff; border-radius: 1em;"></div>',
            },
          ],
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, log, errors}) => {
          const state = () =>
            page.evaluate(() => {
              const inner = document.querySelector(
                '#dmna-embed-layer .dmna-embed-box[data-note-id="82"] .note-box-inner-border',
              );
              const wrapper = inner.querySelector(
                ':scope > div[style*="text-shadow"]',
              );
              const pane = document.querySelector(
                '.dmna-embed-pane[data-row="shadow"]',
              );
              const edge = pane.getBoundingClientRect();
              const inside = el => {
                const r = el.getBoundingClientRect();
                return (
                  r.right <= edge.right + 0.5 && r.bottom <= edge.bottom + 0.5
                );
              };
              return {
                text: document.getElementById('dmna-popover-input').value,
                shown: wrapper ? getComputedStyle(wrapper).textShadow : null,
                lit: [...pane.querySelectorAll('.dmna-shadow-cell.is-on')].map(
                  b => b.dataset.dir,
                ),
                hint: pane.querySelector('.dmna-shadow-note').textContent,
                hintFits: (n => n.scrollWidth <= n.clientWidth)(
                  pane.querySelector('.dmna-shadow-note'),
                ),
                toast: document.querySelector('#dmna-toast.show')
                  ? document.querySelector('.dmna-toast-msg').textContent
                  : '',
                fontPx: parseFloat(
                  getComputedStyle(
                    document.querySelector(
                      '#dmna-embed-layer .dmna-embed-box[data-note-id="82"]',
                    ),
                  ).fontSize,
                ),
                fits: [
                  ...pane.querySelectorAll(
                    '.dmna-shadow-cell, .dmna-shadow-slider, .dmna-shadow-swatch, .dmna-shadow-hex',
                  ),
                ].every(inside),
              };
            });

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 82);
          await openRow(page, ['text', 'shadow']);
          let s = await state();
          assert.deepEqual(s.lit, [], 'a stroke is not a shadow');
          assert.ok(s.fits, 'the row fits its pane');
          if (process.env.DMNA_SHOTS) {
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/shadow-off.png`,
            });
          }

          await tapOn(page, '.dmna-shadow-cell[data-dir="1,1"]');
          s = await state();
          assert.ok(
            s.text.startsWith(
              '<div style="text-shadow: 0 -1px 0 #ff0000, 1px 0 0 #ff0000, 0 1px 0 #ff0000, -1px 0 0 #ff0000, 0.07em 0.07em #000000">Shadow me</div>',
            ),
            s.text,
          );
          assert.deepEqual(s.lit, ['1,1']);
          // Drawn this small (about 7px here), 0.07em is under 1px: the
          // 1px stroke covers it. Said once as a toast, kept in the row.
          assert.ok(s.fontPx < 10, `note text drawn at ${s.fontPx}px`);
          assert.equal(s.hint, 'Hidden by the stroke');
          assert.ok(s.hintFits, 'the hint fits its line');
          assert.match(s.toast, /Stroke hides the shadow/);
          await page.waitForFunction(() => {
            const w = document.querySelector(
              '#dmna-embed-layer .dmna-embed-box[data-note-id="82"] .note-box-inner-border > div[style*="0.07em"]',
            );
            return !!w;
          });
          s = await state();
          assert.equal(
            s.shown.split('rgb(').length - 1,
            5,
            `stroke and shadow in one value: ${s.shown}`,
          );
          if (process.env.DMNA_SHOTS) {
            // A tap leaves the cell :active in Chromium until the next press.
            await tapOn(page, '.dmna-shadow-title');
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/shadow-on.png`,
            });
          }

          // Tapping the lit direction takes the shadow out, the stroke stays.
          await tapOn(page, '.dmna-shadow-cell[data-dir="1,1"]');
          s = await state();
          assert.ok(
            s.text.startsWith(
              '<div style="text-shadow: 0 -1px 0 #ff0000, 1px 0 0 #ff0000, 0 1px 0 #ff0000, -1px 0 0 #ff0000">Shadow me</div>',
            ),
            s.text,
          );
          assert.deepEqual(s.lit, []);
          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.deepEqual(s.lit, ['1,1'], 'one ↶ step');
          await tapOn(page, '#dmna-popover-undo');
          s = await state();
          assert.deepEqual(s.lit, []);
          assert.ok(
            s.text.includes(
              '0 -1px 0 #ff0000, 1px 0 0 #ff0000, 0 1px 0 #ff0000, -1px 0 0 #ff0000">',
            ),
            'back as it was',
          );

          // The style panel's Stroke opens on that stroke: its color in
          // the field, 1px on every side (Advanced shut: the default).
          await openRow(page, ['text', 'text']);
          await page.evaluate(() => {
            const ta = document.getElementById('dmna-popover-input');
            const at = ta.value.indexOf('Shadow me');
            ta.focus();
            ta.setSelectionRange(at, at + 'Shadow me'.length);
          });
          await tapOn(page, '#dmna-popover-style-toggle');
          await page.waitForSelector('#dmna-style-popover.show');
          // The view's toast sits over the panel's bottom row: a tap closes it.
          if (await page.locator('#dmna-toast.show').count()) {
            await tapOn(page, '#dmna-toast');
            await page.waitForFunction(
              () => !document.querySelector('#dmna-toast.show'),
            );
          }
          await tapOn(page, '#dmna-style-popover .dmna-style-color-stroke');
          await page.waitForSelector('#dmna-stroke-modal.show');
          const picked = await page.evaluate(() => ({
            hex: document.getElementById('dmna-stroke-hex').value,
            thickness: [
              ...document.querySelectorAll(
                '.dmna-stroke-thickness-btn.is-active',
              ),
            ].map(b => b.dataset.thickness),
            sides: [
              ...document.querySelectorAll(
                '#dmna-stroke-advanced input[type="checkbox"]:checked',
              ),
            ].length,
            advanced: document
              .getElementById('dmna-stroke-advanced')
              .classList.contains('is-open'),
            swatch: getComputedStyle(
              document.querySelector(
                '#dmna-style-popover .dmna-style-color-stroke .dmna-style-color-swatch',
              ),
            ).backgroundColor,
          }));
          assert.deepEqual(picked, {
            hex: '#FF0000',
            thickness: ['1'],
            sides: 4,
            advanced: false,
            swatch: 'rgb(255, 0, 0)',
          });
          if (process.env.DMNA_SHOTS) {
            await tapOn(page, '#dmna-stroke-advanced-toggle');
            await page.waitForTimeout(600);
            await page.screenshot({
              path: `${process.env.DMNA_SHOTS}/stroke-filled.png`,
            });
          }
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-box-order',
    task: '6.19',
    title:
      'Box › Order: ▲ ▼ re-level the selected and other notes, the preview follows, one ↶ / Cancel takes all back; no overlap turns the row off',
    run: () =>
      withPage(
        {
          // As /notes.json gives them, newest first; 52 is not on the
          // page: brought back by someone after it was opened.
          serverNotes: [...ORDER_NOTES].reverse(),
          page: {articles: ORDER_NOTES.filter(n => n.id !== 52)},
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 52);
          await openRow(page, ['box', 'order']);
          let s = await orderState(page);
          assert.deepEqual(s.list, [53, 52, 51], 'top first, newest on top');
          assert.equal(s.self, 1);
          assert.deepEqual(s.labels, ['Top', 'Middle', 'Big'], 'no marks');
          assert.deepEqual(s.moves, ['-▼', '▲▼', '▲-']);
          assert.deepEqual(
            s.painted.filter(id => id !== 54),
            [53, 52, 51],
          );
          assert.equal(s.tabOff, false);

          // Up over 53: the selected note's own level.
          await moveRow(page, 52, -1);
          s = await orderState(page);
          assert.deepEqual(s.list, [52, 53, 51]);
          assert.match(
            s.text,
            /^Middle<div class="note-box-attributes level-1"/,
          );
          assert.deepEqual(s.levels, {51: 0, 52: 1, 53: 0, 54: 0});
          assert.deepEqual(
            s.painted.filter(id => id !== 54),
            [52, 53, 51],
            'image follows',
          );

          // 51 up over 53: another note's text changes.
          await moveRow(page, 51, -1);
          s = await orderState(page);
          assert.deepEqual(s.list, [52, 51, 53]);
          // 52 is newer than 51 and stays over it on one level.
          assert.deepEqual(s.levels, {51: 1, 52: 1, 53: 0, 54: 0});
          assert.deepEqual(
            s.painted.filter(id => id !== 54),
            [52, 51, 53],
          );
          assert.match(s.text, /^Middle/, 'the textarea is still 52');

          // ↶ one move at a time, other notes included.
          await tapOn(page, '#dmna-popover-undo');
          s = await orderState(page);
          assert.deepEqual(s.list, [52, 53, 51]);
          assert.deepEqual(s.levels, {51: 0, 52: 1, 53: 0, 54: 0}, 'both back');
          await tapOn(page, '#dmna-popover-undo');
          s = await orderState(page);
          assert.deepEqual(s.list, [53, 52, 51]);
          assert.equal(s.text, 'Middle');

          // Moved up and back down by hand: every note as it was
          // saved, nothing to send (Task 7.69).
          await moveRow(page, 52, -1);
          await moveRow(page, 51, -1);
          await moveRow(page, 51, 1);
          await moveRow(page, 52, 1);
          s = await orderState(page);
          assert.deepEqual(s.list, [53, 52, 51]);
          assert.deepEqual(s.levels, {51: 0, 52: 0, 53: 0, 54: 0}, 'as saved');
          assert.equal(s.text, 'Middle');
          assert.equal(
            await page.locator('.dmna-note-box.is-dirty').count(),
            0,
            'no note is changed',
          );

          // Cancel takes back the moves of other notes too.
          await moveRow(page, 52, -1);
          await moveRow(page, 51, -1);
          await tapOn(page, '.dmna-popover-btn[data-action="cancel"]');
          await page.waitForTimeout(150);
          s = await orderState(page);
          assert.deepEqual(s.levels, {51: 0, 52: 0, 53: 0, 54: 0}, 'cancelled');

          // Commit keeps them.
          await selectNote(page, 52);
          await openRow(page, ['box', 'order']);
          await moveRow(page, 52, -1);
          await moveRow(page, 51, -1);
          await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
          await page.waitForTimeout(150);
          s = await orderState(page);
          assert.deepEqual(s.levels, {51: 1, 52: 1, 53: 0, 54: 0}, 'kept');

          // A note on its own: the row is off and says why.
          await selectNote(page, 54);
          s = await orderState(page);
          assert.equal(s.tabOff, true);
          assert.equal(s.empty, true);
          assert.deepEqual(s.list, []);
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'order-row-drag',
    task: '7.4',
    title:
      'Box › Order on a phone: a swipe scrolls the list, a held row follows the finger and lands where let go (one ↶), the list scrolls at its edge, a cancelled touch puts it back',
    run: () =>
      withPage(
        {
          serverNotes: [
            ...ORDER_NOTES,
            {id: 55, x: 450, y: 420, width: 200, height: 150, body: 'Fifth'},
            {id: 56, x: 500, y: 450, width: 150, height: 120, body: 'Sixth'},
          ],
        },
        async ({page, log, errors}) => {
          const state = () =>
            page.evaluate(() => {
              const list = document.querySelector('.dmna-order-list');
              return {
                list: [...list.querySelectorAll('.dmna-order-row')].map(r =>
                  Number(r.dataset.noteId),
                ),
                scroll: list.scrollTop,
                lifted: !!list.querySelector('.is-lifted'),
                moved: [...list.querySelectorAll('.dmna-order-row')].some(
                  r => r.style.transform,
                ),
                page: window.scrollY,
              };
            });
          /** The center of the row of note `id`, on screen. */
          const rowAt = async id => {
            const r = await page
              .locator(`.dmna-order-row[data-note-id="${id}"]`)
              .boundingBox();
            return {x: r.x + r.width * 0.4, y: r.y + r.height / 2};
          };
          /**
           * A finger rests on `from`, then moves through `path`; whether
           * the row had lifted before it moved.
           */
          const holdAndDrag = async (
            from,
            path,
            {end = 'touchEnd', wait = 0} = {},
          ) => {
            const cdp = await page.context().newCDPSession(page);
            const touch = (type, points) =>
              cdp.send('Input.dispatchTouchEvent', {type, touchPoints: points});
            await touch('touchStart', [from]);
            await page.waitForTimeout(450);
            const lifted = (await state()).lifted;
            let at = from;
            for (const to of path) {
              for (let i = 1; i <= 10; i++) {
                await touch('touchMove', [
                  {
                    x: at.x + ((to.x - at.x) * i) / 10,
                    y: at.y + ((to.y - at.y) * i) / 10,
                  },
                ]);
                await page.waitForTimeout(16);
              }
              at = to;
            }
            await page.waitForTimeout(wait);
            await touch(end, []);
            await cdp.detach();
            await page.waitForTimeout(300);
            return lifted;
          };

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 52);
          await openRow(page, ['box', 'order']);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(150);
          let s = await state();
          const start = s.list;
          assert.equal(start.length, 5);
          const pageY = s.page;

          // A swipe: the list scrolls, nothing lifts or moves.
          const r1 = await rowAt(start[1]);
          await touchDrag(page, r1, {x: 0, y: -60});
          await page.waitForTimeout(300);
          s = await state();
          assert.ok(s.scroll > 20, `the list scrolled (${s.scroll})`);
          assert.deepEqual(s.list, start);
          assert.equal(s.lifted, false);
          assert.equal(s.page, pageY, 'the page stayed');

          // Held: the top row lifts and goes one row down.
          await page.evaluate(() => {
            document.querySelector('.dmna-order-list').scrollTop = 0;
          });
          const top = await rowAt(start[0]);
          const lifted = await holdAndDrag(top, [{x: top.x, y: top.y + 60}]);
          assert.equal(lifted, true, 'lifted before moving');
          s = await state();
          assert.deepEqual(s.list, [start[1], start[0], ...start.slice(2)]);
          assert.equal(s.moved, false, 'no row left shifted');
          assert.equal(s.page, pageY, 'the page stayed');
          await tapOn(page, '#dmna-popover-undo');
          assert.deepEqual((await state()).list, start, 'one ↶ step');

          // Held at the list's bottom edge: it scrolls, and the row
          // lands at the end.
          await page.evaluate(() => {
            document.querySelector('.dmna-order-list').scrollTop = 0;
          });
          const edge = await page.locator('.dmna-order-list').boundingBox();
          const second = await rowAt(start[1]);
          await holdAndDrag(
            second,
            [{x: second.x, y: edge.y + edge.height - 6}],
            {wait: 900},
          );
          s = await state();
          assert.deepEqual(s.list, [start[0], ...start.slice(2), start[1]]);
          assert.equal(s.page, pageY, 'the page stayed');
          await tapOn(page, '#dmna-popover-undo');

          // A touch the browser cancels: every row goes home.
          await page.evaluate(() => {
            document.querySelector('.dmna-order-list').scrollTop = 0;
          });
          const again = await rowAt(start[0]);
          await holdAndDrag(again, [{x: again.x, y: again.y + 80}], {
            end: 'touchCancel',
          });
          s = await state();
          assert.deepEqual(s.list, start);
          assert.equal(s.lifted, false);
          assert.equal(s.moved, false);
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-text-align',
    task: '6.20',
    title:
      'Text › Align and Size: alignment, position and No wrap show on the image at once and go back with one ↶ each; the font size slider previews, a selection gets a span',
    run: () => {
      const previews = [];
      return withPage(
        {
          serverNotes: TEXT_NOTES,
          api: {
            'POST /notes/preview.json': (route, req) => {
              const body = JSON.parse(req.postData()).note.body;
              previews.push(body);
              return route.fulfill({
                json: {sanitized_body: sanitizedBody(body)},
              });
            },
          },
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 61);
          await openRow(page, ['text', 'size']);
          await openRow(page, ['text', 'align']);
          const start = await sizeState(page, 61);
          assert.equal(start.field, '100');
          assert.deepEqual(start.aligns, ['center']);
          assert.deepEqual(start.cells, ['11']);
          assert.equal(start.nowrap, false);
          assert.ok(
            start.lines >= 3,
            `wraps in the small oval: ${start.lines}`,
          );
          const original = start.text;

          // Each shows on the image in the same frame, nothing asked.
          await tapOn(page, '.dmna-align-btn[data-align="left"]');
          let s = await sizeState(page, 61);
          assert.equal(s.textAlign, 'left', 'aligned at once');
          assert.deepEqual(s.aligns, ['left']);
          assert.match(s.text, /^<div style="text-align: left">Short/);
          await tapOn(page, '.dmna-pos-cell[data-h="0"][data-v="0"]');
          s = await sizeState(page, 61);
          assert.equal(s.justify, 'flex-start', 'placed at once');
          assert.equal(s.alignItems, 'flex-start');
          await tapOn(page, '.dmna-nowrap-btn');
          s = await sizeState(page, 61);
          assert.equal(s.whiteSpace, 'nowrap', 'one line at once');
          assert.ok(s.lines <= 2, `the line breaks only: ${s.lines}`);
          assert.ok(s.wider, 'out of the box, not cut');
          assert.equal(previews.length, 0, 'nothing asked at once');
          await page.waitForTimeout(700);
          assert.equal(previews.length, 1, 'asked once after the pause');
          // The server's HTML draws it the same way.
          s = await sizeState(page, 61);
          assert.ok(s.lines <= 2 && s.wider, 'still one line from the HTML');

          // One ↶ each.
          await tapOn(page, '#dmna-popover-undo');
          s = await sizeState(page, 61);
          assert.equal(s.whiteSpace, start.whiteSpace);
          assert.equal(s.nowrap, false);
          await tapOn(page, '#dmna-popover-undo');
          s = await sizeState(page, 61);
          assert.equal(s.justify, start.justify);
          assert.deepEqual(s.cells, ['11']);
          await tapOn(page, '#dmna-popover-undo');
          s = await sizeState(page, 61);
          assert.equal(s.text, original);
          assert.equal(s.textAlign, start.textAlign);

          // The whole-note size: the image follows the slider, the text
          // waits for the release.
          await openRow(page, ['text', 'size']);
          let mid;
          await dragRange(
            page,
            measureLine('size', 'slider'),
            0.6,
            async () => {
              mid = await sizeState(page, 61);
            },
          );
          assert.equal(mid.text, original, 'no text while moving');
          assert.ok(mid.fontSize > start.fontSize * 1.5, 'the image follows');
          assert.equal(mid.field, String(mid.slider));
          const asked = previews.length;
          s = await sizeState(page, 61);
          assert.ok(
            s.text.startsWith(`<div style="font-size: ${mid.slider}%">`),
            s.text,
          );
          assert.equal(s.fontSize, mid.fontSize, 'released where it was');
          assert.equal(previews.length, asked, 'nothing asked at once');
          await tapOn(page, '#dmna-popover-undo');
          assert.equal((await sizeState(page, 61)).text, original);
          await closePopover(page);

          // A selection: a span, asked at once.
          await selectNote(page, 62);
          await openRow(page, ['text', 'text']);
          await page.evaluate(() => {
            const ta = document.getElementById('dmna-popover-input');
            ta.focus();
            ta.setSelectionRange(6, 11);
          });
          // In Embed the style panel has no Size list.
          await tapOn(page, '#dmna-popover-style-toggle');
          await page.waitForSelector('#dmna-style-popover.show');
          const sizeList = await page.evaluate(
            () =>
              getComputedStyle(
                document.querySelector(
                  '#dmna-style-popover .dmna-style-labeled-select-row[data-control="size"]',
                ),
              ).display,
          );
          assert.equal(sizeList, 'none', 'no Size list in Embed');
          await openRow(page, ['text', 'size']);
          s = await sizeState(page, 62);
          assert.equal(s.selection, true, 'the selection is the target');
          const before = previews.length;
          await page.fill(measureLine('size', 'field'), '101');
          await page.press(measureLine('size', 'field'), 'Enter');
          s = await sizeState(page, 62);
          assert.equal(
            s.text,
            'Hello <span style="font-size: 101%">world</span>',
          );
          await page.waitForTimeout(200);
          assert.equal(previews.length, before + 1, 'asked at once');
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-text-measures',
    task: '7.61',
    title:
      'Text › Size and Shape: Height, Spacing, Line and Slant show on the image at once as the answered HTML does, glyph by glyph (a turned note, parts with their own size, sub/sup, a mirror), one ↶ each, a hand-written scaleY and skewY is read, nothing sent',
    run: () => {
      const cover =
        '<div class="note-box-attributes" style="background-color: #fabdfe; transform: rotate(8deg)"></div>';
      const bodies = [
        `CONGRAT<br>ULATIONS${cover}`,
        `<div style="font-size: 120%"><b style="font-size: 150%">One<br>two</b></div>${cover}`,
        `One <span style="font-size: 160%">big<br>word</span> x<sup>2</sup><br>end${cover}`,
        `<div style="transform: scaleX(-1)">Own <i style="letter-spacing: 0.4em; line-height: 2">wide</i><br>rest</div>${cover}`,
      ];
      return withPage(
        {
          page: {embedded: true},
          serverNotes: bodies.map((body, i) => ({
            id: 91 + i,
            x: 200,
            y: 150 + i * 650,
            width: 900,
            height: 420,
            body,
          })),
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, log, errors}) => {
          /** Where every glyph is drawn, from the box's corner. */
          const glyphs = id =>
            page.evaluate(id => {
              const box = document.querySelector(
                `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
              );
              const inner = box.querySelector('.note-box-inner-border');
              const from = box.getBoundingClientRect();
              const out = [];
              const walk = document.createTreeWalker(
                inner,
                NodeFilter.SHOW_TEXT,
              );
              for (let n = walk.nextNode(); n; n = walk.nextNode()) {
                for (let i = 0; i < n.data.length; i++) {
                  if (!n.data[i].trim()) continue;
                  const range = document.createRange();
                  range.setStart(n, i);
                  range.setEnd(n, i + 1);
                  const r = range.getBoundingClientRect();
                  out.push([
                    n.data[i],
                    r.left - from.left,
                    r.top - from.top,
                    r.width,
                    r.height,
                  ]);
                }
              }
              return {
                out,
                html: !!inner.querySelector('.note-box-attributes'),
              };
            }, id);
          const compare = (a, b, what) => {
            assert.equal(a.out.length, b.out.length, what);
            a.out.forEach((g, i) => {
              assert.equal(g[0], b.out[i][0]);
              for (let k = 1; k < 5; k++) {
                assert.ok(
                  Math.abs(g[k] - b.out[i][k]) < 0.35,
                  `${what}: "${g[0]}" (${i}) ${g} / ${b.out[i]}`,
                );
              }
            });
          };
          const text = () => page.inputValue('#dmna-popover-input');
          const setField = async (id, value) => {
            const shape = id === 'height' || id === 'slant';
            await openRow(page, ['text', shape ? 'shape' : 'size']);
            await page.fill(measureLine(id, 'field'), String(value));
            await page.press(measureLine(id, 'field'), 'Enter');
          };
          const shown = id => page.inputValue(measureLine(id, 'field'));

          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          for (const [i, body] of bodies.entries()) {
            const id = 91 + i;
            await page.evaluate(
              y => window.scrollTo(0, y),
              await page.evaluate(
                id =>
                  document
                    .querySelector(
                      `#dmna-embed-layer .dmna-embed-box[data-note-id="${id}"]`,
                    )
                    .getBoundingClientRect().top +
                  window.scrollY -
                  90,
                id,
              ),
            );
            await selectNote(page, id);
            for (const [measure, value, expected] of [
              ['height', 160, i === 3 ? 'scale(-1, 1.6)' : 'scaleY(1.6)'],
              ['spacing', 15, 'letter-spacing: '],
              ['line', 90, 'line-height: 0.9'],
              ['slant', i % 2 ? -12 : 16, 'transform: skewY('],
            ]) {
              const what = `note ${id} ${measure}`;
              const was = await glyphs(id);
              await setField(measure, value);
              const once = await glyphs(id);
              assert.ok((await text()).includes(expected), await text());
              assert.notDeepEqual(once.out, was.out, `${what}: at once`);
              // Answered: drawn from the HTML, in the same places.
              await page.waitForTimeout(800);
              const answered = await glyphs(id);
              assert.ok(answered.html);
              compare(once, answered, what);
            }
            for (let k = 0; k < 4; k++) {
              await tapOn(page, '#dmna-popover-undo');
            }
            assert.equal(await text(), body, 'one ↶ each');
            await closePopover(page);
          }

          // Written by hand: read, and Mirror adds itself to it.
          await selectNote(page, 94);
          await openRow(page, ['text', 'text']);
          await page.fill(
            '#dmna-popover-input',
            `<div style="transform: skewY(16deg) scaleY(1.5)">Hand</div>${cover}`,
          );
          await openRow(page, ['text', 'shape']);
          assert.equal(await shown('height'), '150');
          assert.equal(await shown('slant'), '16');
          await tapOn(page, '.dmna-mirror-btn[data-flip="h"]');
          assert.ok(
            (await text()).includes('transform: skewY(16deg) scale(-1, 1.5)'),
          );
          // The slider: the image follows, the text waits.
          const before = await text();
          await dragRange(
            page,
            measureLine('slant', 'slider'),
            0.2,
            async () => {
              assert.equal(await text(), before, 'no text while moving');
            },
          );
          assert.notEqual(await text(), before);

          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'embed-preset-slots',
    task: '6.21',
    title:
      'Box › Presets: a slot (Recent follows the edit), Copy from a tapped note, Save adds a slot (kept after a reload, the line scrolls, a hold deletes it), Apply to others with one ↶ — nothing sent',
    run: () =>
      withPage({serverNotes: PRESET_NOTES}, async ({page, log, errors}) => {
        const enter = async () => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
        };
        const toastButton = async label => {
          await page.waitForSelector('#dmna-toast.show .dmna-toast-btn');
          await page
            .locator('#dmna-toast .dmna-toast-btn', {hasText: label})
            .tap();
          await page.waitForTimeout(150);
        };
        await enter();
        await selectNote(page, 72);
        await openRow(page, ['box', 'presets']);
        let s = await presetState(page);
        assert.deepEqual(s.names, ['Recent', 'Bubble', 'Round', 'Square']);
        assert.deepEqual(s.off, [true, false, false, false], 'no Recent yet');
        assert.deepEqual(s.current, []);
        assert.equal(s.buttons.clear, 'off', 'nothing to clear');
        assert.equal(s.buttons.apply, 'off', 'no box to give');

        // A slot: on the image at once, one ↶ step.
        await tapOn(page, '.dmna-preset-slot[data-slot="1"]');
        s = await presetState(page);
        assert.equal(
          s.text,
          'Plain one<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 50%"></div>',
        );
        assert.equal(s.boxes[72].bg, 'rgb(255, 255, 255)', 'shown at once');
        assert.notEqual(s.boxes[72].radius, '0px');
        assert.deepEqual(s.current, ['recent', '1'], 'Recent follows the edit');
        assert.equal(s.off[0], false);
        await tapOn(page, '#dmna-popover-undo');
        s = await presetState(page);
        assert.equal(s.text, 'Plain one');
        assert.equal(s.off[0], false, '↶ leaves Recent');

        // Copy, then a tap on 74: its look comes over, 72 stays selected.
        await tapOn(page, '.dmna-preset-btn[data-action="copy"]');
        s = await presetState(page);
        assert.equal(s.buttons.copy, 'on');
        assert.match(s.toast, /Tap the note to copy its look from/);
        await tapOn(page, '.dmna-note-box[data-note-id="74"]');
        await page.waitForTimeout(150);
        s = await presetState(page);
        assert.equal(s.bound, '72', 'the selection stays');
        assert.match(
          s.text,
          /^Plain one<div class="note-box-attributes" style="background-color: #000000"/,
        );
        assert.equal(s.boxes[72].bg, 'rgb(0, 0, 0)');
        assert.equal(s.buttons.copy, 'ready', 'picking ended');
        await tapOn(page, '#dmna-popover-undo');
        assert.equal((await presetState(page)).text, 'Plain one');
        await closePopover(page);

        // Save on 74: a fifth slot after the defaults, brought into
        // view, and kept after a reload.
        const SAVED = ['Recent', 'Bubble', 'Round', 'Square', 'Look 1'];
        await selectNote(page, 74);
        await openRow(page, ['box', 'presets']);
        s = await presetState(page);
        assert.equal(s.line.scrolls, false, 'four slots fill the line');
        await tapOn(page, '.dmna-preset-btn[data-action="save"]');
        s = await presetState(page);
        assert.match(s.toast, /Saved as Look 1/);
        assert.deepEqual(s.names, SAVED);
        assert.ok(s.current.includes('s0'));
        assert.equal(s.text, PRESET_NOTES[3].body, 'saving writes nothing');
        assert.ok(
          s.line.scrolls && s.line.lastShown,
          'scrolled to the new slot',
        );
        await closePopover(page);
        await page.reload();
        await enter();
        await selectNote(page, 72);
        await openRow(page, ['box', 'presets']);
        s = await presetState(page);
        assert.deepEqual(s.names, SAVED, 'kept');
        assert.equal(s.line.left, 0);
        // A finger moves the line, not the page.
        const first = await center(page, '.dmna-preset-slot[data-slot="1"]');
        await touchDrag(page, first, {x: -80, y: 0});
        await page.waitForTimeout(200);
        s = await presetState(page);
        assert.ok(s.line.left > 0, 'the line did not scroll');
        assert.equal(await page.evaluate(() => window.scrollX), 0);
        assert.equal(s.text, 'Plain one', 'a scroll is not a tap');
        await tapOn(page, '.dmna-preset-slot[data-slot="s0"]');
        s = await presetState(page);
        assert.match(s.text, /background-color: #000000/);
        await tapOn(page, '.dmna-popover-btn[data-action="cancel"]');
        await page.waitForTimeout(150);

        // Held, the saved slot asks to be deleted; a default doesn't.
        await selectNote(page, 72);
        const hold = async selector => {
          const at = await center(page, selector);
          const cdp = await page.context().newCDPSession(page);
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [at],
          });
          await page.waitForTimeout(800);
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchEnd',
            touchPoints: [],
          });
          await cdp.detach();
          await page.waitForTimeout(150);
        };
        await hold('.dmna-preset-slot[data-slot="0"]');
        s = await presetState(page);
        assert.doesNotMatch(s.toast, /Delete/);
        await tapOn(page, '#dmna-popover-undo');
        await page.evaluate(() => {
          document.querySelector('.dmna-preset-slots').scrollLeft = 999;
        });
        await hold('.dmna-preset-slot[data-slot="s0"]');
        s = await presetState(page);
        assert.match(s.toast, /Delete Look 1\?/);
        assert.equal(s.text, 'Plain one', 'a hold is not a tap');
        await toastButton('Delete');
        s = await presetState(page);
        assert.deepEqual(s.names, ['Recent', 'Bubble', 'Round', 'Square']);
        assert.equal(s.line.scrolls, false);
        await closePopover(page);

        // Commit 71: it becomes Recent.
        await selectNote(page, 71);
        await openRow(page, ['box', 'presets']);
        await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
        await page.waitForTimeout(150);
        await selectNote(page, 71);
        s = await presetState(page);
        assert.equal(s.off[0], false, 'Recent is set');
        assert.ok(s.current.includes('recent') && s.current.includes('0'));

        // Apply to others: the two plain notes, after a prompt.
        assert.equal(s.buttons.apply, 'ready');
        await tapOn(page, '.dmna-preset-btn[data-action="apply"]');
        s = await presetState(page);
        assert.match(s.toast, /Add this box to 2 notes without one\?/);
        await toastButton('Apply');
        s = await presetState(page);
        assert.match(s.toast, /Added to 2 notes/);
        assert.equal(s.boxes[72].bg, 'rgb(255, 255, 255)');
        assert.equal(s.boxes[73].bg, 'rgb(255, 255, 255)');
        assert.equal(s.boxes[74].bg, 'rgb(0, 0, 0)', 'a box of its own stays');
        assert.deepEqual(s.dirty, [72, 73], 'both changed');
        assert.equal(s.buttons.apply, 'off', 'none left without one');
        const plain = await page.evaluate(() => {
          const b = document.querySelector(
            '#dmna-embed-layer .dmna-embed-box[data-note-id="72"] .note-box-inner-border',
          );
          return b.textContent;
        });
        assert.equal(plain, 'Plain one', 'their text untouched');
        // One ↶ takes both back.
        await tapOn(page, '#dmna-popover-undo');
        s = await presetState(page);
        assert.notEqual(s.boxes[72].bg, 'rgb(255, 255, 255)');
        assert.notEqual(s.boxes[73].bg, 'rgb(255, 255, 255)');
        assert.deepEqual(s.dirty, []);
        assert.deepEqual(
          log.filter(
            r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
          ),
          [],
          'nothing sent',
        );
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'embed-sliders-one-undo',
    task: '6.22',
    title:
      'A slider drag is one ↶ step and asks once after the pause; a drag the popover closes under leaves the text and the image as they were',
    run: () => {
      const previews = [];
      return withPage(
        {
          serverNotes: ROTATE_NOTES,
          api: {
            'POST /notes/preview.json': (route, req) => {
              const body = JSON.parse(req.postData()).note.body;
              previews.push(body);
              return route.fulfill({
                json: {sanitized_body: sanitizedBody(body)},
              });
            },
          },
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 41);
          await openRow(page, ['box', 'rotate']);
          const start = await rotateState(page, 41);

          // One drag: one write, one request after the pause, one ↶.
          await dragRange(page, '.dmna-rotate-slider', 0.9);
          let s = await rotateState(page, 41);
          assert.notEqual(s.text, start.text);
          await page.waitForTimeout(800);
          assert.equal(previews.length, 1, 'asked once');
          await tapOn(page, '#dmna-popover-undo');
          s = await rotateState(page, 41);
          assert.equal(s.text, start.text, 'one ↶ takes the drag back');
          assert.equal(s.preview, start.preview, 'the image too, at once');
          assert.equal(s.field, start.field);
          // The text it went back to is the server's: its HTML is known.
          await page.waitForTimeout(800);
          assert.equal(previews.length, 1, 'nothing to ask for the original');

          // +1° twice within the pause: only the last text is asked for.
          // ↶ then goes back to the first, never asked: it waits too.
          await tapOn(page, '.dmna-rotate-step[data-step="1"]');
          await tapOn(page, '.dmna-rotate-step[data-step="1"]');
          // Past the requests' 500 ms spacing too, so an ask at once
          // would go out at once.
          await page.waitForTimeout(1300);
          assert.equal(previews.length, 2, 'the last of the two');
          await tapOn(page, '#dmna-popover-undo');
          s = await rotateState(page, 41);
          assert.equal(s.field, String(Number(start.field) + 1));
          await page.waitForTimeout(150);
          assert.equal(previews.length, 2, '↶ on the Box tab waits');
          await page.waitForTimeout(700);
          assert.equal(previews.length, 3, 'and asks after the pause');
          await tapOn(page, '#dmna-popover-undo');
          await page.waitForTimeout(150);
          await tapOn(page, '#dmna-popover-undo');
          s = await rotateState(page, 41);
          assert.equal(s.text, start.text);
          assert.equal(s.toast, 'Nothing to undo for this note');

          // Esc mid-drag: the popover closes, the finger lifts later.
          const r = await page.evaluate(() => {
            const b = document
              .querySelector('.dmna-rotate-slider')
              .getBoundingClientRect();
            return {left: b.left, width: b.width, y: b.top + b.height / 2};
          });
          const cdp = await page.context().newCDPSession(page);
          const touch = (type, f) =>
            cdp.send('Input.dispatchTouchEvent', {
              type,
              touchPoints:
                type === 'touchEnd'
                  ? []
                  : [{x: r.left + 8 + (r.width - 16) * f, y: r.y}],
            });
          await touch('touchStart', 0.6);
          for (let i = 1; i <= 12; i++) {
            await touch('touchMove', 0.6 + (0.35 * i) / 12);
            await page.waitForTimeout(16);
          }
          const moving = await rotateState(page, 41);
          assert.notEqual(moving.preview, start.preview, 'the image moved');
          assert.equal(moving.text, start.text, 'the text did not');
          await page.keyboard.press('Escape');
          await page.waitForSelector('#dmna-popover:not(.show)', {
            state: 'attached',
          });
          await touch('touchEnd');
          await cdp.detach();
          await page.waitForTimeout(300);
          const after = await page.evaluate(
            () =>
              getComputedStyle(
                document.querySelector(
                  '#dmna-embed-layer .dmna-embed-box[data-note-id="41"]',
                ),
              ).transform,
          );
          assert.equal(after, start.preview, 'the image back to the text');
          await selectNote(page, 41);
          s = await rotateState(page, 41);
          assert.equal(s.text, start.text, 'nothing written');
          assert.equal(s.field, start.field);
          assert.deepEqual(
            log.filter(
              r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
            ),
            [],
            'nothing sent',
          );
          assert.deepEqual(errors, []);
        },
      );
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
        await tapArcItem(page, 'edit');
        await selectNote(page, 7);
        const before = await signature(page);

        // v5.3.2, the numbers that don't depend on the font: 343 wide;
        // header, 8, input row 120, 10, buttons 36, 6, credit 10 inside
        // 10px padding and a 1px border.
        const part = id => before.find(e => e[0] === id);
        const header = part('dmna-popover-header');
        assert.equal(before[0][0], 343);
        // offsetHeight rounds; the header's height follows the font.
        assert.equal(before[0][1], Math.round(header[4] + 212), 'total height');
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
  {
    name: 'embed-cover-made-and-dropped',
    task: '6.31',
    title:
      'An Embed tap makes a white cover on the Box tab; untouched it goes, moved or committed it stays and is sent alone',
    run: () =>
      withPage({}, async ({page, log, errors}) => {
        await gotoPost(page);
        await tapArcItem(page, 'embed');

        await page.touchscreen.tap(200, 300);
        await page.waitForSelector('#dmna-popover.show');
        let s = await coverState(page);
        assert.equal(s.boxes, 1, 'a box after the tap');
        assert.equal(s.text, WHITE_COVER, 'the new note is a white cover');
        assert.equal(s.tab, 'box', 'it opens on the Box tab');
        assert.equal(s.focused, false, 'the keyboard stays down');

        // Untouched: an outside tap takes it away.
        await page.touchscreen.tap(300, 120);
        await page.waitForTimeout(200);
        s = await coverState(page);
        assert.equal(s.boxes, 0, 'gone after an outside tap');
        assert.equal(s.popover, false);

        // Moved: it stays.
        await page.touchscreen.tap(200, 300);
        await page.waitForSelector('#dmna-popover.show');
        await touchDrag(page, await center(page, '.dmna-note-box.is-active'), {
          x: 40,
          y: 30,
        });
        await page.waitForTimeout(150);
        await page.touchscreen.tap(300, 120);
        await page.waitForTimeout(200);
        s = await coverState(page);
        assert.equal(s.boxes, 1, 'a moved cover stays after an outside tap');

        // A second one, committed as it was made.
        await page.touchscreen.tap(200, 560);
        await page.waitForSelector('#dmna-popover.show');
        await page.locator('.dmna-popover-btn[data-action="confirm"]').tap();
        await page.waitForTimeout(150);
        assert.equal((await coverState(page)).boxes, 2);

        await tapArcConfirm(page);
        await page.waitForSelector('#dmna-tag-popover.show');
        const summary = await page
          .locator('.dmna-tag-popover-summary')
          .textContent();
        assert.match(summary, /New\s*2/, 'both in the summary as New');
        await submitConfirmPopover(page);
        await page.waitForFunction(
          () => !document.body.classList.contains('dmna-sending'),
        );
        await page.waitForTimeout(300);
        const bodies = log
          .filter(l => l.method === 'POST' && l.path === '/notes.json')
          .map(l => JSON.parse(l.body).note.body);
        assert.deepEqual(bodies, [WHITE_COVER, WHITE_COVER], 'POST bodies');
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'embed-cover-add-text',
    task: '6.31',
    title:
      'Text written on a new cover goes before its box element, without leaving the Embed view',
    run: () =>
      withPage({}, async ({page, log, errors}) => {
        await gotoPost(page);
        await tapArcItem(page, 'embed');
        const toasts = [];
        await page.exposeFunction('__toast', t => toasts.push(t));
        await page.evaluate(() => {
          new MutationObserver(() => {
            const t = document.querySelector(
              '#dmna-toast.show .dmna-toast-msg',
            );
            if (t) {
              window.__toast(t.textContent);
            }
          }).observe(document.body, {subtree: true, childList: true});
        });

        await page.touchscreen.tap(200, 300);
        await page.waitForSelector('#dmna-popover.show');
        await page.locator('.dmna-tab-btn[data-tab="text"]').tap();
        await page.waitForTimeout(150);
        let s = await coverState(page);
        assert.equal(s.focused, true, 'the Text tab opens ready to write');
        assert.deepEqual(s.caret, [0, 0], 'the caret before the element');

        await page.keyboard.type('Hello');
        s = await coverState(page);
        assert.equal(s.text, `Hello${WHITE_COVER}`);

        await page.locator('.dmna-popover-btn[data-action="confirm"]').tap();
        await page.waitForTimeout(150);
        await tapArcConfirm(page);
        await submitConfirmPopover(page);
        await page.waitForFunction(
          () => !document.body.classList.contains('dmna-sending'),
        );
        await page.waitForTimeout(300);
        const bodies = log
          .filter(l => l.method === 'POST' && l.path === '/notes.json')
          .map(l => JSON.parse(l.body).note.body);
        assert.deepEqual(bodies, [`Hello${WHITE_COVER}`], 'POST body');
        assert.equal(
          await page.evaluate(
            () => document.getElementById('dmna-float-btn').textContent,
          ),
          '🎨',
          'still the Embed view',
        );
        assert.ok(
          !toasts.some(t => /Edit mode/.test(t)),
          `the view never changed: ${toasts.join(' | ')}`,
        );
        assert.deepEqual(errors, []);
      }),
  },
  {
    name: 'embed-switch-in-confirm',
    task: '6.23',
    title:
      'Confirm turns Embed notes on ahead of time for a cover, says so, and keeps a switched value pending',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 1200, y: 2000, width: 400, height: 300, body: 'old'},
          ],
        },
        async ({page, log, errors}) => {
          const tp = () =>
            page.evaluate(() => {
              const pop = document.getElementById('dmna-tag-popover');
              const sec = pop.querySelector('.dmna-tag-popover-embed');
              const notice = pop.querySelector(
                '.dmna-tag-popover-embed-notice',
              );
              return {
                shown: getComputedStyle(sec).display !== 'none',
                on: pop
                  .querySelector('.dmna-embed-switch-row')
                  .classList.contains('is-on'),
                summary: pop.querySelector('.dmna-tag-popover-summary')
                  .innerText,
                notice: notice.hidden ? null : notice.textContent,
                badge:
                  document.getElementById('dmna-float-btn').dataset
                    .pendingCount ?? null,
              };
            });
          const cancel = () =>
            page.locator('.dmna-tag-popover-btn[data-action="cancel"]').tap();

          await gotoPost(page);
          // Edit view, a plain text note: the popover is as in v5.3.2.
          await enterActive(page);
          await createConfirmedNote(page, 'plain', {x: 120, y: 200});
          await tapArcConfirm(page);
          await page.waitForSelector('#dmna-tag-popover.show');
          let s = await tp();
          assert.equal(s.shown, false, 'no switch for a plain Edit send');
          await cancel();
          await page.waitForTimeout(200);

          // Embed view, a committed cover: on ahead of time.
          await tapArcItem(page, 'embed');
          await page.touchscreen.tap(250, 400);
          await page.waitForSelector('#dmna-popover.show');
          await page.locator('.dmna-popover-btn[data-action="confirm"]').tap();
          await page.waitForTimeout(150);
          await tapArcConfirm(page);
          await page.waitForSelector('#dmna-tag-popover.show');
          s = await tp();
          assert.equal(s.shown, true, 'switch shown');
          assert.equal(s.on, true, 'on ahead of time');
          assert.match(s.summary, /New\s*2/);
          assert.match(s.summary, /Embed notes: Off → On/);
          assert.equal(
            s.notice,
            'All 3 notes on this post will be drawn on the image',
          );

          // Off: the line and the notice go; nothing pending by itself.
          await page.locator('.dmna-embed-switch-row button').tap();
          s = await tp();
          assert.equal(s.on, false);
          assert.doesNotMatch(s.summary, /Embed notes/);
          assert.equal(s.notice, null);
          await cancel();
          await page.waitForTimeout(250);
          s = await tp();
          assert.equal(s.badge, '2', 'two notes pending, the flag not');

          // The next popover keeps the user's Off.
          await tapArcConfirm(page);
          await page.waitForSelector('#dmna-tag-popover.show');
          s = await tp();
          assert.equal(s.on, false, 'the user’s value stands');
          // On again and cancel: now the flag is pending too.
          await page.locator('.dmna-embed-switch-row button').tap();
          await cancel();
          await page.waitForTimeout(250);
          assert.equal((await tp()).badge, '3', 'the flag counts as one');

          const writes = log.filter(
            l => l.method !== 'GET' && l.path !== '/notes/preview.json',
          );
          assert.deepEqual(writes, [], 'nothing sent');
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-flag-only-confirm',
    task: '6.24',
    title:
      'A Confirm without note changes opens the popover in the Embed view and sends the flag alone in one PUT',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 1200, y: 2000, width: 400, height: 300, body: 'old'},
          ],
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await enterActive(page);

          // Edit view, nothing changed: nothing to send, as before.
          await tapArcConfirm(page);
          await page.waitForSelector('#dmna-toast.show');
          assert.equal(
            await page.locator('#dmna-toast .dmna-toast-msg').textContent(),
            'No changes to send',
          );
          assert.equal(await page.locator('#dmna-tag-popover.show').count(), 0);

          // Embed view: the popover opens for the flag.
          await tapArcItem(page, 'embed');
          const readsBefore = log.filter(l =>
            l.path.includes('tag_string'),
          ).length;
          await tapArcConfirm(page);
          await page.waitForSelector('#dmna-tag-popover.show');
          assert.equal(
            log.filter(l => l.path.includes('tag_string')).length,
            readsBefore + 1,
            'the flag is read afresh',
          );
          const state = () =>
            page.evaluate(() => {
              const pop = document.getElementById('dmna-tag-popover');
              const notice = pop.querySelector(
                '.dmna-tag-popover-embed-notice',
              );
              return {
                summary: pop.querySelector('.dmna-tag-popover-summary')
                  .innerText,
                shown:
                  getComputedStyle(pop.querySelector('.dmna-tag-popover-embed'))
                    .display !== 'none',
                tags:
                  getComputedStyle(
                    pop.querySelector('#dmna-tag-popover-toggles'),
                  ).display !== 'none',
                on: pop
                  .querySelector('.dmna-embed-switch-row')
                  .classList.contains('is-on'),
                notice: notice.hidden ? null : notice.textContent,
              };
            });
          let s = await state();
          assert.equal(s.summary, 'No note changes');
          assert.equal(s.shown, true, 'switch shown');
          assert.equal(s.on, false, 'off: no embed work');
          assert.equal(s.tags, false, 'no translation tags');

          // Nothing to send yet: Submit is dimmed, and a press says why
          // and leaves the popover open (v6.6).
          const submit = page.locator(
            '#dmna-tag-popover .dmna-tag-popover-btn[data-action="submit"]',
          );
          const dimmed = () =>
            submit.evaluate(b => ({
              cls: b.classList.contains('is-disabled'),
              aria: b.getAttribute('aria-disabled'),
              opacity: getComputedStyle(b).opacity,
            }));
          assert.deepEqual(await dimmed(), {
            cls: true,
            aria: 'true',
            opacity: '0.4',
          });
          // aria-disabled: Playwright would wait for it to be enabled.
          await submit.tap({force: true});
          await page.waitForSelector('#dmna-toast.show');
          assert.equal(
            await page.locator('#dmna-toast .dmna-toast-msg').textContent(),
            'Nothing to send — switch Embed notes first',
          );
          assert.equal(
            await page.locator('#dmna-tag-popover.show').count(),
            1,
            'the popover stays',
          );

          await page.locator('.dmna-embed-switch-row button').tap();
          assert.deepEqual(await dimmed(), {
            cls: false,
            aria: null,
            opacity: '1',
          });
          s = await state();
          assert.match(s.summary, /No note changes\s*Embed notes: Off → On/);
          assert.equal(
            s.notice,
            'The note on this post will be drawn on the image',
          );

          await submitConfirmPopover(page);
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-send-success'),
          );
          const writes = log.filter(
            l => l.method !== 'GET' && l.path !== '/notes/preview.json',
          );
          assert.equal(writes.length, 1, 'one request');
          assert.equal(writes[0].method, 'PUT');
          assert.equal(writes[0].path, '/posts/123.json');
          const post = JSON.parse(writes[0].body).post;
          assert.deepEqual(post, {has_embedded_notes: true}, 'the flag alone');
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-flag-draft-restore',
    task: '6.24',
    title:
      'A switched Embed notes value goes into the draft and comes back with it, still pending',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 7, x: 1200, y: 2000, width: 400, height: 300, body: 'old'},
          ],
        },
        async ({page, context, log, errors}) => {
          await gotoPost(page);
          await enterActive(page);
          await tapArcItem(page, 'embed');
          await tapArcConfirm(page);
          await page.waitForSelector('#dmna-tag-popover.show');
          await page.locator('.dmna-embed-switch-row button').tap();
          await page
            .locator('.dmna-tag-popover-btn[data-action="cancel"]')
            .tap();
          await page.waitForTimeout(250);
          const badge = p =>
            p.evaluate(
              () =>
                document.getElementById('dmna-float-btn').dataset
                  .pendingCount ?? null,
            );
          assert.equal(await badge(page), '1', 'the flag is pending');

          await goHidden(page);
          const saved = await page.evaluate(
            k => JSON.parse(localStorage.getItem(k) || 'null'),
            DRAFT_KEY,
          );
          assert.equal(saved?.embedSwitch, true, 'saved in the draft');

          // OS kill: a new tab opens the post and restores.
          const next = await context.newPage();
          await gotoPost(next);
          await next.waitForSelector('#dmna-toast.show.has-actions');
          await next.locator('#dmna-toast .dmna-toast-btn.is-primary').tap();
          await next.waitForTimeout(800);
          assert.equal(await badge(next), '1', 'still pending after restore');

          // Back in the Edit view; the pending flag still opens Confirm.
          await tapArcConfirm(next);
          await next.waitForSelector('#dmna-tag-popover.show');
          const s = await next.evaluate(() => {
            const pop = document.getElementById('dmna-tag-popover');
            return {
              summary: pop.querySelector('.dmna-tag-popover-summary').innerText,
              on: pop
                .querySelector('.dmna-embed-switch-row')
                .classList.contains('is-on'),
            };
          });
          assert.equal(s.on, true);
          assert.match(s.summary, /Embed notes: Off → On/);
          await next
            .locator('.dmna-tag-popover-btn[data-action="cancel"]')
            .tap();

          const writes = log.filter(
            l => l.method !== 'GET' && l.path !== '/notes/preview.json',
          );
          assert.deepEqual(writes, [], 'nothing sent');
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-rotation-bounds',
    task: '6.25',
    title:
      'A turned note dragged or turned near the edge stays inside on a 412 and a 320 px phone; a turn too large is refused',
    run: async () => {
      const TURNED = {
        id: 51,
        x: 2000 - 500 - 10,
        y: 600,
        width: 500,
        height: 200,
        body: 'Turned<div class="note-box-attributes" style="transform: rotate(20deg); background-color: #ffffff;"></div>',
      };
      const WIDE = {
        id: 52,
        x: 10,
        y: 1500,
        width: 1980,
        height: 150,
        body: 'Wide',
      };
      for (const width of [412, 320]) {
        const previews = [];
        await withPage(
          {
            serverNotes: [TURNED, WIDE],
            contextOptions:
              width === 412 ? {} : {viewport: {width, height: 700}},
            api: {
              'POST /notes/preview.json': (route, req) => {
                const body = JSON.parse(req.postData()).note.body;
                previews.push(body);
                return route.fulfill({
                  json: {sanitized_body: sanitizedBody(body)},
                });
              },
            },
          },
          async ({page, log, errors}) => {
            await gotoPost(page);
            await tapArcItem(page, 'embed');
            await page.waitForTimeout(300);
            const outOfBounds = () =>
              page.evaluate(() =>
                document
                  .querySelector(
                    '#dmna-embed-layer .dmna-embed-box[data-note-id="51"]',
                  )
                  .classList.contains('out-of-bounds'),
              );
            assert.equal(
              await outOfBounds(),
              true,
              `${width}: the server's copy is out of bounds to begin with`,
            );

            // A drag pulls it in, short of the right edge.
            await selectNote(page, 51);
            const c = await center(page, '.dmna-note-box[data-note-id="51"]');
            await touchDrag(page, c, {x: 40, y: 0});
            await page.waitForTimeout(300);
            assert.equal(await outOfBounds(), false, `${width}: after a drag`);

            // Turning further near the edge keeps it in.
            await openRow(page, ['box', 'rotate']);
            for (let i = 0; i < 5; i++) {
              await tapOn(page, '.dmna-rotate-step[data-step="1"]');
            }
            await page.waitForTimeout(200);
            assert.match((await rotateState(page, 51)).text, /rotate\(25deg\)/);
            assert.equal(await outOfBounds(), false, `${width}: after turns`);
            await page
              .locator('.dmna-popover-btn[data-action="confirm"]')
              .tap();
            await page.waitForTimeout(200);

            // A box too wide to turn at all.
            await selectNote(page, 52);
            await openRow(page, ['box', 'rotate']);
            await typeAngle(page, '10');
            const s = await rotateState(page, 52);
            assert.equal(
              s.toast,
              '⚠️ Box too large to turn that far — make it smaller first',
            );
            assert.ok(!s.text.includes('rotate('), s.text);
            await closePopover(page);

            await tapArcConfirm(page);
            await submitConfirmPopover(page);
            await page.waitForFunction(() =>
              document.body.classList.contains('dmna-send-success'),
            );
            const put = log.find(
              r => r.method === 'PUT' && r.path === '/notes/51.json',
            );
            assert.ok(put, 'the turned note was sent');
            const sent = JSON.parse(put.body).note;
            assert.ok(
              sent.x + sent.width <= 2000 - Math.ceil((2 * 2000) / 320),
              `${width}: x ${sent.x} keeps the margin`,
            );
            assert.equal(sent.width, 500);
            assert.deepEqual(errors, []);
          },
        );
      }
    },
  },
  {
    name: 'edit-view-keeps-rotated-note-in',
    task: '6.25',
    title:
      'In the Edit view too, a turned note dragged or resized to the right edge stops where Danbooru leaves it; a plain note reaches the edge',
    run: () =>
      withPage(
        {
          serverNotes: [
            {
              id: 51,
              x: 900,
              y: 600,
              width: 500,
              height: 200,
              body: 'Turned<div class="note-box-attributes" style="transform: rotate(20deg); background-color: #ffffff;"></div>',
            },
            {id: 52, x: 900, y: 1400, width: 500, height: 200, body: 'Plain'},
            {
              id: 53,
              x: 900,
              y: 2100,
              width: 500,
              height: 200,
              body: 'Grown<div class="note-box-attributes" style="transform: rotate(20deg);"></div>',
            },
          ],
        },
        async ({page, log, errors}) => {
          await gotoPost(page);
          await enterActive(page);
          const commit = async () => {
            await page
              .locator('.dmna-popover-btn[data-action="confirm"]')
              .tap();
            await page.waitForTimeout(200);
          };

          // Far past the right edge: 250 CSS px is over 1200 image px.
          for (const id of [51, 52]) {
            await selectNote(page, id);
            const c = await center(
              page,
              `.dmna-note-box[data-note-id="${id}"]`,
            );
            await touchDrag(page, c, {x: 250, y: 0});
            await page.waitForTimeout(300);
            await commit();
          }
          await selectNote(page, 53);
          const handle = await center(
            page,
            '.dmna-note-box[data-note-id="53"] .dmna-handle-se',
          );
          await touchDrag(page, handle, {x: 250, y: 0});
          await page.waitForTimeout(300);
          await commit();

          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-send-success'),
          );
          const sent = id =>
            JSON.parse(
              log.find(
                r => r.method === 'PUT' && r.path === `/notes/${id}.json`,
              ).body,
            ).note;
          // Danbooru's margin: 2 px of the image drawn 320 wide.
          const margin = (2 * 2000) / 320;
          const reach = (w, h) => {
            const a = (20 * Math.PI) / 180;
            return (w * Math.cos(a) + h * Math.sin(a)) / 2;
          };

          const plain = sent(52);
          assert.equal(plain.x + plain.width, 2000, 'a plain note: the edge');

          const turned = sent(51);
          assert.equal(turned.width, 500);
          assert.equal(turned.y, 600, 'moved sideways only');
          const right = turned.x + 250 + reach(500, 200);
          assert.ok(
            right <= 2000 - margin,
            `the turned corner ${right} keeps the margin`,
          );
          assert.ok(right > 2000 - margin - 30, `and went as far as it may`);

          const grown = sent(53);
          assert.equal(grown.x, 900, 'a resize keeps the pinned corner');
          assert.ok(grown.width > 500, `grew: ${grown.width}`);
          const grownRight =
            grown.x + grown.width / 2 + reach(grown.width, grown.height);
          assert.ok(
            grownRight <= 2000 - margin,
            `the grown corner ${grownRight} keeps the margin`,
          );
          assert.ok(
            grownRight > 2000 - margin - 30,
            'and grew as far as it may',
          );
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'order-tab-follows-drag',
    task: '6.33',
    title:
      'Dragging a note onto another turns the Order tab on, and dragging it away turns it off, without touching the text',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 81, x: 200, y: 600, width: 400, height: 300, body: 'Left'},
            {id: 82, x: 1200, y: 600, width: 400, height: 300, body: 'Right'},
          ],
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 81);
          await openRow(page, ['box', 'color']);
          const orderOff = () =>
            page.evaluate(
              () =>
                document.querySelector('.dmna-row-tab[data-row="order"]')
                  .disabled,
            );
          assert.equal(await orderOff(), true, 'apart: Order is off');

          const step = await page.evaluate(
            () =>
              (1000 *
                document.getElementById('image').getBoundingClientRect()
                  .width) /
              2000,
          );
          let c = await center(page, '.dmna-note-box[data-note-id="81"]');
          await touchDrag(page, c, {x: step, y: 0});
          await page.waitForTimeout(300);
          assert.equal(await orderOff(), false, 'dragged onto the other: on');

          await openRow(page, ['box', 'order']);
          const rows = await page.$$eval('.dmna-order-row', r =>
            r.map(e => e.dataset.noteId),
          );
          assert.deepEqual([...rows].sort(), ['81', '82'], 'both listed');

          await openRow(page, ['box', 'color']);
          c = await center(page, '.dmna-note-box[data-note-id="81"]');
          await touchDrag(page, c, {x: -step, y: 0});
          await page.waitForTimeout(300);
          assert.equal(await orderOff(), true, 'dragged away: off again');
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'embed-text-row-starts-at-text',
    task: '6.32',
    title:
      'Text › Text shows the line the note’s text starts on first (row opened, note opened); the corner picks stand around the drawn box',
    run: () => {
      const SETTINGS =
        '<div class="note-box-attributes" style="background-color: #ffffff; border-radius: 25px; transform: rotate(-4deg); justify-content: flex-start; align-items: flex-end;"></div>';
      const LINES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
      return withPage(
        {
          serverNotes: [
            {
              id: 81,
              x: 150,
              y: 250,
              width: 600,
              height: 400,
              body: `Plain first${SETTINGS}`,
            },
            {
              id: 82,
              x: 1100,
              y: 250,
              width: 600,
              height: 400,
              body: `${SETTINGS}<div style="font-size: 130%; text-align: left; white-space: nowrap;">${LINES.join('\n')}</div>`,
            },
          ],
          page: {embedded: true},
          api: {
            'POST /notes/preview.json': (route, req) =>
              route.fulfill({
                json: {
                  sanitized_body: sanitizedBody(
                    JSON.parse(req.postData()).note.body,
                  ),
                },
              }),
          },
        },
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          // Where `word` stands in the textarea's view, in lines: a
          // probe with the textarea's wrapping says how far down it is.
          const textLine = word =>
            page.evaluate(word => {
              const ta = document.getElementById('dmna-popover-input');
              const cs = getComputedStyle(ta);
              const probe = document.createElement('div');
              for (const prop of [
                'font-family',
                'font-size',
                'font-weight',
                'line-height',
                'letter-spacing',
                'padding-left',
                'padding-right',
                'overflow-wrap',
                'word-break',
              ]) {
                probe.style.setProperty(prop, cs.getPropertyValue(prop));
              }
              probe.style.cssText += `;position:absolute;visibility:hidden;white-space:pre-wrap;box-sizing:content-box;width:${ta.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)}px`;
              const at = ta.value.indexOf(word);
              const span = document.createElement('span');
              span.textContent = word;
              probe.append(ta.value.slice(0, at), span);
              ta.parentElement.appendChild(probe);
              const line = parseFloat(cs.lineHeight);
              const down =
                span.getBoundingClientRect().top -
                probe.getBoundingClientRect().top;
              probe.remove();
              return {
                scrollTop: ta.scrollTop,
                line: (Math.floor(down / line) * line - ta.scrollTop) / line,
                mirror: document.getElementById('dmna-popover-highlight')
                  .childNodes.length,
              };
            }, word);

          await selectNote(page, 82);
          await openRow(page, ['box', 'corners']);
          const picks = await page.evaluate(() => {
            const rect = e => {
              const r = e.getBoundingClientRect();
              return {l: r.left, t: r.top, r: r.right, b: r.bottom};
            };
            const out = {
              shape: rect(document.querySelector('.dmna-corner-shape')),
              link: document.querySelector('.dmna-corner-link').offsetHeight,
            };
            for (const b of document.querySelectorAll('.dmna-corner-pick')) {
              out[b.dataset.pick] = rect(b);
            }
            return out;
          });
          const {shape} = picks;
          const near = (a, b) => assert.ok(Math.abs(a - b) <= 3, `${a} ~ ${b}`);
          near(picks.tl.r, shape.l);
          near(picks.tl.b, shape.t);
          near(picks.br.l, shape.r);
          near(picks.br.t, shape.b);
          near(picks.t.b, shape.t);
          near(picks.l.r, shape.l);
          assert.ok(picks.tl.r < picks.t.l, 'corner and side picks overlap');
          assert.ok(picks.tl.b < picks.l.t, 'corner and side picks overlap');
          assert.ok(picks.t.r < picks.tr.l, 'side and corner picks overlap');
          assert.equal(picks.link, 44);

          await openRow(page, ['text', 'text']);
          await page.waitForTimeout(150);
          const opened = await textLine('one');
          assert.ok(opened.scrollTop > 0, 'the text row did not scroll');
          assert.ok(
            opened.line > -0.6 && opened.line < 0.6,
            `text starts on line ${opened.line} of the view`,
          );
          assert.equal(opened.mirror, 0, 'the measuring left marks behind');

          // Opening another note on the text row does the same; a note
          // that starts with its text stays at the top.
          await page.keyboard.press('Escape');
          await page.waitForTimeout(200);
          await selectNote(page, 81);
          assert.equal((await textLine('Plain')).scrollTop, 0);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(200);
          await selectNote(page, 82);
          await page.waitForTimeout(150);
          const reopened = await textLine('one');
          assert.ok(reopened.scrollTop > 0, 'reopening did not scroll');
          assert.ok(reopened.line > -0.6 && reopened.line < 0.6);
          assert.deepEqual(errors, []);
        },
      );
    },
  },
  {
    name: 'popover-drag-keeps-page',
    task: '6.32',
    title:
      'A touch drag that starts in an Embed row, or in the note text scrolled to its end, does not scroll the page; one on the tab header still does',
    run: async () => {
      const BOX =
        '<div class="note-box-attributes" style="background-color: #ffeecc; border-radius: 1em;"></div>';
      const LONG = Array.from({length: 14}, (_, i) => `line ${i + 1}`).join(
        '\n',
      );
      const serverNotes = [
        {id: 91, x: 1100, y: 250, width: 600, height: 400, body: LONG + BOX},
      ];
      const state = page =>
        page.evaluate(() => {
          const ta = document.getElementById('dmna-popover-input');
          return {
            page: window.scrollY,
            text: ta.scrollTop,
            textEnd: ta.scrollHeight - ta.clientHeight,
          };
        });
      /** Drags up from a point of `selector`; how far the page went. */
      const dragUp = async (page, selector, at) => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(150);
        const r = await page.locator(selector).first().boundingBox();
        await touchDrag(
          page,
          {x: r.x + r.width * at[0], y: r.y + r.height * at[1]},
          {x: 0, y: -100},
        );
        await page.waitForTimeout(300);
        return (await state(page)).page;
      };
      const textToEnd = async page => {
        for (let i = 0; i < 6; i++) {
          const s = await state(page);
          if (s.text >= s.textEnd - 1) {
            return;
          }
          await dragUp(page, '#dmna-popover-input', [0.5, 0.8]);
        }
        assert.fail('the note text never reached its end');
      };

      await withPage(
        {serverNotes, page: {embedded: true}},
        async ({page, errors}) => {
          await gotoPost(page);
          await tapArcItem(page, 'embed');
          await page.waitForTimeout(300);
          await selectNote(page, 91);
          await openRow(page, ['box', 'corners']);
          const pane = '.dmna-embed-pane[data-row="corners"]';
          assert.equal(await dragUp(page, pane, [0.6, 0.95]), 0, 'pane gap');
          assert.equal(
            await dragUp(
              page,
              '.dmna-corner-pick[data-pick="all"]',
              [0.5, 0.5],
            ),
            0,
            'a button in the row',
          );
          assert.ok(
            (await dragUp(page, '#dmna-popover-embed-header', [0.5, 0.5])) > 50,
            'the tab header no longer scrolls the page',
          );
          await openRow(page, ['text', 'text']);
          await page.evaluate(() => {
            document.getElementById('dmna-popover-input').scrollTop = 0;
          });
          assert.equal(
            await dragUp(page, '#dmna-popover-input', [0.5, 0.8]),
            0,
          );
          assert.ok((await state(page)).text > 50, 'the text did not scroll');
          await textToEnd(page);
          assert.equal(
            await dragUp(page, '#dmna-popover-input', [0.5, 0.8]),
            0,
            'text at its end',
          );
          assert.deepEqual(errors, []);
        },
      );
      await withPage({serverNotes}, async ({page, errors}) => {
        await gotoPost(page);
        await enterActive(page);
        await page.waitForTimeout(300);
        await selectNote(page, 91);
        await textToEnd(page);
        assert.equal(
          await dragUp(page, '#dmna-popover-input', [0.5, 0.8]),
          0,
          'Edit view, text at its end',
        );
        assert.deepEqual(errors, []);
      });
    },
  },
  {
    name: 'confirm-locks-the-image',
    task: '6.33',
    title:
      'While the Confirm popover is up a tap on the image selects and makes nothing; its summary names the notes that only got a box on a line of their own',
    run: () =>
      withPage({serverNotes: PRESET_NOTES}, async ({page, log, errors}) => {
        const read = () =>
          page.evaluate(() => ({
            boxes: document.querySelectorAll('.dmna-note-box').length,
            active: document.querySelectorAll('.dmna-note-box.is-active')
              .length,
            popover: !!document.querySelector('#dmna-popover.show'),
            chooser: !!document.querySelector('#dmna-note-chooser.is-open'),
            hint: (() => {
              const h = document.getElementById('dmna-create-hint');
              return !!h && getComputedStyle(h).display !== 'none';
            })(),
          }));
        /** A point on the image that nothing of the script covers. */
        const freePoint = () =>
          page.evaluate(() => {
            const r = document.getElementById('image').getBoundingClientRect();
            for (let fy = 0.9; fy > 0.3; fy -= 0.05) {
              for (let fx = 0.1; fx < 0.95; fx += 0.05) {
                const x = r.left + r.width * fx;
                const y = r.top + r.height * fy;
                if (y < 4 || y > innerHeight - 4) continue;
                if (document.elementFromPoint(x, y)?.id === 'image') {
                  return {x, y};
                }
              }
            }
            return null;
          });
        const boxPoint = id =>
          page.evaluate(noteId => {
            const el = document.querySelector(
              `.dmna-note-box[data-note-id="${noteId}"]`,
            );
            const r = el.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            return document.elementFromPoint(x, y) === el ? {x, y} : null;
          }, id);

        await gotoPost(page);
        await tapArcItem(page, 'embed');
        await page.waitForTimeout(300);
        await selectNote(page, 71);
        await openRow(page, ['box', 'presets']);
        await tapOn(page, '.dmna-preset-btn[data-action="apply"]');
        await page.waitForSelector('#dmna-toast.show .dmna-toast-btn');
        await page
          .locator('#dmna-toast .dmna-toast-btn', {hasText: 'Apply'})
          .tap();
        await page.waitForTimeout(150);
        await tapOn(page, '.dmna-popover-btn[data-action="confirm"]');
        await page.waitForSelector('#dmna-popover:not(.show)', {
          state: 'attached',
        });

        await tapArcConfirm(page);
        await page.waitForSelector('#dmna-tag-popover.show');
        const summary = await page.evaluate(
          () => document.querySelector('.dmna-tag-popover-summary').innerText,
        );
        assert.match(summary, /Box added: 2 notes/);
        assert.doesNotMatch(summary, /Edited/, 'not counted as edits');
        const before = await read();
        assert.equal(before.active, 0);

        // A tap on a note and one on the bare image, behind the popover.
        const onBox = (await boxPoint(74)) ?? (await boxPoint(72));
        assert.ok(onBox, 'a box to tap');
        await page.touchscreen.tap(onBox.x, onBox.y);
        await page.waitForTimeout(250);
        assert.deepEqual(await read(), before, 'a box tap does nothing');
        const bare = await freePoint();
        assert.ok(bare, 'bare image to tap');
        await page.touchscreen.tap(bare.x, bare.y);
        await page.waitForTimeout(250);
        assert.deepEqual(await read(), before, 'an image tap does nothing');
        assert.ok(
          await page.evaluate(
            () => !!document.querySelector('#dmna-tag-popover.show'),
          ),
          'the Confirm popover is still up',
        );

        // Cancel: the image takes taps again.
        await page.locator('.dmna-tag-popover-btn[data-action="cancel"]').tap();
        await page.waitForTimeout(250);
        await selectNote(page, 74);
        assert.equal((await read()).active, 1);
        assert.deepEqual(
          log.filter(
            r => r.method !== 'GET' && !r.path.startsWith('/notes/preview'),
          ),
          [],
          'nothing sent',
        );
        assert.deepEqual(errors, []);
      }),
  },
];
