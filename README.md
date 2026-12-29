# Danbooru Mobile Note Assist

**Mobile Note Assist** is a UserScript that adds a touch-friendly note editor to [Danbooru](https://danbooru.donmai.us/) post pages. It lets you draw, edit, and submit translation notes on a phone with one thumb, style embedded notes (covers, colors, round corners, rotation) while seeing them on the image, and adds keyboard + drag-to-create on PC.

> Danbooru's built-in note tool was designed for a mouse on a wide screen, and it saves each note to the server the moment you press Save. On a phone — drawing a precise rectangle, picking tags, then waiting for the page to round-trip for every speech bubble — that flow falls apart. This script collapses translating a whole page into: enter Edit mode, drop boxes for every bubble at once, type each translation, then commit them all in a single ✓ Confirm.

---

## Install

1. Install a UserScript manager:
   - **[Tampermonkey](https://www.tampermonkey.net/)** — recommended. Works on Chrome, Edge, Firefox, and Safari (including iOS Safari).
   - **[Violentmonkey](https://violentmonkey.github.io/)** — also supported.
2. **[Click here to install the script](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/raw/refs/heads/build/MobileNoteAssist.user.js)**.
3. Confirm the installation in your manager when prompted.
4. Open any post page (`https://danbooru.donmai.us/posts/{id}`). You should see a 📝 floating button in the bottom-right corner.

The script uses your existing Danbooru login — you need an account that can edit notes — and asks for no extra permissions. It makes no remote calls outside Danbooru itself.

> **Official source.** Install from the link above, the `build` branch of this repository. Two more copies of a release are ours and get their updates from there: `MobileNoteAssist.user.js` on `main` here, for installs of v3.1.1, and the one in [AkaringoP/JavaScripts](https://github.com/AkaringoP/JavaScripts/tree/main/MobileNoteAssist), for older links. A script with the same name hosted anywhere else is not published by this project; it runs with your Danbooru session, so don't install it. The `testbuild` branch carries work-in-progress builds that are published automatically before review; use it only if you are testing a change on purpose.

---

## Quick Start — translate one speech bubble

The fastest way to learn the workflow. Open any post you want to translate and follow along:

1. **Double-tap** the **📝** floating button. Its icon flips to **✏️** — you're now in **Edit mode**.
2. Tap directly on the speech bubble. A green box drops onto the bubble and a popover opens with the textarea focused.
3. Type your translation.
4. Tap **Commit** in the popover. The popover closes and the box stays green — committed locally, not sent to the server yet.
5. Tap the floating button **once** to open the arc menu, then tap **✓ Confirm**.
6. The Confirm popover appears with a summary of what will be sent. Toggle the appropriate translation tags (most often `Translated`).
7. Tap **Submit**. The page reloads with the note saved.

That's the full loop. For a post with embedded notes — translations drawn over the original lettering — pick **🎨 Embed** in the arc menu instead: tap a bubble to cover it, pick its color and corners, and type the text on top. See [Embedded Notes](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Embedded-Notes).

The [wiki](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki) covers each piece in detail.

---

## What it does

- **Batch, then send.** Boxes you create, edit, move or delete stay on your device (green) until ✓ Confirm, which first shows a summary of what will be sent.
- **Clear send state.** The floating button glows orange with a count while changes are unsent, and turns green once they are saved.
- **Built for thumbs.** Tap to create, large invisible corner zones for moving and resizing, a slightly missed tap still selects the box you aimed at, and controls that keep their size under pinch zoom.
- **Embedded notes without HTML.** In the Embed view the image shows every note as Danbooru will draw it. Cover a bubble with a tap, read its color off the image with the eyedropper, give it a gradient, round the corners, rotate, set which note is on top, and size, align, set the font of, mirror or shadow the text — each change shows at once. Looks can be saved and copied from note to note, and Confirm can turn the post's embedded-notes setting on.
- **Markup tools.** Bold, color, size, font, links and ruby from a style panel, with a server-rendered Preview and a length counter against Danbooru's 5000-character limit. The panel only opens for a selection it can wrap cleanly, and shows you where the note's text is when it can't.
- **Safe sending.** Requests time out instead of hanging, a retry checks the server first so a note isn't created twice, and a batch stops at Danbooru's rate limit.
- **Recovery.** If the browser closes the tab, unsent work on the post is offered back the next time you open it (kept 24 hours).
- **Desktop too.** Keyboard shortcuts (Ctrl+B, Ctrl+I and the rest style the selected text) and drag-to-create with a mouse; Shift keeps a box's shape while resizing, Alt resizes it around its center.

## Documentation

The user manual lives in the [wiki](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki):

| Page | What's in it |
|---|---|
| [The Interface](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/The-Interface) | The floating button and its gestures, the arc menu, Idle, Edit and Embed. |
| [Working with Notes](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Working-with-Notes) | Creating boxes, the note popover, the 5000-character limit, style markup, moving and resizing, box colors. |
| [Embedded Notes](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Embedded-Notes) | The Embed view: covers, the Box and Text tabs, the eyedropper, presets, rotation, layer order. |
| [Confirm and Sending](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Confirm-and-Sending) | The send summary, the Embed notes switch, translation tags, failures, Retry, rate limits. |
| [Drafts and Recovery](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Drafts-and-Recovery) | What is kept if the tab is closed, and how to restore it. |
| [Desktop and Mobile Tips](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Desktop-and-Mobile-Tips) | Keyboard shortcuts, drag-to-create, pinch zoom, Danbooru's own note tool. |
| [Troubleshooting and FAQ](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Troubleshooting-and-FAQ) | What each message means; common questions. |
| [Installing and Updating](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/wiki/Installing-and-Updating) | Updates, the `build` and `testbuild` channels, checking your version. |

---

## Storage & Privacy

The script writes four `localStorage` keys, scoped to `danbooru.donmai.us`:

| Key | Value | Purpose |
|---|---|---|
| `dmna_btn_margin_x` | integer (px) | Saved horizontal position of the floating button |
| `dmna_btn_margin_y` | integer (px) | Saved vertical position of the floating button |
| `dmna_draft_{postId}` | JSON | In-progress note draft for force-quit / OS-kill recovery (per post, 24h TTL, cleared on Confirm success or explicit idle-toggle) |
| `dmna_embed_presets` | JSON | The Embed view's Presets row: the most recent box look and up to ten saved ones (colors, corners, alignment, size — no note text) |

Nothing else is persisted. The script makes no remote calls beyond Danbooru itself — its API, and for the eyedroppers the post's own image file — sends no analytics, and does not require any GM_* APIs (`@grant none`).

---

## Compatibility

- Tested with Tampermonkey on iOS Safari, desktop Safari, and Chrome.
- Requires `visualViewport` (used for zoom-aware UI sizing). Falls back gracefully on older browsers.
- Requires `fetch`, Pointer Events, and ES2020 syntax (optional chaining, `??`).

---

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for the full version history.

The current release is **v6.9.4** (2026-12-29): a move in the Embed view's Order row changes the level of as few notes as it can, and a note moved back is as it was and is not sent. v6.9.3: the Order row in the Embed view no longer warns about notes on one level, which Danbooru now always draws newest on top, and notes added after you opened the page are drawn in their right place. v6.9.2: Confirm closes tags a note leaves open or closes in the wrong order, which Danbooru refuses, and says so in the send summary; installs of v3.1.1 update by themselves again. v6.9.1: in the Embed view, a style or title written over several lines inside a tag is drawn as on the site again, after a change on Danbooru's side. v6.9.0: in the Embed view's Text tab, Slant sets the lines at an angle while the letters stay upright, for lettering on the side of a box or a sign, and Size & align is now three rows — Size, Shape and Align — with every value and its slider in view. v6.8.1: the note popover's Delete and the Confirm popover follow Danbooru's two Christmas themes. v6.8.0: Embed › Text › Size & align also sets the height of the letters, the space between them and the line height, for the whole note. v6.7.0: in the note's text box, Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+X (strikethrough), Ctrl+, (subscript) and Ctrl+. (superscript) style the selected text without opening the style panel (Cmd on a Mac), and the same key again takes the style off. v6.6.1: nothing changes in use; the largest files and longest functions were split into smaller parts and many tests were added. v6.6.0: the style panel's Text, Strk and BG pickers have an eyedropper that takes a color from a spot you tap on the image, in both views; a Confirm with no note changes dims Submit until the Embed notes switch is changed; and with a mouse, Presets › Copy no longer opens the note copied from when the click is held. v6.5.0: in the Embed view the eyedropper on a see-through part of the picture gives the box the page's own background and the text the page's text color, so a cover over a transparent image matches every theme. v6.4.3: while Edit mode is on, the script blocks exactly the keys that open Danbooru's own note editor, on every keyboard layout, and `n` works again in drop-down lists. v6.4.2: the floating button hides again while Danbooru's note edit window is open, after Danbooru rebuilt that window on 2026-12-18. v6.4.1: on a laptop with a touch screen, a mouse drag that made a box and was let go off the image no longer makes the next finger tap on the image do nothing. v6.4.0: in the Embed view a Gradient switch (Box › Color) gives a box two colors, toward a side or corner or from the middle out. v6.3.0: in the Embed view a Soften slider (Text › Font) blurs the letters a little and an Edge slider (Box › Color) softens a cover's edge, so a translation blends into a picture whose own text is soft; the swatches are one sideways strip, and the Text tab's first row is named Edit. While you scroll the page with a finger outside the note popover, the popover turns almost clear until the scrolling stops. v6.2.1: a tap on the image right after turning on Edit or Embed no longer makes a box before the post's notes are in. v6.2.0: with a mouse the selected box has a resize handle on each corner and side (drag the box itself to move it), Ctrl+Z (Cmd+Z) undoes the last change to the open note, a stroke's thickness and sides show as you pick them and closing the picker keeps them, and Corners picks add up after the first. v6.1.1: in the Embed view the font strip and the line of saved looks scroll with a mouse wheel or a press-and-drag. v6.1.0: the Embed view's Text tab has a Font row (the fonts Danbooru serves, one tap each, with Mirror under it), a row in Box › Order can be dragged to its place, a Corners press picks just that corner or side, the Edit view's text box dims tags and opens at the note's text like the Embed view's, the style panel no longer piles spans or tags on each other (and saves two-word fonts such as `slab sans`), and with a mouse Shift keeps a box's shape while resizing (or a move to one line) and Alt resizes it around its center. v6.0.3: on Safari, the Enter that picks a Korean, Japanese or Chinese character no longer confirms the link, ruby, color or stroke box, and the link box accepts only web addresses and Danbooru paths, the links Danbooru keeps. v6.0.2: in the Embed view's Text row the tags are dimmed so the note's words stand out, and with a mouse the cursor starts in the note's text. v6.0.1: the eyedropper picks a color from a spot you tap on the image, a tap outside an open note keeps your edits like Commit, `Aa` leaves out tags hanging off the ends of a selection, and the Embed popover's length counter moved to its bottom line. v6.0.0: embedded notes. A second view, **Embed** (arc menu › 🎨), draws every note on the image the way Danbooru draws an embedded note, and its popover styles the box (color with an eyedropper, corners, rotation, order, presets) and the text on it (size, alignment, mirror, shadow) without typing HTML; a tap on empty image makes a cover, and the Confirm popover has an `Embed notes` switch for the post. v5.3.2: the script's buttons keep their own look instead of Danbooru's white hover and disabled backgrounds (no more blocks around the tag switches, Cancel stays readable under the mouse). v5.3.1: note boxes stack like Danbooru's own notes, so a panel opened by another script covers them, and the floating button hides while a Personal Favorite Pages window is open. v5.3.0: messages stay off the note popover, keep a margin on a phone, last at least 4 s and close on a tap, their wording is shorter and uniform, and a dimmed `Aa` says what to select. v5.2.1: the Confirm popover follows Danbooru's theme, light on a light theme with black counts in the send summary. v5.2.0: the `Aa` style button opens only for a selection that can be styled cleanly (hold it while dimmed to see which part of the note is text), a resize handle stops at the image edge, and the send summary is color-coded. v5.1.7: the Size and Font dropdowns in the style panel are readable on desktop. v5.1.6: boxes stay on the image when the page shifts under them, such as when Danbooru's mobile navigation menu opens or closes. v5.1.5: boxes are drawn like Danbooru's own notes (1 px border outside the rectangle), so a box lines up with the saved note edge for edge. v5.1.4: a tap that just misses a small box selects it, a tap between packed notes asks which one you meant, and new boxes keep their on-screen size when you zoom in. The 5.1 series came from a mobile-focused audit: safer sending, clearer send state, a length counter, and a Preview fix after a change on Danbooru's side. The script ships from the `build` branch as a single bundled UserScript; `main` carries the source.

---

## Development

The script is authored in TypeScript across `src/` and bundled to a single `.user.js` via vite-plugin-monkey. The repository layout:

```
src/
├── main.ts            Boot wire — calls init* on every layer at module load.
├── types.ts           Domain types (NoteState, Note, NoteId, ActionLogEntry, …).
├── config.ts          Constants (sizes, timings, limits, TAG_OPTIONS, …).
├── styles.ts          The single STYLES string injected into <head> at boot,
│                      joined from one part per panel in styles/.
├── version.ts         APP_VERSION, the source of the userscript @version.
├── utils/             Layer 1 — pure helpers (coords, dom, visual-viewport,
│                      style-attr, pointer-tap, popover-placement, note-body,
│                      note-markup, selection-map, slider-snap, color,
│                      css-named-colors, text-shadow, selection-markup,
│                      note-fonts, strip-scroll; for embedded notes: note-box-attrs (a
│                      folder), box-look, corner-radius, cover-color,
│                      embed-geometry, layer-order).
├── api/               Layer 2 — Danbooru API (csrf, posts, notes, image-pixels).
├── state/             Layer 2 — module state (image-state, notes-store, draft,
│                      native-conflict, post-embed, sanitized-html,
│                      embed-presets).
├── confirm/           Layer 3 — Confirm orchestration (classify, batch, reconcile).
├── ui/                Layer 3 — DOM modules (note-box, popover, style-popover,
│                      color-picker, stroke-picker, link-popover, ruby-popover,
│                      tag-popover, floating-button, arc-menu, toast,
│                      create-hint, note-chooser, text-highlight; the Embed
│                      view: embed-layer, embed-preview, popover-tabs and one
│                      module per row — embed-color, embed-corners,
│                      embed-rotate, embed-order (with order-drag),
│                      embed-presets, embed-text-size, embed-text-align,
│                      embed-text-font,
│                      embed-text-mirror, embed-text-shadow, and slider-row,
│                      the wiring their sliders share).
└── interactions/      Layer 4 — touch / pointer / keyboard / lifecycle handlers
                       (image-pointer, drag-resize, keyboard, native-block,
                       lifecycle, pending-indicator, layout-watch).
test/                  Vitest unit tests + architecture fitness tests.
e2e/                   Opt-in Playwright scenarios on a mock post page.
```

Z5 layer rule: imports flow `utils ← state/api ← confirm/ui ← interactions ← main` only. `confirm/` and `ui/` are siblings and must not import each other; they are wired through hook bags in `main.ts`. The layer graph is enforced by `test/architecture.test.ts`. [CLAUDE.md](./CLAUDE.md) holds the full set of invariants.

### Local commands

```bash
npm install         # install dependencies
npm run dev         # vite dev server (HMR-served userscript at vite-plugin-monkey's local URL)
npm run build       # full pipeline: vitest + tsc --noEmit + vite build → dist/MobileNoteAssist.user.js
npm run test        # vitest run (unit + architecture fitness)
npm run lint        # gts lint (eslint + prettier)
npm run check       # lint + build: what to run before a commit (CI runs the same)
npm run fix         # gts fix (auto-format)
npm run e2e         # build, then Playwright scenarios (once: npx playwright install chromium)
npm run e2e:live    # Embed preview vs Danbooru's own drawing, on copies of live posts (GET only)
```

The `dist/` directory is `.gitignore`d on `main`; release artifacts live on the `build` branch.

### Branching strategy

- `main` — source only (this branch), but for one bundled `MobileNoteAssist.user.js` at the root that v3.1.1 installs update from. Direct commits not allowed; merges from `develop` only at release time.
- `develop` — integration. Default merge target for feature work.
- `feature/*`, `hotfix/*` — local-only working branches.
- `build` — orphan-style branch carrying just the bundled `MobileNoteAssist.user.js` (the `@updateURL` / `@downloadURL` target). CI publishes it on every push to `main`, after lint, the unit tests, the type check and the build pass.
- `testbuild` — the same, built from `develop` and working branches as "(dev)".

### Testing

- **Unit and architecture tests** (`npm run test`, Vitest + happy-dom). While editing, `npx vitest related <changed files> --run` runs only the tests that import them. The architecture tests verify the layer direction, hook-bag completeness at boot, and that type-only re-exports stay type-only.
- **End-to-end scenarios** (`npm run e2e`, Playwright, opt-in and not part of CI). They load the built userscript into a mock post page with phone emulation and cover what happy-dom can't: real touch input, page lifecycle events, layout under pinch zoom. See [e2e/README.md](./e2e/README.md).
- **Manual check.** For UI, touch and coordinate changes, trying the change in a userscript manager on a real Danbooru post page is still the floor.

---

## License

MIT. See the repository [LICENSE](https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/blob/main/LICENSE) for details.
