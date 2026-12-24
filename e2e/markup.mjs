// Danbooru markup check (Task 7.25), run by e2e/live.mjs on a copy of a
// live post page with Danbooru's own scripts and stylesheets.
//
// The script leans on Danbooru's markup in places no unit test or mock
// page can vouch for: the mock page is our copy of it. Each check below
// names the module that relies on what it looks at, so a failure says
// what to update. Danbooru's note editor dialog can't be loaded here
// (its GET is behind Cloudflare's check), so its class is looked for in
// Danbooru's stylesheets, which style it by that class.

/**
 * Theme names Danbooru's stylesheets know. A new one needs a palette
 * decision in styles/confirm.ts (the Confirm popover's light palette is
 * `light`, `pumpkin_spice` and `candy_cane`, the dark one everything else)
 * and a look at the Delete label in styles/popover-body.ts. One listed
 * here may be missing from the site: the Christmas themes were added
 * before Danbooru deployed them.
 */
export const KNOWN_THEMES = [
  'auto',
  'candy_cane',
  'christmas_night',
  'dark',
  'halloween_night',
  'light',
  'pumpkin_spice',
];

/** CSS variables the script's styles and notes use, per theme. */
const THEME_VARS = [
  // utils/note-box-attrs PAGE_BACKGROUND, THEME_TEXT_COLOR (v6.5)
  '--body-background-color',
  '--text-color',
  // styles/popover-body: the Commit / Cancel / Delete / History row
  '--form-button-background',
  '--form-button-text-color',
  '--form-button-border-color',
  '--form-button-active-background',
  '--form-button-disabled-text-color',
];

/**
 * The markup the page has as Danbooru served it and drew it, and the
 * CSS it ships. Runs in the page.
 */
function pageChecks({themeVars, knownThemes}) {
  const out = [];
  const check = (what, uses, ok, detail = '') =>
    out.push({what, uses, ok: Boolean(ok), detail});

  const container = document.querySelector('.note-container');
  const image = document.getElementById('image');
  check(
    'section.image-container.note-container[data-id] holds img#image',
    'ui/embed-layer, ui/embed-color, state/notes-store (covers), utils/dom',
    container?.matches('section.image-container[data-id]') &&
      image instanceof HTMLImageElement &&
      container.contains(image),
    container
      ? `container: <${container.tagName.toLowerCase()} class="${container.className}">`
      : 'no .note-container',
  );

  const csrf = document.querySelector('meta[name="csrf-token"]');
  check(
    'meta[name="csrf-token"] has a token',
    'api/csrf',
    (csrf?.getAttribute('content') ?? '').length > 10,
  );

  const articles = [...document.querySelectorAll('#notes article')];
  const ATTRS = [
    'data-id',
    'data-body',
    'data-x',
    'data-y',
    'data-width',
    'data-height',
  ];
  const bad = articles.filter(
    a =>
      !ATTRS.every(n => a.hasAttribute(n)) || !/^\d+$/.test(a.dataset.id ?? ''),
  );
  check(
    '#notes article carries data-id, data-body and the geometry',
    'state/sanitized-html (sanitized HTML by body), ui/embed-layer (order)',
    articles.length > 0 && bad.length === 0,
    `${articles.length} articles` +
      (bad.length ? `, ${bad.length} without ${ATTRS.join(' ')}` : ''),
  );

  const embedded =
    document.querySelector('.note-container > .embedded-notes') !== null;
  if (embedded) {
    const drawn = document.querySelectorAll(
      '.note-container > .embedded-notes > .note-box.embedded > .note-box-inner-border',
    ).length;
    check(
      'notes.js draws .embedded-notes > .note-box.embedded > .note-box-inner-border',
      'ui/embed-layer (the preview draws the same elements)',
      drawn === articles.length,
      `${drawn} of ${articles.length}`,
    );
  }

  // Every selector Danbooru's stylesheets use, nested rules included.
  const selectors = [];
  const walk = rules => {
    for (const r of rules) {
      if (r.selectorText) selectors.push(r.selectorText);
      if (r.cssRules) walk(r.cssRules);
    }
  };
  let unreadable = 0;
  for (const sheet of document.styleSheets) {
    try {
      walk(sheet.cssRules);
    } catch {
      unreadable++;
    }
  }
  const css = selectors.join('\n');
  const inCss = (what, uses, re) =>
    check(
      `stylesheets style ${what}`,
      uses,
      re.test(css),
      unreadable ? `${unreadable} sheets unreadable` : '',
    );
  inCss(
    'body.mode-translation',
    'state/native-conflict',
    /body\.mode-translation\b/,
  );
  // `div.note-box.embedded.editing` and the like; the minifier may write
  // it as `.embedded.editing:is(.note-container div.note-box)`.
  inCss(
    '.note-box.editing',
    'state/native-conflict',
    /\.note-box[^\s,>+~]*\.editing\b|\.editing:is\([^)]*\.note-box\b/,
  );
  inCss(
    'dialog.note-edit-dialog',
    'state/native-conflict',
    /dialog\.note-edit-dialog\b/,
  );
  inCss(
    '.note-container.hide-notes',
    'styles/boxes (the preview stays when notes are hidden)',
    /\.note-container\.hide-notes\b/,
  );

  const themes = [
    ...new Set(
      [...css.matchAll(/\[data-current-user-theme="([^"]+)"\]/g)].map(
        m => m[1],
      ),
    ),
  ].sort();
  check(
    'theme names are the known ones',
    'styles/confirm (light palette for light, pumpkin_spice and candy_cane)',
    themes.length > 0 && themes.every(t => knownThemes.includes(t)),
    `found ${themes.join(', ') || 'none'}`,
  );

  const body = document.body;
  const served = body.dataset.currentUserTheme;
  const values = {};
  const missing = [];
  for (const t of new Set(['light', 'dark', ...themes])) {
    body.dataset.currentUserTheme = t;
    const cs = getComputedStyle(body);
    values[t] = {};
    for (const v of themeVars) {
      const value = cs.getPropertyValue(v).trim();
      values[t][v] = value;
      if (!value) missing.push(`${v} (${t})`);
    }
  }
  body.dataset.currentUserTheme = served;
  check(
    'theme variables are set in every theme',
    'utils/note-box-attrs (page background, text color), styles/popover-body',
    missing.length === 0,
    missing.join(', '),
  );
  check(
    'light and dark have different page backgrounds',
    'utils/note-box-attrs PAGE_BACKGROUND',
    values.light['--body-background-color'] !==
      values.dark['--body-background-color'],
    `${values.light['--body-background-color']} / ${values.dark['--body-background-color']}`,
  );

  const Note = window.Danbooru?.Note;
  check(
    'Danbooru.Note has TranslationMode and Edit',
    'e2e/markup (drives them below)',
    typeof Note?.TranslationMode?.start === 'function' &&
      typeof Note?.TranslationMode?.stop === 'function' &&
      typeof Note?.Edit?.show === 'function',
  );
  check(
    'notes.js listens for #translate clicks',
    'interactions/native-block (blocks the Add note link)',
    typeof Note?.initialize_all === 'function' &&
      Note.initialize_all.toString().includes('#translate'),
  );
  return out;
}

/** The sanitized note keeps the theme variables, and notes.js copies them. */
function themeNoteChecks() {
  const out = [];
  const check = (what, uses, ok, detail = '') =>
    out.push({what, uses, ok: Boolean(ok), detail});
  const article = [...document.querySelectorAll('#notes article')].find(a =>
    /var\(\s*--body-background-color\s*\)/.test(a.dataset.body ?? ''),
  );
  if (!article) {
    check(
      'a note on this post uses var(--body-background-color)',
      'e2e/markup',
      false,
    );
    return out;
  }
  const attrs = article.querySelector('.note-box-attributes');
  check(
    'the sanitizer keeps background-color: var(--body-background-color) in .note-box-attributes',
    'utils/note-box-attrs PAGE_BACKGROUND (v6.5)',
    /var\(\s*--body-background-color\s*\)/.test(
      attrs?.getAttribute('style') ?? '',
    ),
    attrs
      ? attrs.getAttribute('style')
      : 'no .note-box-attributes in the sanitized note',
  );
  if (/var\(\s*--text-color\s*\)/.test(article.dataset.body ?? '')) {
    check(
      'the sanitizer keeps color: var(--text-color)',
      'utils/note-box-attrs THEME_TEXT_COLOR (v6.5)',
      /var\(\s*--text-color\s*\)/.test(article.innerHTML),
    );
  }
  const box = [
    ...document.querySelectorAll('.embedded-notes > .note-box'),
  ].find(b => b.dataset.id === article.dataset.id);
  if (box) {
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--body-background-color)';
    document.body.appendChild(probe);
    const want = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const got = getComputedStyle(box).backgroundColor;
    check(
      'notes.js gives the box the page background',
      'utils/note-box-attrs PAGE_BACKGROUND (Danbooru copies background-color unless it is rgba)',
      got === want,
      `${got} / ${want}`,
    );
  }
  return out;
}

/** Waits for the floating button to be hidden (`hidden`) or shown. */
async function floatButton(page, hidden) {
  try {
    await page.waitForFunction(
      h =>
        document
          .getElementById('dmna-float-btn')
          ?.classList.contains('dmna-hidden') === h,
      hidden,
      {timeout: 5000},
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Danbooru's own translation mode and note editor, with the script's
 * guard watching (state/native-conflict → floating button). Edit.show
 * leaves `.editing` on while its dialog loads, which here is forever.
 */
async function nativeEditorChecks(page) {
  const out = [];
  const check = (what, uses, ok, detail = '') =>
    out.push({what, uses, ok: Boolean(ok), detail});
  const shownBefore = await floatButton(page, false);
  check('the floating button shows before', 'ui/floating-button', shownBefore);

  await page.evaluate(() => window.Danbooru.Note.TranslationMode.start());
  const translating = await page.evaluate(() =>
    document.body.classList.contains('mode-translation'),
  );
  check(
    'translation mode puts .mode-translation on <body> and the button hides',
    'state/native-conflict',
    translating && (await floatButton(page, true)),
  );
  await page.evaluate(() => window.Danbooru.Note.TranslationMode.stop());
  check(
    'the button comes back when it stops',
    'state/native-conflict',
    await floatButton(page, false),
  );

  const started = await page.evaluate(() => {
    const note = [...window.Danbooru.Note.notes][0];
    if (!note) return false;
    window.Danbooru.Note.Edit.show(note);
    return true;
  });
  if (started) {
    const editing = await page.evaluate(
      () => document.querySelector('.note-box.editing') !== null,
    );
    check(
      'opening the note editor puts .editing on the boxes and the button hides',
      'state/native-conflict',
      editing && (await floatButton(page, true)),
    );
  }
  return out;
}

/**
 * Runs every check on `page`, a post page copy that has loaded with the
 * userscript. `themeNote`: the post has a note using the page background.
 */
export async function checkMarkup(page, {themeNote}) {
  const results = await page.evaluate(pageChecks, {
    themeVars: THEME_VARS,
    knownThemes: KNOWN_THEMES,
  });
  results.push({
    what: 'Danbooru resolves the auto theme to light',
    uses: 'styles/confirm',
    ok:
      (await page.evaluate(() => document.body.dataset.currentUserTheme)) ===
      'light',
    detail: await page.evaluate(
      () => document.body.dataset.currentUserTheme ?? '',
    ),
  });
  if (themeNote) {
    results.push(...(await page.evaluate(themeNoteChecks)));
  }
  results.push(...(await nativeEditorChecks(page)));
  return results;
}

/** On a copy opened in a dark color scheme: the auto theme turns dark. */
export async function checkDarkTheme(page) {
  const theme = await page.evaluate(
    () => document.body.dataset.currentUserTheme ?? '',
  );
  return {
    what: 'Danbooru resolves the auto theme to dark in a dark color scheme',
    uses: 'styles/confirm',
    ok: theme === 'dark',
    detail: theme,
  };
}
