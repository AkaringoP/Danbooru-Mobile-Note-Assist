// Live-copy check (Task 6.28): `node e2e/live.mjs [post id ...]` after a
// build. Not part of `npm run e2e` or CI: it reads the live site.
//
// For each post (default: SAMPLE, one post per kind of embedded note),
// the page, its stylesheets, scripts and fonts and the JSON the script
// asks for are fetched with plain GETs (curl, a generic user agent, half
// a second apart). The browser opens that copy and never contacts the
// site itself: every request goes through the route below, anything but
// a GET is refused, and the image is a grid of the same size (the image
// host is not reachable from here). A headless browser on the site gets
// Cloudflare's bot check, which this does not try to get past.
//
// Danbooru's own notes.js draws the notes; the built userscript (loaded
// at DOMContentLoaded, as Tampermonkey would) draws the Embed preview.
// Each post is compared on a phone, widened to 600 px and on a 1280 px
// desktop, by value (embed-match.js) and by pixel. Exits 1 on any
// difference. DMNA_SHOTS=<dir> keeps a JSON report and the shots of
// every comparison that differs.

import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, devices} from 'playwright';
import {tapArcItem} from './lib.mjs';
import {
  EMBED_MATCH,
  HIDE_SCRIPT_MARKS,
  noteShot,
  pixelDiff,
  waitForPreviews,
} from './match.mjs';

const ORIGIN = 'https://danbooru.donmai.us';
const USER_AGENT = 'embed-notes-check/1.0';
const DIST =
  process.env.DMNA_DIST ||
  fileURLToPath(new URL('../dist/MobileNoteAssist.user.js', import.meta.url));
// Stylesheets, scripts and fonts are kept between runs; pages and JSON
// are fetched afresh each run.
const CACHE = process.env.DMNA_LIVE_CACHE || join(tmpdir(), 'dmna-live-cache');
const ASSET = /\.(css|js|woff2?|ttf|otf|svg|png|ico|webp)$/;
const SHOTS = process.env.DMNA_SHOTS;

/** Rating general posts from the Task 6.2 survey, one per kind of note. */
const SAMPLE = [
  [12721788, 'plain'],
  [12744172, 'bubble'],
  [12738279, 'rotate'],
  [12619757, 'rotate_big'],
  [12691902, 'level'],
  [12443375, 'wrap'],
  [12732425, 'font_px'],
  [12718094, 'font_pct'],
  [12685917, 'font_em'],
  [10448493, 'font_tag'],
  [12725404, 'corners'],
  [12607881, 'radius_em'],
  [12638779, 'radius_pct'],
  [12378327, 'position'],
  [12106812, 'text_align'],
  [12615686, 'markup'],
  [11321629, 'bg_short'],
  [12711428, 'spacing'],
  [12703032, 'shadow'],
  [12693143, 'flag_only'],
  [11137018, 'attr_nostyle'],
  [5426966, 'many92'],
  [9556588, 'many90'],
];

const VIEWS = [
  {name: 'phone', options: devices['Pixel 7'], widen: true},
  {
    name: 'desktop',
    options: {
      viewport: {width: 1280, height: 900},
      deviceScaleFactor: 1,
      hasTouch: true,
    },
  },
];

/** Set when Cloudflare answered with its check: nothing more is fetched. */
let cloudflare = null;

const pause = ms =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const fresh = new Map();
let gets = 0;

/** A plain GET of a same-origin URL, cached as described above. */
function get(url) {
  if (cloudflare) {
    throw new Error(cloudflare);
  }
  const asset = ASSET.test(new URL(url).pathname);
  if (!asset && fresh.has(url)) {
    return fresh.get(url);
  }
  mkdirSync(CACHE, {recursive: true});
  const key = createHash('sha1').update(url).digest('hex');
  const body = join(CACHE, `${key}.body`);
  const head = join(CACHE, `${key}.head`);
  if (!asset || !existsSync(body)) {
    // prettier-ignore
    execFileSync('curl', ['-s', '--max-time', '60', '-A', USER_AGENT,
      '-D', head, '-o', body, url]);
    gets++;
    pause(500);
  }
  const headers = readFileSync(head, 'utf8');
  const status = Number(headers.match(/^HTTP\/[\d.]+ (\d+)/m)?.[1] ?? 0);
  if (/^cf-mitigated:\s*challenge/im.test(headers)) {
    cloudflare = `Cloudflare asked for a check on ${url}`;
    throw new Error(cloudflare);
  }
  const response = {
    status,
    contentType:
      headers.match(/^content-type:\s*(.+)$/im)?.[1].trim() ??
      'application/octet-stream',
    body: readFileSync(body),
  };
  if (!asset) {
    fresh.set(url, response);
  }
  return response;
}

const grid = (w, h) => {
  const step = Math.max(40, Math.round(w / 12));
  let lines = '';
  for (let x = 0; x <= w; x += step) {
    lines += `<line x1="${x}" y1="0" x2="${x}" y2="${h}"/>`;
  }
  for (let y = 0; y <= h; y += step) {
    lines += `<line x1="0" y1="${y}" x2="${w}" y2="${y}"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" ` +
    `viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#c9d3dd"/>` +
    `<g stroke="#9aa8b8" stroke-width="${Math.max(2, w / 400)}">${lines}</g></svg>`
  );
};

/** The post page with the userscript added, and the image's size. */
function postPage(id) {
  const page = get(`${ORIGIN}/posts/${id}`);
  if (page.status !== 200) {
    throw new Error(`GET /posts/${id}: ${page.status}`);
  }
  const html = page.body.toString('utf8');
  const size = html.match(
    /class="[^"]*image-container[^"]*"[^>]*?data-width="(\d+)"[^>]*?data-height="(\d+)"/,
  );
  const bundle = readFileSync(DIST, 'utf8').replace(
    /<\/script>/g,
    '<\\/script>',
  );
  const script =
    "<script>document.addEventListener('DOMContentLoaded', () => {\n" +
    `${bundle}\n});</script>`;
  return {
    html: html.replace(/<\/body>/i, `${script}</body>`),
    width: Number(size?.[1] ?? 1000),
    height: Number(size?.[2] ?? 1000),
  };
}

async function checkPost(browser, [id, kind], view, refused) {
  let post;
  try {
    post = postPage(id);
  } catch (err) {
    return [{id, kind, errors: [], where: view.name, fatal: err.message}];
  }
  const {html, width, height} = post;
  const context = await browser.newContext({...view.options, locale: 'en-US'});
  await context.route('**/*', (route, req) => {
    const url = new URL(req.url());
    if (req.method() !== 'GET') {
      refused.push(`${req.method()} ${url.host}${url.pathname}`);
      return route.abort();
    }
    if (url.host === 'cdn.donmai.us' && req.resourceType() === 'image') {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: grid(width, height),
      });
    }
    if (
      url.host !== 'danbooru.donmai.us' ||
      url.pathname.startsWith('/cdn-cgi/')
    ) {
      return route.abort();
    }
    if (url.pathname === `/posts/${id}`) {
      return route.fulfill({contentType: 'text/html', body: html});
    }
    try {
      const r = get(url.href);
      return route.fulfill({
        status: r.status || 200,
        contentType: r.contentType,
        body: r.body,
      });
    } catch {
      return route.abort();
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message ?? e)));
  const results = [];
  try {
    await page.goto(`${ORIGIN}/posts/${id}`, {
      waitUntil: 'load',
      timeout: 60_000,
    });
    await page.waitForSelector('#dmna-float-btn', {timeout: 20_000});
    const count = await page.evaluate(
      () => document.querySelectorAll('#notes article').length,
    );
    await page.waitForFunction(
      n =>
        document.querySelectorAll(
          '.note-container > .embedded-notes > .note-box',
        ).length === n,
      count,
      {timeout: 20_000},
    );
    await page.addStyleTag({content: HIDE_SCRIPT_MARKS});
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const native = await noteShot(page);
    await tapArcItem(page, 'embed');
    await waitForPreviews(page, count);
    results.push({
      where: view.name,
      values: await page.evaluate(EMBED_MATCH),
      native,
      ours: await noteShot(page),
    });
    if (view.widen) {
      await page.setViewportSize({width: 600, height: 915});
      await page.waitForTimeout(600);
      const values = await page.evaluate(EMBED_MATCH);
      const ours = await noteShot(page);
      await tapArcItem(page, 'embed');
      await page.waitForFunction(
        () => !document.body.classList.contains('dmna-mode-active'),
      );
      await page.waitForTimeout(300);
      results.push({
        where: 'widened to 600',
        values,
        native: await noteShot(page),
        ours,
      });
    }
    for (const r of results) {
      r.pixels = await pixelDiff(page, r.native, r.ours);
    }
  } catch (err) {
    results.push({
      where: view.name,
      fatal: String(err.message ?? err).split('\n')[0],
    });
  } finally {
    await context.close();
  }
  return results.map(r => ({id, kind, errors, ...r}));
}

const ids = process.argv.slice(2);
const posts = ids.length
  ? ids.map(id => SAMPLE.find(([s]) => String(s) === id) ?? [Number(id), ''])
  : SAMPLE;
const browser = await chromium.launch();
const refused = [];
const report = [];
let failed = 0;
try {
  for (const view of VIEWS) {
    for (const post of posts) {
      if (cloudflare) {
        break;
      }
      for (const r of await checkPost(browser, post, view, refused)) {
        const v = r.values;
        const ok = !r.fatal && !v.error && !v.differences.length && !r.pixels;
        if (r.fatal && cloudflare) {
          r.fatal = cloudflare;
        }
        failed += ok ? 0 : 1;
        const what = r.fatal
          ? `FAILED ${r.fatal}`
          : v.error
            ? v.error
            : `${v.compared} notes` +
              (v.skipped.length ? `, ${v.skipped.length} skipped` : '') +
              ` · values ${v.differences.length ? `${v.differences.length} differ` : 'ok'}` +
              ` · pixels ${r.pixels || 'ok'}`;
        console.log(
          `${ok ? 'ok  ' : 'DIFF'}  ${String(r.id).padEnd(9)}${r.kind.padEnd(13)}` +
            `${r.where.padEnd(15)}${what}` +
            (r.errors.length ? ` · page errors: ${r.errors.length}` : ''),
        );
        for (const d of v?.differences ?? []) {
          console.log(
            `      note ${d.note} ${d.what}: ${d.danbooru} → ${d.embed}`,
          );
        }
        if (SHOTS && !ok && r.native) {
          const name = `${r.id}-${r.where.replace(/\W+/g, '-')}`;
          writeFileSync(
            join(SHOTS, `${name}-native.png`),
            Buffer.from(r.native, 'base64'),
          );
          writeFileSync(
            join(SHOTS, `${name}-ours.png`),
            Buffer.from(r.ours, 'base64'),
          );
        }
        report.push({...r, native: undefined, ours: undefined});
      }
      pause(1500);
    }
  }
} finally {
  await browser.close();
}
if (cloudflare) {
  console.log(`${cloudflare}: stopped, nothing more was fetched`);
  failed++;
}
if (SHOTS) {
  writeFileSync(
    join(SHOTS, 'live-report.json'),
    JSON.stringify(report, null, 1),
  );
}
console.log(
  `\n${report.length - failed} of ${report.length} comparisons match · ` +
    `${gets} GETs made · ${refused.length} other requests refused`,
);
process.exit(failed ? 1 : 0);
