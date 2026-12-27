/**
 * Shared e2e harness. Serves a mock Danbooru post page on the real
 * origin via route interception, injects the built userscript at
 * document-end, and mocks the JSON endpoints the script calls.
 *
 * Nothing here reaches the network: every request to
 * danbooru.donmai.us is fulfilled by `context.route`.
 */

import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium, devices} from 'playwright';

const DIST =
  process.env.DMNA_DIST ||
  fileURLToPath(new URL('../dist/MobileNoteAssist.user.js', import.meta.url));

const ORIGIN = 'https://danbooru.donmai.us';
const POST_URL = `${ORIGIN}/posts/123`;
export const DRAFT_KEY = 'dmna_draft_123';
const IMAGE_WIDTH = 2000;
const IMAGE_HEIGHT = 2800;

const userscripts = new Map();
function loadUserscript(path = DIST) {
  if (!userscripts.has(path)) {
    userscripts.set(path, readFileSync(path, 'utf8'));
  }
  return userscripts.get(path);
}

const NATIVE_NOTES = readFileSync(
  fileURLToPath(new URL('./native-notes.js', import.meta.url)),
  'utf8',
);

/**
 * Danbooru's own button rules (common/buttons.scss, dark theme colors).
 * They match every \`button\` on the page, the script's included, and the
 * state rules outrank a class. The state rules sit in their own sheet
 * (#danbooru-button-states) so a scenario can switch them off to compare.
 */
const DANBOORU_BUTTON_BASE_CSS = `
:root{--form-button-text-color:#1e1e2c;--form-button-disabled-text-color:#777892;
--form-button-background:#d1d1da;--form-button-border-color:#9192a7;
--form-button-hover-background:#f6f6f8;--form-button-hover-box-shadow-color:#777892;
--form-button-active-background:#ababbc}
input[type="button"],input[type="submit"],button{border-radius:3px;padding:.25em 1em;
cursor:pointer;border-color:var(--form-button-border-color);
background-color:var(--form-button-background);color:var(--form-button-text-color)}`;
const DANBOORU_BUTTON_STATE_CSS = `
input[type="button"]:disabled,input[type="submit"]:disabled,button:disabled{cursor:wait;
background-color:var(--form-button-hover-background);
color:var(--form-button-disabled-text-color)}
input[type="button"]:not(:disabled):hover,input[type="submit"]:not(:disabled):hover,
button:not(:disabled):hover{box-shadow:0 0 2px var(--form-button-hover-box-shadow-color);
background-color:var(--form-button-hover-background)}
input[type="button"]:not(:disabled):active,input[type="submit"]:not(:disabled):active,
button:not(:disabled):active{box-shadow:0 0 2px var(--form-button-hover-box-shadow-color);
background-color:var(--form-button-active-background)}`;

/**
 * The parts of Danbooru's site CSS that reach the image and its notes,
 * compiled by hand: base/010_reset.scss, the body font, posts.scss's
 * `.image-container`, `.fit-width`, and all of specific/notes.scss with
 * the light theme's note colors.
 */
const DANBOORU_PAGE_CSS = `
html{text-size-adjust:none;--text-md:.875rem;
--body-font:"Verdana","Helvetica",sans-serif;--monospace-font:monospace;
--default-border-color:#e8e8ec;
--shadow-lg:0 10px 15px -3px rgb(0 0 0 / 10%),0 4px 6px -2px rgb(0 0 0 / 5%);
--body-background-color:#ffffff;--text-color:#000000;
--note-body-background:#ffffee;--note-body-text-color:#000000;
--note-body-border-color:#000000;--note-box-border-color:#000000;
--note-box-shadow:0 0 0 1px white;--unsaved-note-box-border-color:#ff5a5b;
--movable-note-box-border-color:#0075f8;--note-preview-border-color:#ff5a5b;
--note-preview-background:var(--note-body-background);
--note-highlight-color:#0075f8;--note-tn-color:#9192a7}
html,body{height:100%}
*,::before,::after{box-sizing:border-box;border-width:0;border-style:solid;
border-color:var(--default-border-color)}
body,h1,h2,h3,h4,h5,h6,p,ul,ol,li,blockquote,pre,dl,dd,menu,input{margin:0}
ol,ul,menu{padding:0;list-style:none}
table{border-collapse:collapse}
input,select,textarea,button{color:inherit;font-family:inherit;font-size:inherit;
font-style:inherit;font-weight:inherit;line-height:inherit}
img,svg,video,canvas,iframe{display:block;vertical-align:middle}
body{font-family:var(--body-font);font-size:var(--text-md);line-height:1.25em}
.image-container{margin:1em 0 .5em;image-orientation:from-image}
.fit-width{max-width:100%;height:auto !important}
.note-container{display:inline-block;position:relative;box-sizing:content-box}
.note-container.hide-notes .note-box{visibility:hidden}
.note-container div.embedded-notes{position:absolute;inset:0;overflow:hidden;
contain:paint;pointer-events:none;z-index:100}
.note-container div.embedded-notes div.note-box{pointer-events:auto}
.note-container div.note-body{display:none;position:absolute;font-size:14px;
border:1px solid var(--note-body-border-color);
background:var(--note-body-background);color:var(--note-body-text-color);
box-shadow:var(--shadow-lg);min-width:140px;width:min-content;min-height:1em;
line-height:1.25;cursor:pointer;padding:4px;z-index:150;
overflow-wrap:break-word;overflow-y:hidden}
${noteMarkupCss()}
.note-container div.note-box{display:flex;justify-content:center;
align-items:center;text-align:center;position:absolute;
border:1px solid var(--note-box-border-color);min-width:5px;min-height:5px;
width:100px;height:100px;cursor:move;background:var(--note-body-background);
box-shadow:var(--shadow-lg);line-height:1.25;opacity:.5;z-index:100;
box-sizing:content-box;font-size:var(--note-font-size)}
.note-container div.note-box:hover{z-index:200}
.note-container div.note-box.unsaved{border:1px solid var(--unsaved-note-box-border-color)}
.note-container div.note-box.movable{border:1px solid var(--movable-note-box-border-color)}
.note-container div.note-box.embedded{color:var(--note-body-text-color);
border:1px solid transparent;opacity:1;box-shadow:none}
.note-container div.note-box.embedded:hover{
border:1px solid var(--note-box-border-color);box-shadow:var(--note-box-shadow)}
.note-container div.note-box.embedded:hover.editing,
.note-container div.note-box.embedded:hover.movable{opacity:1}
.note-container div.note-box.embedded.editing,
.note-container div.note-box.embedded.movable{opacity:.4}
.note-container div.note-box.embedded.unsaved,
.note-container div.note-box.embedded.out-of-bounds{
border:1px solid var(--unsaved-note-box-border-color)}
.note-container div.note-box.embedded.movable{
border:1px solid var(--movable-note-box-border-color)}
.note-container div.note-box.embedded:not(:hover).level-1{z-index:101}
.note-container div.note-box.embedded:not(:hover).level-2{z-index:102}
.note-container div.note-box.embedded:not(:hover).level-3{z-index:103}
.note-container div.note-box.embedded:not(:hover).level-4{z-index:104}
.note-container div.note-box.embedded:not(:hover).level-5{z-index:105}
.note-container div.note-box.embedded:not(:hover) div.note-resize-handle{
display:none !important}
.note-container div.note-box.note-box-highlighted{
outline:1px solid var(--note-highlight-color)}
.note-container div.note-box div.note-resize-handle{position:absolute;
width:min(16px,40%);height:min(16px,40%)}
.note-container div.note-box div.note-resize-handle-nw{top:0;left:0;
transform:translate(-50%,-50%);cursor:nw-resize}
.note-container div.note-box div.note-resize-handle-se{right:0;bottom:0;
transform:translate(50%,50%);cursor:se-resize;
background:linear-gradient(135deg,transparent calc(50% - .5px),
var(--note-box-border-color) calc(50% + .5px)) top left/50% 50% no-repeat}
@media (pointer:coarse){.note-container div.note-box div.note-resize-handle{
width:min(24px,40%);height:min(24px,40%)}}
div#note-preview{position:absolute;cursor:crosshair;
border:1px solid var(--note-preview-border-color);opacity:.6;display:none;
background:var(--note-preview-background);box-shadow:var(--shadow-lg);
z-index:250;box-sizing:content-box}
div.note-edit-dialog{font-size:.8em}`;

/** notes.scss's rules for the markup inside a note body or embedded box. */
function noteMarkupCss() {
  const scopes = [
    '.note-container div.note-body',
    '.note-container div.note-box.embedded div.note-box-inner-border',
  ];
  const rule = (inner, decl) =>
    scopes
      .flatMap(s => inner.split(',').map(i => (i ? `${s}${i}` : s)))
      .join(',') + `{${decl}}`;
  const lh =
    ' h1, h2, h3, h4, h5, h6, a, span, div, blockquote, p, ul, li, ol, em,' +
    ' strong, small, big, b, i, font, u, s, code, center';
  return [
    rule('', 'box-sizing:content-box'),
    rule(lh, 'line-height:1.25'),
    rule('>:last-child', 'margin-bottom:0'),
    rule(' b, strong', 'font-weight:bold'),
    rule(' i, em', 'font-style:italic'),
    rule(' small', 'font-size:.8em'),
    rule(' code', 'font-family:var(--monospace-font)'),
    rule(' a[rel*="external"]', 'word-break:initial'),
    rule(' tn, .tn', 'font-size:.8em;color:var(--note-tn-color)'),
    rule(' tn', 'display:block;margin-bottom:1em'),
    rule(' ruby rt', 'font-size:.8em'),
    rule(' sub, sup', 'font-size:.75em;line-height:0'),
    rule(' ul', 'margin-left:1em;margin-bottom:1em'),
    rule(' ul ul', 'margin-bottom:0'),
    rule(' ul li', 'list-style-type:disc'),
    rule(' ul li + br', 'display:none'),
  ].join('\n');
}

/** Same-origin mock image, standing in for the post's sample file. */
const MOCK_IMAGE_PATH = '/mock/sample.svg';
const SAMPLE_WIDTH = 850;
const SAMPLE_HEIGHT = Math.round((SAMPLE_WIDTH * IMAGE_HEIGHT) / IMAGE_WIDTH);
const MOCK_IMAGE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" ' +
  `width="${SAMPLE_WIDTH}" height="${SAMPLE_HEIGHT}">` +
  `<rect width="${SAMPLE_WIDTH}" height="${SAMPLE_HEIGHT}" fill="#789"/></svg>`;

const escapeAttr = s =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * A note's body with the line breaks of its text as `<br>`, those
 * inside a tag left alone, as Danbooru's sanitizer returns it
 * (`NoteSanitizer.mark_newlines!`); nothing else is sanitized.
 */
export const sanitizedBody = body =>
  body.replace(/<[a-z/][^>]*>|\r?\n/gi, m => (m[0] === '<' ? m : '<br>'));

/**
 * The post page as posts/show.html.erb lays it out: the image in
 * `section.image-container.note-container` (the sample, scaled down by
 * `.fit-width`), `.embedded-notes` when the post embeds its notes,
 * `#note-preview`, and the notes as `#notes article`s whose content is
 * the sanitized HTML (`html`, else `sanitizedBody` of the body).
 */
function pageHtml({
  fillerNodes = 2500,
  preScript = '',
  imageSrc = '',
  articles = [],
  embedded = false,
  nativeNotes = false,
  userscript = DIST,
} = {}) {
  const src = imageSrc || ORIGIN + MOCK_IMAGE_PATH;
  let filler = '';
  for (let i = 0; i < fillerNodes / 5; i++) {
    filler +=
      '<li class="tag-type-0"><a href="#">?</a> ' +
      `<a class="search-tag" href="#">tag_${i}</a> ` +
      `<span class="post-count">${i}</span><span></span></li>`;
  }
  const notes = articles
    .map(
      a =>
        `<article data-width="${a.width ?? 100}" data-height="${a.height ?? 100}" ` +
        `data-x="${a.x ?? 0}" data-y="${a.y ?? 0}" data-id="${a.id}" ` +
        `data-body="${escapeAttr(a.body)}">${a.html ?? sanitizedBody(a.body)}</article>`,
    )
    .join('');
  const script = loadUserscript(userscript).replace(
    /<\/script>/g,
    '<\\/script>',
  );
  const native = nativeNotes
    ? `<script>${NATIVE_NOTES.replace(/<\/script>/g, '<\\/script>')}</script>`
    : '';
  return `<!doctype html><html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="csrf-token" content="test-token">
<meta name="post-id" content="123">
<meta name="post-has-embedded-notes" content="${embedded}">
<style>${DANBOORU_PAGE_CSS}
${DANBOORU_BUTTON_BASE_CSS}</style>
<style id="danbooru-button-states">${DANBOORU_BUTTON_STATE_CSS}</style>
<script>${preScript}</script>
</head><body>
<header style="height:60px">Danbooru (mock)</header>
<a id="translate" href="/notes/new?note%5Bpost_id%5D=123" data-shortcut="n">Add note</a>
<section class="image-container note-container" data-id="123"
 data-large-width="${SAMPLE_WIDTH}" data-large-height="${SAMPLE_HEIGHT}"
 data-width="${IMAGE_WIDTH}" data-height="${IMAGE_HEIGHT}"
 data-can-have-notes="true" data-file-url="${src}">
<picture><img width="${SAMPLE_WIDTH}" height="${SAMPLE_HEIGHT}" id="image"
 class="fit-width" alt="" src="${src}"></picture>
${embedded ? '<div class="embedded-notes"></div>' : ''}
<div id="note-preview"></div>
</section>
<ul id="tag-list">${filler}</ul>
<div style="height:2000px"></div>
<section id="notes" style="display: none;">${notes}</section>
${native}
<script>${script}</script>
</body></html>`;
}

let sharedBrowser = null;

export async function getBrowser() {
  if (!sharedBrowser) {
    sharedBrowser = await chromium.launch();
  }
  return sharedBrowser;
}

export async function closeBrowser() {
  if (sharedBrowser) {
    await sharedBrowser.close();
    sharedBrowser = null;
  }
}

/**
 * Opens a fresh Pixel 7 context on the shared browser.
 *
 * opts.api: overrides keyed by `${METHOD} ${pathname}` →
 *   (route, request, log) => Promise
 * opts.serverNotes: array returned by GET /notes.json
 * opts.page: {fillerNodes, preScript, imageSrc, articles, embedded,
 *   nativeNotes} — `articles` ({id, body, html?, x?, y?, width?,
 *   height?}, default: serverNotes) become the page's `#notes`;
 *   `embedded` marks the post as embedding its notes (meta tag,
 *   `.embedded-notes`, bit_flags);
 *   `nativeNotes` runs Danbooru's note drawing (native-notes.js);
 *   `userscript` is the path of another bundle to load instead
 * opts.contextOptions: merged over the device descriptor
 * opts.routes: [[url pattern, (route, request) => Promise], …] for
 *   hosts other than the origin (e.g. the image CDN)
 * opts.hold: requests to keep unanswered until `release` — each an
 *   `${METHOD} ${pathname}${search}` prefix (`'GET /notes.json'`,
 *   `'GET /posts/123.json?only=tag_string'`), on any host. A held
 *   request is logged at once and answered as usual once released.
 *
 * Returns {context, page, log, errors, close, release, waitHeld}.
 * `log` collects every non-page request the script made;
 * `release(prefix)` answers what that prefix holds and lets later ones
 * through (no prefix: every hold); `waitHeld(prefix, n = 1)` resolves
 * once n requests wait there.
 */
export async function openPage(opts = {}) {
  const browser = await getBrowser();
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    ...(opts.contextOptions || {}),
  });
  const log = [];
  let nextNoteId = 9000;
  const bitFlags = opts.page?.embedded ? 1 : 0;
  const serverNotes = opts.serverNotes || [];
  const holds = new Map(
    (opts.hold || []).map(prefix => [prefix, {open: false, waiting: []}]),
  );
  const holdFor = req => {
    const url = new URL(req.url());
    const full = `${req.method()} ${url.pathname}${url.search}`;
    for (const [prefix, hold] of holds) {
      if (!hold.open && full.startsWith(prefix)) {
        return new Promise(resolve => hold.waiting.push(resolve));
      }
    }
    return null;
  };
  const release = prefix => {
    for (const [p, hold] of holds) {
      if (prefix === undefined || p === prefix) {
        hold.open = true;
        for (const resolve of hold.waiting.splice(0)) resolve();
      }
    }
  };
  const waitHeld = async (prefix, n = 1) => {
    const hold = holds.get(prefix);
    if (!hold) throw new Error(`not held: ${prefix}`);
    for (let i = 0; hold.waiting.length < n; i++) {
      if (i > 200) throw new Error(`${prefix}: ${hold.waiting.length} held`);
      await new Promise(r => setTimeout(r, 25));
    }
  };
  await context.route(`${ORIGIN}/**`, async (route, req) => {
    const url = new URL(req.url());
    const key = `${req.method()} ${url.pathname}`;
    if (url.pathname === '/posts/123' && req.method() === 'GET') {
      return route.fulfill({
        contentType: 'text/html',
        body: pageHtml({articles: serverNotes, ...opts.page}),
      });
    }
    if (url.pathname === MOCK_IMAGE_PATH && req.method() === 'GET') {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: MOCK_IMAGE_SVG,
      });
    }
    log.push({
      method: req.method(),
      path: url.pathname + url.search,
      body: req.postData(),
    });
    const held = holdFor(req);
    if (held) {
      await held;
    }
    if (opts.api && opts.api[key]) {
      return opts.api[key](route, req, log);
    }
    if (key === 'GET /posts/123.json') {
      if (url.search.includes('tag_string')) {
        return route.fulfill({
          json: {tag_string: '1girl translation_request', bit_flags: bitFlags},
        });
      }
      return route.fulfill({
        json: {
          image_width: IMAGE_WIDTH,
          image_height: IMAGE_HEIGHT,
          bit_flags: bitFlags,
        },
      });
    }
    if (key === 'GET /notes.json') {
      return route.fulfill({json: serverNotes});
    }
    if (key === 'POST /notes.json') {
      const b = JSON.parse(req.postData()).note;
      return route.fulfill({
        status: 201,
        json: {
          id: nextNoteId++,
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          body: b.body,
        },
      });
    }
    if (key === 'PUT /posts/123.json') {
      return route.fulfill({json: {}});
    }
    if (req.method() === 'PUT' || req.method() === 'DELETE') {
      return route.fulfill({status: 204, body: ''});
    }
    if (key === 'GET /favicon.ico') {
      return route.fulfill({status: 204, body: ''});
    }
    return route.fulfill({status: 404, body: 'not mocked'});
  });
  for (const [url, handler] of opts.routes || []) {
    await context.route(url, async (route, req) => {
      const held = holdFor(req);
      if (held) {
        await held;
      }
      return handler(route, req);
    });
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return {
    context,
    page,
    log,
    errors,
    close: () => context.close(),
    release,
    waitHeld,
  };
}

/** Runs `fn` with a fresh page and always closes its context. */
export async function withPage(opts, fn) {
  const handle = await openPage(opts);
  try {
    return await fn(handle);
  } finally {
    await handle.close();
  }
}

export async function center(page, selector) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) {
    throw new Error(`no bounding box for ${selector}`);
  }
  return {x: box.x + box.width / 2, y: box.y + box.height / 2};
}

export async function gotoPost(page) {
  await page.goto(POST_URL);
  await page.waitForSelector('#dmna-float-btn');
}

/** Double-tap the floating button → active mode. */
export async function enterActive(page) {
  const c = await center(page, '#dmna-float-btn');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForTimeout(80);
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForFunction(() =>
    document.body.classList.contains('dmna-mode-active'),
  );
  await page.waitForTimeout(300);
}

/** Tap the image → new box, type text, press the popover's confirm. */
export async function createConfirmedNote(page, text, at = {x: 200, y: 300}) {
  await page.touchscreen.tap(at.x, at.y);
  await page.waitForSelector('#dmna-popover.show');
  await page.locator('#dmna-popover-input').fill(text);
  const c = await center(page, '.dmna-popover-btn[data-action="confirm"]');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForFunction(
    () => !document.querySelector('#dmna-popover.show'),
  );
}

/** Open the arc menu and tap its Confirm item. */
export async function tapArcConfirm(page) {
  // The button stays hidden for 100 ms after a text field loses focus.
  await page.waitForSelector('#dmna-float-btn:not(.dmna-hidden)');
  const c = await center(page, '#dmna-float-btn');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForSelector('#dmna-menu.open');
  await page.waitForTimeout(350);
  const m = await center(page, '.dmna-menu-item[data-action="confirm"]');
  await page.touchscreen.tap(m.x, m.y);
}

/** Opens the arc menu and waits for its items to settle. */
export async function openArcMenu(page) {
  await page.waitForSelector('#dmna-float-btn:not(.dmna-hidden)');
  const c = await center(page, '#dmna-float-btn');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForSelector('#dmna-menu.open');
  await page.waitForTimeout(350);
}

/** Taps an arc menu item: 'confirm', 'edit' or 'embed'. */
export async function tapArcItem(page, action) {
  await openArcMenu(page);
  const m = await center(page, `.dmna-menu-item[data-action="${action}"]`);
  await page.touchscreen.tap(m.x, m.y);
  await page.waitForTimeout(150);
}

/** Tap Submit on the Confirm-time popover. */
export async function submitConfirmPopover(page) {
  await page.waitForSelector('#dmna-tag-popover.show');
  await page.locator('.dmna-tag-popover-btn[data-action="submit"]').tap();
}

/** Fakes `document.visibilityState = 'hidden'` and fires the event. */
export async function goHidden(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      get: () => 'hidden',
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.visibilityState;
  });
}

/** Single-finger touch drag through CDP (generates real pointer events). */
export async function touchDrag(page, from, delta, steps = 20) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{x: from.x, y: from.y}],
  });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: from.x + (delta.x * i) / steps,
          y: from.y + (delta.y * i) / steps,
        },
      ],
    });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
}

/** Pre-script that counts Element#getBoundingClientRect calls. */
export const COUNT_GBCR = `
  window.__gbcr = 0;
  const __g = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    window.__gbcr++;
    return __g.call(this);
  };
`;
