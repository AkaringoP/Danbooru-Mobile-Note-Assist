/**
 * Embed preview check: compares every note Danbooru drew on a post with
 * the box MNA's Embed view draws for it, value by value.
 *
 * On the live site: open a post that embeds its notes, enter MNA's Embed
 * view (arc menu → Embed), paste this whole file into the browser's
 * console and press Enter. It prints how many notes it compared and a
 * table of the differences (none when the preview matches), and returns
 * the same as an object. It reads the page only: Danbooru's boxes, which
 * the Embed view hides, are shown for the measurement and hidden again
 * before anything is painted.
 *
 * Notes changed, deleted or opened in the original view in MNA are
 * skipped: their preview shows the edit, not what Danbooru drew. So are
 * boxes not drawn yet: on a post with many notes the Embed view draws
 * them over a moment after it opens, so run the script again then.
 *
 * The e2e scenarios evaluate this file as it is (e2e/scenarios/embed.mjs,
 * e2e/live.mjs).
 */
(() => {
  const PX_TOLERANCE = 0.02;
  const LEVELS = ['level-1', 'level-2', 'level-3', 'level-4', 'level-5'];
  const SKIPPED = [
    ['dmna-embed-deleted', 'deleted in MNA'],
    ['dmna-embed-dirty', 'changed in MNA'],
    ['dmna-embed-original', 'original view on'],
    ['dmna-embed-unconfirmed', 'page HTML not known'],
    ['dmna-embed-waiting', 'not drawn yet, run again'],
  ];
  const result = {
    viewport: `${innerWidth}×${innerHeight} @${devicePixelRatio}`,
    compared: 0,
    order: [],
    differences: [],
    skipped: [],
    error: null,
  };
  const r2 = v => Math.round(v * 100) / 100;

  const look = (box, origin) => {
    const r = box.getBoundingClientRect();
    const cs = getComputedStyle(box);
    const inner = box.querySelector(':scope > .note-box-inner-border');
    return {
      rect: [r.left - origin.left, r.top - origin.top, r.width, r.height].map(
        r2,
      ),
      background: cs.backgroundColor,
      radius: cs.borderRadius,
      transform: cs.transform,
      justify: cs.justifyContent,
      align: cs.alignItems,
      z: cs.zIndex,
      fontSize: cs.fontSize,
      color: cs.color,
      classes: [...box.classList]
        .filter(k => LEVELS.includes(k) || k === 'out-of-bounds')
        .join(' '),
      inside: inner
        ? [inner, ...inner.querySelectorAll('*')].map(e => {
            const s = getComputedStyle(e);
            const b = e.getBoundingClientRect();
            return [
              e.tagName,
              e.getAttribute('style'),
              s.fontSize,
              s.lineHeight,
              s.letterSpacing,
              s.margin,
              s.padding,
              s.color,
              ...[b.left - r.left, b.top - r.top, b.width, b.height].map(r2),
            ];
          })
        : [],
    };
  };

  const same = (a, b) =>
    typeof a === 'number' && typeof b === 'number'
      ? Math.abs(a - b) <= PX_TOLERANCE
      : a === b;
  const sameList = (a, b) =>
    a.length === b.length && a.every((v, i) => same(v, b[i]));
  const show = v => (Array.isArray(v) ? v.join(' ; ') : String(v));

  const compare = (id, native, embed) => {
    const add = (what, danbooru, ours) =>
      result.differences.push({
        note: id,
        what,
        danbooru: show(danbooru),
        embed: show(ours),
      });
    for (const key of Object.keys(native)) {
      if (key === 'inside') {
        continue;
      }
      const a = native[key];
      const b = embed[key];
      if (Array.isArray(a) ? !sameList(a, b) : a !== b) {
        add(key, a, b);
      }
    }
    const n = Math.max(native.inside.length, embed.inside.length);
    for (let i = 0; i < n; i++) {
      const a = native.inside[i];
      const b = embed.inside[i];
      if (!a || !b || !sameList(a, b)) {
        add(`inside[${i}]`, a ?? 'none', b ?? 'none');
      }
    }
  };

  const run = () => {
    const container = document.querySelector('.note-container');
    const layer = document.getElementById('dmna-embed-layer');
    if (!container) {
      return 'No post image on this page';
    }
    if (
      document
        .querySelector('meta[name="post-has-embedded-notes"]')
        ?.getAttribute('content') !== 'true'
    ) {
      return 'This post does not embed its notes';
    }
    if (!layer) {
      return 'Open the Embed view first (arc menu → Embed)';
    }
    const articles = [...document.querySelectorAll('#notes article')];
    const natives = [
      ...container.querySelectorAll(':scope > .embedded-notes > .note-box'),
    ];
    if (natives.length !== articles.length) {
      return `Danbooru drew ${natives.length} of ${articles.length} notes`;
    }
    const ours = new Map(
      [...layer.querySelectorAll(':scope > .note-box')].map(b => [
        b.dataset.noteId,
        b,
      ]),
    );
    const display = ours.size
      ? getComputedStyle(ours.values().next().value).display
      : 'flex';
    const origin = container.getBoundingClientRect();
    const saved = natives.map(b => [
      b.style.getPropertyValue('display'),
      b.style.getPropertyPriority('display'),
    ]);
    const drawn = [];
    try {
      natives.forEach(b =>
        b.style.setProperty('display', display, 'important'),
      );
      articles.forEach((article, i) => {
        const id = article.dataset.id;
        const box = ours.get(id);
        if (!box) {
          result.differences.push({
            note: id,
            what: 'box',
            danbooru: 'drawn',
            embed: 'missing',
          });
          return;
        }
        const skip = SKIPPED.find(([k]) => box.classList.contains(k));
        if (skip) {
          result.skipped.push({note: id, why: skip[1]});
          return;
        }
        drawn.push([id, look(natives[i], origin), look(box, origin)]);
      });
    } finally {
      natives.forEach((b, i) =>
        b.style.setProperty('display', saved[i][0], saved[i][1]),
      );
    }
    for (const [id, native, embed] of drawn) {
      compare(id, native, embed);
    }
    result.compared = drawn.length;
    const compared = new Set(drawn.map(([id]) => id));
    result.order = [...ours.keys()].filter(id => compared.has(id));
    const pageOrder = drawn.map(([id]) => id);
    if (result.order.join(' ') !== pageOrder.join(' ')) {
      result.differences.push({
        note: '—',
        what: 'paint order',
        danbooru: pageOrder.join(' '),
        embed: result.order.join(' '),
      });
    }
    return null;
  };

  result.error = run();
  if (result.error) {
    console.log(`MNA Embed check: ${result.error}`);
    return result;
  }
  console.log(
    `MNA Embed check (${result.viewport}): ${result.compared} notes compared, ` +
      `${result.differences.length} differences, ` +
      `${result.skipped.length} skipped`,
  );
  if (result.differences.length) {
    console.table(result.differences);
  }
  if (result.skipped.length) {
    console.table(result.skipped);
  }
  return result;
})();
