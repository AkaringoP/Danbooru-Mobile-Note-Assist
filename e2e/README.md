# e2e (opt-in)

Playwright scenarios that load the built userscript into a mock Danbooru post
page (Pixel 7 emulation, every request intercepted — nothing reaches the
network). Not part of `npm run build` or CI.

```bash
npx playwright install chromium   # once per machine
npm run e2e                       # build, then run every scenario
node e2e/run.mjs 1.4 leave-discard  # after a build: filter by task or name
```

`DMNA_DIST=<path>` runs the scenarios against another bundle.
`DMNA_BASELINE=<path>` also compares the Edit view with that bundle in
`edit-view-unchanged` (before a release, the last release's bundle:
`git show origin/build:MobileNoteAssist.user.js > /tmp/last.user.js`).
`DMNA_SHOTS=<dir>` keeps the screenshots `embed-preview-matches-native`
compares. Each scenario
lists the TASK it guards; the runner exits 1 if any scenario fails.

The mock page (`lib.mjs`) is laid out like Danbooru's post page: the image
(a same-origin sample, scaled down by `.fit-width`) inside
`section.image-container.note-container`, `#note-preview`, the notes as
`#notes article`s (by default the mocked server notes), the `post-id` and
`post-has-embedded-notes` meta tags, and the site CSS that reaches the image
and its notes (reset, `notes.scss`). `openPage({page: {embedded: true}})`
makes the post embed its notes (meta tag, `.embedded-notes`, `bit_flags`);
`nativeNotes: true` also runs `native-notes.js`, a port of the drawing half of
Danbooru's `notes.js` (BSD-2-Clause, notice in the file), so a scenario can
compare the script's Embed preview with what Danbooru draws on the same page.
When Danbooru changes how it draws notes, update that port with it.

Requests answer at once unless a scenario says otherwise. To test what
happens while one is on its way, `openPage({hold: ['GET /notes.json']})`
keeps every request that starts with that `METHOD path?query` unanswered
(on any host, so the image CDN too) until the scenario calls
`release(prefix)`; `waitHeld(prefix, n)` waits until n of them are waiting.
A held request is in `log` at once and is answered as usual once released.

## Checking the Embed preview against the live site

Two ways, both read-only. Neither runs in CI.

**Console script.** `embed-match.js` compares every note Danbooru drew on a
post with the box the Embed view draws for it: place and size, background,
corners, rotation, alignment, level, out-of-bounds, and the font, spacing,
color and place of every element inside. On the live site, open a post that
embeds its notes with the script installed, enter the Embed view (arc menu →
Embed), paste the file into the browser console and press Enter. It prints the
number of notes compared and a table of the differences, and returns them as
an object. Notes changed, deleted or shown in the original view in MNA are
skipped. `embed-preview-matches-native` and `embed-match-script` run the same
file on the mock page.

**Live copy.** `npm run e2e:live` (or `node e2e/live.mjs <post id> ...` after
a build) fetches each post page, with its stylesheets, scripts, fonts and the
JSON the script asks for, through plain GETs (curl, half a second apart). It
opens that copy in the browser with the userscript added. The browser never
contacts the site: anything but a GET is refused, and the image is replaced by
a grid of the same size. Danbooru's own `notes.js` draws the notes. Each post
is compared on a phone, widened to 600 px, and on a 1280 px desktop, by value
(`embed-match.js`) and by pixel. Without post ids it checks 23 sample posts,
one for each kind of embedded note. A post that no longer embeds its notes (its flag was turned off since) is
skipped, not failed. Stylesheets, scripts and fonts are cached
in `$DMNA_LIVE_CACHE` (default: the system temp directory); pages and JSON are
fetched again on every run. `DMNA_SHOTS=<dir>` keeps a JSON report and the
shots of every comparison that differs. A headless browser on the site gets
Cloudflare's bot check, so this works on a copy instead; if Cloudflare asks
plain GETs for a check too, the run stops.

**Danbooru markup.** Each live run starts with `markup.mjs`, on one copy (a
post whose note uses the page's background, found through `/notes.json`, else
the first post): what the script relies on in Danbooru's page is still there.
The image container and its `#image`, the csrf and post meta tags, the
`#notes` articles and their attributes, the embedded notes `notes.js` draws;
the selectors the native-conflict guard watches (`body.mode-translation`,
`.note-box.editing`, `dialog.note-edit-dialog`, `.note-container.hide-notes`)
in the stylesheets; the theme names and the variables each one sets (the
Confirm popover's palettes, the page background a cover takes), `auto`
resolved to light and to dark; the sanitizer keeping `var(--body-background-color)`
and `var(--text-color)`; and, driving Danbooru's own `notes.js`, that the
floating button hides in translation mode and while the note editor is open
and comes back after. The editor's dialog (`/notes/new`) is held, never
fetched. Each line says which module relies on it. `npm run e2e:markup` (or
`node e2e/live.mjs --markup [post id]` after a build) runs this step alone.
