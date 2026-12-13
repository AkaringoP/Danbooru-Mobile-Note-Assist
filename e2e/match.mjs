/**
 * Comparing the Embed preview with Danbooru's own notes, shared by the
 * mock scenario (scenarios/embed.mjs) and the live-copy check (live.mjs).
 *
 * Values: `EMBED_MATCH` is the source of embed-match.js, the console
 * script; `page.evaluate(EMBED_MATCH)` returns its result. Pixels:
 * `noteShot` takes the image and its notes, `pixelDiff` compares two.
 */

import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const EMBED_MATCH = readFileSync(
  fileURLToPath(new URL('./embed-match.js', import.meta.url)),
  'utf8',
);

/**
 * Hides the script's own marks from the shots: the state outlines are
 * not the note, and the floating button, menu and toast sit over the
 * image. The button's visibility transition would put it in a shot.
 */
export const HIDE_SCRIPT_MARKS =
  '#dmna-embed-layer > .dmna-embed-box{outline:none !important}' +
  'body.match-shot :is(#dmna-float-btn,#dmna-menu,#dmna-toast),' +
  'body.match-shot :is(#dmna-float-btn,#dmna-menu,#dmna-toast) *' +
  '{visibility:hidden !important;transition:none !important}';

/** The image and its notes, as a base64 PNG. */
export async function noteShot(page) {
  await page.evaluate(
    () =>
      new Promise(r => {
        document.body.classList.add('match-shot');
        requestAnimationFrame(() => requestAnimationFrame(r));
      }),
  );
  const clip = await page.evaluate(() => {
    const r = document.querySelector('.note-container').getBoundingClientRect();
    return {
      x: r.left + scrollX,
      y: r.top + scrollY,
      width: r.width,
      height: r.height,
    };
  });
  const png = await page.screenshot({fullPage: true, clip});
  await page.evaluate(() => document.body.classList.remove('match-shot'));
  return png.toString('base64');
}

/**
 * Compares two base64 PNGs in the page: '' when they match, else how
 * many device px differ and where.
 */
export function pixelDiff(page, a, b) {
  return page.evaluate(
    async ([a, b]) => {
      const load = async s =>
        createImageBitmap(
          await (await fetch('data:image/png;base64,' + s)).blob(),
        );
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      if (ia.width !== ib.width || ia.height !== ib.height) {
        return `sizes ${ia.width}×${ia.height} and ${ib.width}×${ib.height}`;
      }
      const data = img => {
        const c = new OffscreenCanvas(img.width, img.height);
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        return x.getImageData(0, 0, img.width, img.height).data;
      };
      const [da, db] = [data(ia), data(ib)];
      let n = 0;
      const box = [Infinity, Infinity, -1, -1];
      for (let i = 0; i < da.length; i += 4) {
        // An anti-aliased edge can come out a few levels apart in
        // another raster tile (13 seen); a color off by more is not that.
        if (
          Math.abs(da[i] - db[i]) > 16 ||
          Math.abs(da[i + 1] - db[i + 1]) > 16 ||
          Math.abs(da[i + 2] - db[i + 2]) > 16
        ) {
          n++;
          const x = (i / 4) % ia.width;
          const y = Math.floor(i / 4 / ia.width);
          box[0] = Math.min(box[0], x);
          box[1] = Math.min(box[1], y);
          box[2] = Math.max(box[2], x);
          box[3] = Math.max(box[3], y);
        }
      }
      return n ? `${n} px in ${box.join(',')} (device px)` : '';
    },
    [a, b],
  );
}

/** Waits until every preview box shows the page's HTML for its note. */
export async function waitForPreviews(page, count) {
  await page.waitForFunction(
    n =>
      document.querySelectorAll(
        '#dmna-embed-layer > .note-box:not(.dmna-embed-unconfirmed, .dmna-embed-waiting)',
      ).length === n,
    count,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
}
