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
