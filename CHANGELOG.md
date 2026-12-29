# Changelog

All notable changes to **Danbooru Mobile Note Assist** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [6.9.4] - 2026-12-29

### Changed
- Embed › Box › Order changes the level of fewer notes. Two notes stay on one level where Danbooru already draws them in the right order (the newer on top), and a note goes back to the level it has on the site as soon as the order allows. A note moved up and then back down is exactly as it was and is not sent; before, it and sometimes its neighbours kept a new level.

### Fixed
- A move in Order no longer swaps two overlapping notes that are not in the list. It could, when the two shared a level. In the rare pile where the move can't be made without that, it is refused with the "Too many layers" message.

## [6.9.3] - 2026-12-29

### Fixed
- Embed › Box › Order no longer marks notes with ⚠ for sharing a level with a note they overlap. The mark said Danbooru may draw either on top; since late December 2026 Danbooru always draws the newer note on top (`f8a19309`), so the order the list shows is the order on the site.
- In the Embed view, a note someone added or brought back after you opened the page is drawn, and listed in Order, where Danbooru will draw it: by its age among the other notes. It used to go on top of every saved note on its level.

## [6.9.2] - 2026-12-29

### Fixed
- Notes with a tag left open (`<b>text`) or closed in the wrong order (`<b><i>text</b></i>`) keep saving after Danbooru's next update, which refuses them (`edad6ab2`, `f357e90f`; not live yet). Confirm closes such tags just before the send summary, in new notes and notes whose text changed, and the summary says how many: `Tags closed: 2 notes`. The notes look the same. This also covers an old note with an open tag whose box or font you change. A note you only move or resize is sent as it is, which Danbooru still accepts. Danbooru's preview does not check for this, so without the change such a note would look fine and then fail to save.
- Installs of v3.1.1, stuck on that version since v4.0, update by themselves again: the address they check, `MobileNoteAssist.user.js` on `main`, was empty and now holds a release, which takes its later updates from the `build` branch.

## [6.9.1] - 2026-12-28

### Fixed
- In the Embed view, a note with a line break inside an attribute (a `text-shadow` or a gradient written over several lines, a `title`) is drawn as on the site again. Danbooru now makes the line breaks of a note's text `<br>` on the server and leaves those inside attributes alone ([danbooru#7007](https://github.com/danbooru/danbooru/issues/7007), live since late December 2026); the script still replaced every one, so such a style was lost in the Embed view only. Such notes are rare, and the note's text itself was never changed.

### Internal
- Code nothing used any more is removed: six functions and a constant that only tests called (`addServerNote`, `isTempNoteId`, `getActiveModeGen`, `getIsInConfirmPipeline`, `isPreviewPaused`, `isPickingColor`, `PLAIN_BOX`), two type re-exports, twelve names `note-box-attrs/index.ts` passed on to no one, one CSS rule that could never match and two unused class names. Their tests check the behavior itself now. Names used in one file only are no longer exported.
- `utils/note-box-attrs/whole-note-style` (880 lines) is split in four, with no change in behavior: `text-transform` (the mirror, the stretch and the slant as one `transform`), `text-spacing` (writing the letter spacing and the line height) and `text-wrapper` (writing on the `div` that holds the text, a new one around it, and unwrapping one left bare). `whole-note-style` keeps what the whole note's style is and what a change to it means (501 lines). None of the three imports it back, and `index.ts` stays the only way in.
- The two functions with the most branches are split into smaller ones, with no change in behavior: `style-edits.applyStrokePick` (what the Strk picker writes) and `note-box-attrs/text-holders.findWrapper` (the `div` that holds the note's text).
- Build and lint dependencies updated for security advisories (`domutils`, `semver`, in the lock file only). Neither is in the userscript.

## [6.9.0] - 2026-12-24

### Added
- Embed › Text › Shape › Slant, for lettering on the side of a box, a sign or a wall. It sets the lines at an angle while the letters stay upright, where Box › Rotate tilts the letters too. Above 0° the lines fall to the right, below 0° they rise; the text turns around its middle, so it stays in place. The slider goes from −45° to 45° and catches at 0°, the field takes up to 80° either way. It is for the whole note and works together with Height and Mirror. The cover box itself stays a rectangle: Danbooru doesn't slant boxes.

### Changed
- Embed › Text › Size & align is now three rows, with every value in view beside its own slider instead of one at a time behind a button:
  - **Size**: Size, Spacing, Line.
  - **Shape**: Height, Slant, and Mirror, which was under the fonts.
  - **Align**: line alignment, No wrap (with its name on it) and the position pad, larger and with its title back.
- The − / + buttons beside the font size are gone: type a number for a 1% step. The popover is the same size as before.
- "Selection" (the size is for the selected text), "whole note", "no text" and "custom" show under each value's name.
- A note slanted by hand (`transform: skewY(16deg)`) is read: Slant shows its angle, and Height and Mirror work on it instead of saying "custom".

## [6.8.1] - 2026-12-24

### Fixed
- Danbooru's two Christmas themes, which an account whose theme is Auto gets on December 24 and 25. On the dark one (`christmas_night`) the note popover's Delete was dark red on a dark red button and could hardly be read; it is light red there now. On the light one (`candy_cane`) the Confirm popover is light, as on the other light themes. Other themes are unchanged.

### Internal
- `npm run e2e:markup` knows the two themes (danbooru `5d95121e0`) and reads the theme variables in every theme the site ships. A theme it knows but the site doesn't have yet is no failure.

## [6.8.0] - 2026-12-23

### Added
- Embed › Text › Size & align sets three more things for the whole note: the height of the letters, the space between them and the line height. Four buttons across the top — Size, Height, Spacing, Line — pick what the − / number / + and the slider change. Height stretches the letters up and down without making them wider, for tall lettering in a flat box, and along the box's tilt when the note is turned; it works together with Mirror. Spacing can go below 0. Line goes from tight to loose (125% is Danbooru's own) and also reaches the bold, colored and other styled words in the note. The image follows the slider, one press of ↶ takes an adjustment back, and the normal value leaves nothing in the text. A note stretched by hand (`transform: scaleY(1.5)`) is read, too.

### Changed
- Embed › Text › Size & align: the Position grid lost its title to make room for the four buttons, and "Selection" (the size is for the selected text) now shows over the number. The popover is the same size as before.
- Embed › Text › Font › Mirror also works on a note whose letters are stretched by hand; it used to say "custom transform".

### Internal
- `npm run e2e:markup` knows `.note-box.editing` in the form Danbooru's minified stylesheet has since 2026-12-22 (`.editing:is(… .note-box)`).
- The check that leaves Danbooru's `N` key alone inside a dialog looks for `dialog` only. Danbooru removed its last jQuery UI dialog on 2026-12-21 (`b34803c30`), and its own shortcut code dropped `.ui-dialog` in the same commit. Nothing changes in use.

## [6.7.0] - 2026-12-22

### Added
- Keyboard shortcuts for the style buttons, in both views: in the note's text box, Ctrl+B, Ctrl+I and Ctrl+U put the selected text in bold, italic or underline, Ctrl+Shift+X strikes it through, and Ctrl+, and Ctrl+. make it subscript or superscript (Cmd on a Mac). The same key again takes the style off, as a second press of the button does, and Ctrl+Z undoes it. The style panel doesn't need to be open. With nothing selected, or a selection that cuts into a tag, a message says what to select, as `Aa` does. The browser's own use of these keys (Ctrl+U shows the page source) is blocked while the note's text box has the focus. The buttons' tooltips name their keys.

## [6.6.1] - 2026-12-21

Nothing changes in use. This release carries the internal work done since v6.6.0: the largest files and the longest functions split into smaller parts, and branch tests for most of the code.

### Internal
- Branch tests for the Text tab rows, the gradient controls and the box settings reader. `utils/note-box-attrs/box-settings`: a background color whose alpha is no number kept, a radius kept as written when a corner longhand after it can't be read (an unreadable shorthand, three values, a word), a rotation too large for a number unreadable, `important` without its `!` no flag, and a radius the controls can't read still a setting compared by its normalized text. `ui/embed-text-size`: a size typed in the field kept while the row redraws, −/+, the field, alignment, No wrap and the pad pressed after the note was deleted under the row, −/+ on a size that can no longer be told, the slider moved with no note open, and a turned-off field's blur. `ui/embed-text-shadow`: text turned upside down, a shadow without a color keeping the color last picked, a HEX that is no color put back, a HEX being typed kept while the row redraws, the color it already has writing nothing, a slider let go with no note open, the pad pressed after the note was deleted or lost its text or got a hand-written shadow, and a whole-note size it can't read counted as 100%. `ui/embed-box-gradient`: the switch, the pad and swap pressed after the note was deleted or lost its gradient, the picked color pressed again, a press on the pad or its button leaving the pad open, and `withStopColor` on a box without a gradient. Branch coverage 91.9 → 100% (embed-text-size), 91.4 → 100% (embed-text-shadow), 91 → 99% (box-settings), 91.7 → 98.8% (embed-box-gradient); what is left is a radius merge called without a radius and the direction glyph for a way none of the nine cells has, which no caller can reach.
- Branch tests for requests, drafts, the undo log and the Color row. `api/csrf`: a network failure without a message, a fetch failure that is neither a TypeError nor a timeout passed on as it is, and a JSON error body with none of the known fields shown as it is. `state/draft`: drafts that are JSON null, a string, `savedAt` as text, note and log entries that are no pair or carry a third item, a null note, note state, step or text snapshot, a step of an unknown type and a delete step without a state, all dropped and removed; delete and transform steps kept; the sweep removing an empty entry. `state/note-collection` (`test/note-collection.test.ts`, new): a temp id without `crypto.randomUUID`, other notes' texts rewritten and taken back when a note is gone or changed again on one side, and `hasPendingOthers`. `ui/embed-color`: a swatch after the note was closed or deleted under the row, the default swatch off on a gradient, a swatch taking the focus from the HEX field, an eyedropper press after the note was closed or whose wait can't start, a clear spot read for a note deleted meanwhile, and a box already on the page background. Branch coverage 90 → 100% (csrf), 91.2 → 100% (draft), 90.7 → 98.7% (note-collection), 90.9 → 95.4% (embed-color); what is left guards elements built with the row, the default swatch while it is off, and a read while another is on its way.
- Branch tests for the Presets and Corners rows and for what drafts and the preview queue keep. `ui/embed-presets`: a hold that moves less than the slop, the context menu right after a hold, a slot that is off, a saved look taken out elsewhere (no prompt, no write), Delete answered after the list moved up, and a slot, Clear, Save, Copy or Apply pressed after the note was closed or deleted, lost its box settings, or the notes it counted got boxes of their own. `ui/embed-corners`: a tall box drawn full height, the vertical slider taking the horizontal one along when linked, a slide with no note open or a box not laid out. `state/draft-snapshot`: saving for edits the Confirm would send, delete and transform steps kept under the new id, the note that was open selected again. `state/sanitized-html`: two articles with one body, an http error without a status, a retry stopped by a 429 that goes back as a retry, a 429 answered after a cancel, a cancel while the next request waits its turn. Branch coverage 88.9 → 98.1% (embed-presets), 89.2 → 97.6% (embed-corners), 89.5 → 100% (draft-snapshot), 89.6 → 100% (sanitized-html); what is left are guards for an element built at boot, a pick that always has corners, and a copy or apply target that can't change under the row.
- Branch tests for the note boxes and the pickers. `ui/note-box`: a click on a box selects its note and stops there in active mode, does nothing and goes on outside it, and selects nothing for the click a drag ends in; the boxes hide once the image is gone and are not rewritten while it stays gone. `ui/text-highlight` (`test/text-highlight.test.ts`, new): calls before the mirror is built, the scroll moving the mirror with or without the tag dim, the first text line rounded down to its line (or taken as it is when the line height is not a length), and the marks left up when measured while showing. `ui/embed-text-mirror`: a shadow's offsets turning with the mirror, one side only; a press after the note was closed or deleted, or its text changed under the row (a transform of its own, no text left), writing nothing; a mirror that would pass 5000 characters refused. `ui/link-popover` and `ui/ruby-popover`: a tap inside the popover or on the ruby button keeping it open, closing with the note textarea gone, and a page without the note popover building nothing. `ui/image-eyedrop` (`test/image-eyedrop.test.ts`, new): no image, no note container, a file that failed before, a press while a read is on its way, the original view left on when it was on, a tap before the post size is known, a file, canvas or circle that gives no color, and a request with no button. Branch coverage 87 → 100% (note-box), 85 → 98% (text-highlight), 85 → 100% (embed-text-mirror), 88 → 95% (link-popover), 84 → 95% (ruby-popover), 86 → 100% (image-eyedrop). What is left there, and all of `confirm/error-modal`'s 4, are guards for elements the module built itself or events that always have a target.
- Branch tests for the touch and coordinate code. `interactions/image-pointer`: binding once, and again a second after the image appears; a tap or a mouse press on an image laid out at no size (a toast, no box, no drag); a send that starts while a tap waits for the image size, or in the middle of a mouse drag, leaving no box. `ui/embed-rotate`: the slider over a box too large to turn previews it in place; ±1°, the slider and a flip on a note at the length limit are refused and the row shows the angle back; a note gone from the post loses the home the row kept for it. `interactions/drag-resize`: handles and boxes out of active mode, a soft-deleted note's handle, a mouse press selecting an unselected soft-deleted box without a drag, another note's handle while the open one is over the length limit, an image at no size, a second finger, keys other than Shift and Alt, a key during a touch drag, and the resize floor shrinking with a pinch zoom. Branch coverage 86 → 91% (image-pointer), 87 → 90% (embed-rotate), 88 → 96% (drag-resize); what is left are guards for elements that are there once a gesture runs.
- The Embed rows' refresh functions and the next most branching ones split into named steps, with no change in behavior: `refreshTextShadowRow` (`ui/embed-text-shadow`, complexity 26 → 17: the shadow read into the controls' look, the controls), `refreshTextSizeRow` (`ui/embed-text-size`, 25 → 11: the size controls, the alignment and no-wrap buttons, the position pad), `refreshTextFontRow` (`ui/embed-text-font`, 21 → 16: the font buttons, scrolling the strip), `applyWholeNoteStyle` (`ui/embed-layer`, 24 → 13: the size, the theme color and the softening), `stylableRange` (`utils/note-markup`, 81 lines, 24 → 36 lines, 13: the unpaired tags, the visible text's span) and `moveLayer` (`utils/layer-order`, 124 lines, 23 → 23 lines, 8: the rules a swap sets, the moved note alone, raising or lowering, both ways). Functions over complexity 20: 8 → 2; over 100 lines: 6 → 5.
- The functions with the most branches split into named steps, with no change in behavior: `parseBoxLook` (`utils/box-look`, complexity 31 → 10: one check per stored key, read in order so the gradient is checked against the color) and `applyBoxLook` (26 → 1: the box settings it changes, then the alignment and size), `setWrapperStyle` (`utils/note-box-attrs/whole-note-style`, 30 → 3: a table of the wrapper's values and their checks, then the mirror and softening) and `writeWrapperStyle` (96 lines, 27 → 16 lines, 4: a new wrapping `div`, the stray `</div>` tags it drops, and restyling or unwrapping the wrapper there is), and `refreshColorRow` (`ui/embed-color`, 28 → 11: the HEX field and chip, the swatches). Functions over complexity 20: 13 → 8.
- The four longest or most branching functions split into named steps, with no change in behavior: `holderChain` (`utils/note-box-attrs/text-holders`, 104 lines → 49; the tag scan, the skip past what shows no text, and the holder are functions of their own), `patchBoxElement` (`box-patch`, 103 → 28: adding the element, applying the style updates, the level class, and taking out an element left empty), `refreshStylePopoverState` (`ui/style-popover`, 164 → 51: the tag buttons, the color tiles and buttons, the stroke color, the Size list) and `createStrokePicker` (`ui/stroke-picker`, 199 → 45: the overlay, the swatches, the HEX row, the Thickness and Sides rows, and one helper for a button that keeps the textarea's focus).
- Branch tests for the Strk picker (`test/stroke-picker-branches.test.ts`): the Advanced toggle and its label, the HEX field marking a bad color but not an empty one, ✔ and Enter on a bad color, presses on its controls keeping the textarea's focus and one on the dim overlay going no further, taps inside it or on a color button that are not outside taps, a stroke filled in without a color, a custom stroke's note until a thickness is picked, a late click after it closed writing nothing, and a page without the note popover. Branch coverage 83 → 90% (the rest are null guards for elements that always exist once it is built).
- Branch tests for the Embed popover's tabs (`test/popover-tabs-branches.test.ts`): the thumbs under the picked names (hidden until laid out, a jump the first time and when the tab changed, a slide on a tap, left alone where they stand, a jump under reduced motion), the rows sliding out and in from the side the new one lies on (the leaving row hidden again when its slide ends, a slide replaced by a newer one not ended by its own finish, the names, the side button and the tag dim on a tab change, nothing under reduced motion or where elements can't animate), turning a row's tab off, and calls before the header is built. Branch coverage 82 → 96%.
- Branch tests for the Embed preview (`test/embed-layer-branches.test.ts`, `test/embed-preview-branches.test.ts`): Danbooru's rotated-position correction (a turned note past the edge moved back and marked out of bounds, one bigger than the image drawn unturned), the radius metrics the Corners row reads, the paint order and a box added before another, the guards for a box without its inner border, a container outside the page and an SVG element; the Edge slider's soft edge while it moves, a Rotate move drawn where the turn puts the note and home again on release, drawing in idle callbacks within their time (one box when none is left, the callback cancelled when the view goes), what each entry point does while the view is down or the note is gone, and `imagePxPerNoteEm`. Branch coverage: `embed-layer` 84 → 97%, `embed-preview` 85 → 98%.
- `utils/note-box-attrs/whole-note-style` (1043 lines) is split in two, with no change in behavior: `note-box-attrs/text-holders` takes where the text starts and ends past the box settings, soft edge and gradient (`contentRange`), the `div` that holds all of it (`findWrapper`), the tag pairing and what the elements around the text add up to (`holderChain`, the `chain*` readers, `fontSizePercent`); `whole-note-style` keeps the reads and writes of that `div`'s style (558 lines). `note-text-shadow` takes what it needs from `text-holders`; `index.ts` stays the only way in.
- `confirm/batch` (1093 lines) is split in four, with no change in behavior: `confirm/send-result` (the send result's types, what the post PUT carries, and the failure list and counts the error modal shows — pure), `confirm/error-modal` (the Retry / Cancel modal, its keys and its wait) and `confirm/lost-posts` (POSTs whose answer was lost: looked up among the live notes and adopted, the adopted note's id handed back so `batch` renders it through its hook). Each is imported by `batch` only, never the other way; `batch` keeps the flow, the send and its locks (668 lines).
- `ui/popover` (1197 lines) gives two more parts their own modules, with no change in behavior: `ui/popover-side-stack` (the side buttons — original view, touch zones, ↶, Aa — with Aa's empty / stylable / blocked state and the `selectionchange` watch that keeps it current while the popover is up) and `ui/popover-actions` (the Commit / Cancel / Delete / History row, what each does, Ctrl/Cmd+Enter's route to Commit, and Commit off over the length limit). Both are imported by `popover` only, never the other way; `popover` keeps building and placing the popover, the textarea and the Embed view's switching (847 lines).
- `state/notes-store` (1478 lines, the largest file) is split in three, with no change in behavior: `state/note-collection` under it holds the `notes` and `actionLog` Maps, the undo-log writes (`pushAction`, `pushTextAction`, `rewriteNoteTexts`, `clearTextActionsForNote`, the checkpoint a Commit pushes) and the checks on one note's state (dirty, fresh, cover, worked on); `notes-store` re-exports what the rest of the script reads, so no importer changed. `state/draft-snapshot` over it turns the collection into a draft and back (`hasContentToSave`, `serializeForDraft`, `applyDraftSnapshot`), through the store's own functions — a restore's teardown is `discardAll`, which made the same hook calls. `notes-store` keeps the mode, the views, the selection and the commands that change them (970 lines).
- `ui/color-picker` has branch tests (`test/color-picker-branches.test.ts`, a fresh module per test): no note popover to live in, the other sub-modals closed on opening and the picker built once, the transparent swatch for BG only, the eyedropper off when the image can't be read, a fresh empty HEX field on each opening, black taken off on Text and kept on BG (swatch and ✔), a swatch pressed after the picker closed only giving the text its focus and selection back, a wrong HEX value marked (an empty one not), Enter held back while an IME composes, an outside tap in every place (closed picker, no target, the modal, the eyedropper's layer, a color button, the note or style popover, elsewhere — swallowed with its click, for 500 ms at most), the dim overlay, and the eyedropper's wait (the message when the note is hidden, the color upper-cased into the HEX field, a see-through spot, a second press, closing, a refused start, only the same picker wanting the color).
- `ui/embed-order` (the Order row) has branch tests (`test/embed-order-branches.test.ts`, a fresh module per test): a refresh while a row is lifted waiting for the drop on the same note and row (and being paid off by a later refresh), the lifted row dropped when another note is bound or another row opens, a picked note that no longer overlaps losing its mark, a note the preview hasn't drawn yet on top of its level, the pictures' sizes (34 × 26 at most, no side under 10) and corners (only once the box size can be read), "Aa" and "Cover", moves with no live active note, a dropped row's level, and the list scrolled to keep the moved row in view. The ▲ ▼ buttons' check for a deleted active note is gone: rows are built only for a live one, so it was always false.
- `interactions/scroll-fade` has tests for the mouse and the rest of its paths (`test/scroll-fade.test.ts`): a mouse held outside the popover (the scroll bar) fading the scroll and the scroll just after it is let go, a `pointercancel` ending the press like a `pointerup`, a press on the popover not counting, touch and pen pointers left to the touch events (a pen lifting doesn't end the mouse press), a fling starting just after the finger lifted, a `touchcancel` ending the finger, and the visual viewport's own scroll (a pinch-zoomed pan).
- `ui/create-hint` and `ui/note-chooser` have unit tests (`test/create-hint.test.ts`, `test/note-chooser.test.ts`, a fresh module per test). The hint: built once, put over its rect counter-scaled, shown again after a hide, hidden when the image goes or has no size, left alone by an update once hidden, and its "+" making the note and focusing it a frame later (nothing when no note was made or the hint is hidden). The chooser: its rows (new, deleted, a note that left the store, tags taken out of the text) and the new-note row, the two taps on a row and the mark moving between rows, the slide-out and a reopen during it, the outside tap swallowed (one on a box, the hint or the list itself goes through), and the edge it docks to with and without a visual viewport.
- `ui/toast` has branch tests (`test/toast-branches.test.ts`, a fresh module per test): a level it doesn't know shown and timed as info, the prompt's buttons (only the primary one marked) and its wait for an answer, a prompt cancelling the timer of the toast it replaces, its dismiss leaving alone a toast or a second prompt that took its place, and where the toast is put without a visual viewport (window scrolled) and in a zoomed one, at the top while a popover is under it (the viewport's own offset counted). Branch coverage of the file 75% → 97% (the two left can't be reached: the toast, once built, stays).
- `ui/style-popover` (1549 lines, the largest file) is split in three, with no change in behavior: what tells the elements around a selection and the edits made to them (`detectOuterLayers`, `wrapped`, `withOpenTag`, `withoutLayer`) are pure and moved to `utils/selection-markup`; every write the style panel and the Embed view's Size and Font rows make to the text is `ui/style-edits` (span values, stroke picks, tags, links, ruby, one ↶ step each), which runs the listeners `onStyleEdit` took after a write instead of importing the panel; and the Font list is `ui/style-font-list`. `ui/style-popover` keeps the panel, its buttons, their state and its place, 853 lines. New unit tests for the two new modules (`test/style-edits.test.ts`, `test/style-font-list.test.ts`): calls with no textarea, no active note or a selection nothing can be styled in, the listeners, the stroke picker's one step per opening, and the Font list's keys and presses. Branch coverage of `ui/style-edits` 100%, of `ui/style-font-list` 97% (the one left can't be reached).
- `api/notes` and `api/posts` have branch tests (`test/api-branches.test.ts`, a fresh module per test): one notes load shared by callers while it runs and a new one after it ends (also after a failure), no post id in the URL (notes, post size, the tag string), the notes query and its paging (five full pages at most, the next cursor below the lowest id, a short page is the last), a POST or PUT for a note without text sending an empty body, a DELETE with none, a preview answer that is empty or has no string `sanitized_body`, the post size taken from what is already known, one post request shared, an answer without width or height (or with zero) not kept so the next call asks again, a failed request not kept either, and a post without a tag string. Branch coverage of `api/notes` 63% → 100%, of `api/posts` 79% → 100%.
- `ui/arc-menu` (the floating button's menu) has branch tests (`test/arc-menu-branches.test.ts`, a fresh module per test): opening and closing twice, before the menu exists and without the floating button, the toggle, an item closing the menu before it acts, a tap outside closing it and being swallowed (one on the button or the menu goes through), Esc, and its place with and without a visual viewport, scrolled and zoomed. Branch coverage of the file 53% → 91%.
- `ui/popover` has branch tests (`test/popover-branches.test.ts`) for what had none: the Cancel, Delete and History buttons (History opens the version list in a new tab, and stays off for a new note), the touch-zone and ↶ buttons, Ctrl/Cmd+Enter held back while an IME is composing, `selectionchange` counted only while the textarea has the focus, the popover's place with and without a visual viewport, refreshes and text undo for a note the popover isn't bound to, and calls with no note open. Branch coverage of the file 80% → 94% (the rest can't be reached).
- `ui/tag-popover` (the Confirm popover) has branch tests (`test/tag-popover-branches.test.ts`): a post read without the embedded flag, a second opening cancelling the first, its place with and without a visual viewport, `translation_request` turned on and locked when only `check_translation` or `partially_translated` came in, a press on the locked switch, presses and keys after it closed, and Esc, Ctrl/Cmd+Enter and other keys. Branch coverage of the file 83% → 92% (the rest are guards that can't be reached).
- `confirm/batch` has branch tests for what the send flows above it don't reach: a 429 on a DELETE skipping the DELETEs after it, the error text of a thrown string or an empty `Error`, a POST answer without geometry or body (the sent values, rounded), a PUT for a note that is gone, the sent states of POSTs with an unknown outcome kept once each (refused and skipped ones not at all), a note this batch created never taken for a lost POST, a stored copy without a body, and the error modal's keys and a second opening. Branch coverage of the file 82% → 96% (the six left can't be reached).
- `ui/floating-button` has branch tests (`test/floating-button-branches.test.ts`, a fresh module per test): the margins read when it loads (stored, nonsense, the v2 flag taken out), icon, badge (`99+`), position and hiding before and after the button exists, hiding for a focused field (not a checkbox) and for Danbooru's own editor, the position with and without a visual viewport, the double tap and the tap after it, a tap too late, the 10 px slop on both ends of a tap, the mouse (click, held drag, moves with no button), the long press (menu closed, buzz, iOS without one, a second finger's timer), and the drag's limits and saved place. Branch coverage of the file 59% → 99% (the one branch left can't be reached: the long-press timer is always set while a press goes on).
- `ui/popover` (1854 lines, the file most commits touched) is split in four, with no change in behavior: `ui/popover-icons` (the side buttons' icons), `ui/popover-preview` (the Preview / Edit toggle and the sanitized-HTML view; the sink's own type check moved with it), and `ui/popover-embed` (the Embed rows: building and refreshing them, the write every Box-tab control goes through, the original-view button). `ui/popover` keeps the popover itself, the textarea, the side stack and the action row, 1197 lines; the new modules don't import it. New unit tests for the two that hold logic (`test/popover-preview.test.ts`, `test/popover-embed.test.ts`): branch coverage of the Preview 71% → 96%, of the Embed rows' wiring 82% → 96%.
- `ui/order-drag` (dragging an Order row to its place) has unit tests (`test/order-drag.test.ts`): a finger or pen lifting after the hold, a move past the slop or a `pointercancel` leaving it to scroll, the mouse lifting only once it moves, presses that start nothing (a row's buttons, another button than the first, a second finger, a row that may not be dragged or that left the list, a list of one row), the gap opening both ways at the neighbours' middles, the edge scroll and a list that can't scroll further, drops and the slide home, `cancelRowDrag`, a new drag begun during the slide home, the swallowed click, and the page held still only while a row is lifted. Branch coverage of the file 66% → 100%.

## [6.6.0] - 2026-12-20

### Added
- Style panel (Aa), both views: the Text, Strk and BG pickers have an eyedropper button beside the HEX field. Press it, then tap a spot on the image: the color there goes into the HEX field and the picker stays open, so you can check it or change it before ✔ applies it (closing the Strk picker keeps it too). In the Embed view the open note is hidden while it waits, as with Box › Color. A see-through spot only says so; the button again, Esc or closing the picker stops waiting. It reads the image file like the Box › Color eyedropper, which now shares its code (`ui/image-eyedrop`).

### Changed
- Confirm popover: when there are no note changes (it opens then only for the Embed notes switch, in the Embed view or with a value set earlier), Submit is dimmed until the switch differs from the post's setting. Pressing it, or Ctrl/Cmd+Enter, says `Nothing to send — switch Embed notes first` and keeps the popover open; before, Submit closed it with `No changes to send`.

### Fixed
- Embed view, Box › Presets › Copy with a mouse: a click on the note to copy from that was held half a second or more copied its look but then opened that note instead of keeping the one being edited. The click is now ignored however long the button is held.

### Internal
- `ui/style-popover` has unit tests for the parts the tag and font tests didn't reach (`test/style-popover.test.ts`): the link and ruby buttons with their modals (a link inside the selection goes, the reading loses `<>"`, taking a ruby off drops every reading), the Text, Strk and BG buttons (a second press closes the picker; Strk writes a thickness at once and keeps one undo step for the whole opening), the Size select, the font list's Esc and outside presses, Preview, the panel staying up while a picker is open, what the swatches read, stroke picks that write nothing, and where the panel sits on a narrow screen. Branch coverage of the file 69% → 88%.
- `npm run e2e:live` starts by checking that what the script relies on in Danbooru's page is still there (`e2e/markup.mjs`; `npm run e2e:markup` runs it alone): the post page's markup, the selectors the native-conflict guard watches, the theme names and their variables, the sanitizer keeping `var()` colors, and — driving Danbooru's own `notes.js` — the floating button hiding in translation mode and while the note editor is open. Each failure names the module that relies on it.
- e2e `native-n-blocked`: the mock page's Add note link is now a real link to `/notes/new`, as Danbooru made it on 2026-12-19 (before, `#`), and the scenario checks that in Edit mode a click — Ctrl or Cmd click included — opens no page and no tab. `interactions/native-block` already default-prevented the click; this keeps it that way.
- `npm run e2e:live` works again: since v6.4.0 the userscript added to each copy broke (`Unexpected end of input`), because the bundle holds a `$` pattern that the page-insertion read as a replacement pattern.

## [6.5.0] - 2026-12-20

### Added
- Embed view, Box › Color: the eyedropper on a see-through part of the picture gives the box the page's own background instead of saying it couldn't read the image. Danbooru draws nothing behind a transparent image, so the page shows there, in each viewer's theme; the box is written as `background-color: var(--body-background-color)` and so matches every theme, where a white box stood out on a dark one. The note's text takes the page's text color (`color: var(--text-color)` around it), since Danbooru draws embedded text black on every theme. The HEX field reads `page` and the chip shows the theme's color. Danbooru's sanitizer allows no theme color in a shadow or a gradient, so Edge and Gradient are off on such a box and taken out when it gets the page background (a toast says so). A swatch, a typed color or the default leaves it and takes the added text color off again; ↶ undoes each step whole. On a cover with no text yet, what you type goes inside the text color. Presets, Recent and Copy carry the page background; `Apply to others` leaves it out, since it never changes other notes' text. Notes others wrote this way show the same.

### Changed
- Embed view eyedropper: only pixels at least half opaque count toward the color, so the faint fringe of a transparent image no longer tints it, and the spot read near the image's edge stays on the image.

### Internal
- `utils/note-box-attrs`: `PAGE_BACKGROUND` and `isPageBackground` (box settings), `THEME_TEXT_COLOR`, `WholeNoteStyle.color` / `WholeNotePatch.color`, `addThemeTextColor`, `removeThemeTextColor` and `blankNoteCaret` (whole-note style); `featherBlock` and `gradientBlock` answer `page`. A new whole-note `div` of a note without text goes at its start. `utils/cover-color.readPointColor` returns `CLEAR_SPOT`. Unit tests in `test/page-background.test.ts`, e2e `embed-eyedropper-clear-spot` (a light and a dark theme), and the mock page has Danbooru's `--body-background-color` and `--text-color`.

## [6.4.3] - 2026-12-20

### Fixed
- While Edit mode is on, the script blocks exactly the keys that open Danbooru's own note editor, matching them the way Danbooru does. On a Dvorak or Colemak layout the key that types `n` opened Danbooru's editor next to the script's, and the key in N's place (`b`, `k`) was blocked with a message instead. `n` pressed in a drop-down list, such as the style panel's Size and Font lists, picks an item again instead of showing that message. Keys in a radio button, a range slider or a dialog, and keys of an IME conversion, are left alone too; Danbooru ignores all of them.

### Internal
- `interactions/native-block` has unit tests (it had none): while Edit mode is on, Danbooru's `n` shortcut and its `Add note` link (`#translate`) are swallowed before Danbooru's own listeners, with Caps Lock and on Korean, Russian, Dvorak and Colemak layouts too; N with a modifier, keys in a field, a drop-down list or a dialog, IME keys and everything while Edit mode is off go through; the toast shows once per 2.5 s for keys and clicks alike. e2e `native-n-blocked` does the same with real key presses, and the mock page's `#translate` link has Danbooru's current markup.

## [6.4.2] - 2026-12-19

### Fixed
- The floating button hides again while Danbooru's own note edit window is open, and Shift+N says why instead of turning Edit on. On 2026-12-18 Danbooru replaced that window (a jQuery UI dialog) with its own `<dialog>`, which the script no longer recognized; a note box being edited (`.note-box.editing`) still kept the guard working, so this restores its second signal. The script now counts an open `dialog.note-edit-dialog` and also watches the `open` attribute, since such a dialog is added to the page closed and then opened.

### Internal
- `state/native-conflict` has unit tests (it had none), and e2e `native-edit-dialog-hides-button` opens and closes a dialog the way Danbooru's `Dialog` does.

## [6.4.1] - 2026-12-19

### Fixed
- On a laptop with a touch screen, a mouse drag that made a box and was let go off the image no longer makes the next finger tap on the image do nothing.

### Internal
- `interactions/keyboard` has unit tests (it had none): what Esc, Ctrl+Z / Cmd+Z, Shift+N and Shift+Enter do, and when they stay out of the way — another field, an IME conversion, a send on its way, the Confirm popover or the error modal. The one handler of 94 lines is split into one function per key, with the same behavior (the tests pass on both).
- The mouse's drag-to-create on the image has unit tests: the ghost, the note it leaves, a press that is a tap, pointercancel, the click a drag ends in, the gestures it leaves alone, and a tap that waits for the image's size; e2e `mouse-drag-create` does the same with a real mouse and finger. `interactions/image-pointer` is covered from 41% of its lines to 92%.
- The linear-time tests of the note text parser compare an input with one four times as large (about 4 times longer is linear, 16 quadratic) instead of a time limit, which coverage instrumentation broke. `test/linear-time.ts` holds the check, with a test that it passes a linear scan and fails a quadratic one.

## [6.4.0] - 2026-12-19

### Added
- Embed view, Box › Color: a Gradient switch at the start of the line under the swatches gives the box two colors. On, it starts from the box's color to a darker one (a lighter one for a dark color), top to bottom. Next to it are the two colors — tap one, then a swatch, the HEX field or the eyedropper changes that one — a direction button and ⇄ to swap them. The direction button opens a small pad of nine: the eight around the edge send the second color toward that side or corner, the middle one spreads it from the middle out. The image shows each change at once, and each is one ↶. The first color stays the box's own color, so the note still has that color where a gradient can't be shown, and Presets keep the gradient with the rest of the look. A gradient and the Edge slider don't go together: the slider comes back when the gradient is switched off. A gradient written some other way in the note's text shows `custom gradient` and is left as it is. Like the edge, it is written as a second, empty element after the box settings.

## [6.3.0] - 2026-12-18

### Added
- Embed view, Text › Font: a Soften slider beside the Mirror buttons blurs the letters a little, so the translation doesn't look pasted onto a picture whose own text is soft — most visible on a small image shown large. It goes from 0 to 2 pixels of the original image, in quarter steps, and the image shows it while you drag. It blurs the text, its stroke and its shadow, not the box's color, and it stays the same on the image when you change the font size. A note blurred some other way in its text shows the slider off and keeps its own.
- Embed view, Box › Color: an Edge slider under the swatches softens the box's edge — its color fades out past the outline, so a cover over the picture's own text doesn't end in a hard line. It goes from 0 to 3 pixels of the original image and shows on the image while you drag. Inside the box nothing changes, so what a cover hides stays hidden, and the edge keeps the box's color and corners when you change them. It is written as a second, empty element after the box settings in the note's text.
- While you scroll the page with a finger outside the note popover (or the mouse wheel, or the scroll bar), the popover and the style panel turn almost clear, so you can see what they cover; they come back when the scrolling stops. A drag that starts on the popover, or the scroll a keyboard causes, leaves them as they are. Both views.

### Changed
- Embed view: the Text tab's first row is named **Edit** (it was Text, right beside the tab of the same name).
- Embed view, Box › Color: the swatches are one line, seven to its width; when the post uses more colors, half of the next shows, and you swipe it (or scroll it with a mouse) for the rest. The default color stays the seventh.
- Embed view, Text › Font: the Mirror buttons show only their icons, to make room for Soften. Their tooltips still say which way each turns the letters.
- Embed view: a row that can't be used on a note without text says so the same way everywhere — `no text` after its name (Size & align said nothing, Shadow a sentence of its own).
- Embed view: the Rotate slider is as tall to press as the other controls (44 px), and the Size and Shadow sliders a little taller (36 px, from 28).
- Stroke and background color pickers: the "no color" swatch stands left of the HEX field, so the fourteen colors are two full lines (it left one swatch alone on a third line).

## [6.2.1] - 2026-12-15

### Fixed
- A tap on the image right after turning on Edit or Embed no longer makes a box while the post's notes are still loading: until their boxes are in, a tap only shows "Loading notes — tap again in a moment". Before, a tap in that moment made a new box, often on top of a note that was about to appear. If the notes can't be loaded, boxes can be made as before.

## [6.2.0] - 2026-12-15

### Added
- Mouse: the selected box has a resize handle on each corner and in the middle of each side, in both the Edit and Embed views. A corner resizes toward that corner (top right and bottom left too, which used to move the box), and a side changes only that side. Drag the box itself to move it. Shift and Alt work on every handle; Shift on a side keeps the shape by growing the other way around the middle. The larger corner touch zones and the triangle in the corner are gone with a mouse. On a phone nothing changes.
- Ctrl+Z (Cmd+Z on a Mac) undoes the last change to the open note, the same as ↶: a move, a resize, a style, a Commit. Right after typing in the note's text box it undoes the typing instead, until you click anywhere else.

### Changed
- Embed view, Box › Corners: picks add up. With all four corners picked, a corner or side press picks just that, as before; after that, a press on an unpicked corner or side adds it, and a press on one that is already picked takes it out. The middle, or taking out the last one, picks all four again.
- Style panel, Strk: a thickness or side picked under Advanced shows in the note at once (in the Embed view, on the image), so you can see it before you close the picker. Closing it any way — the ✔, pressing Strk again, a tap outside it — keeps what you see, and a color typed but not applied yet is applied. Before, only ✔ or a swatch wrote anything, and the other ways out threw the choice away. ↶ takes back everything from one opening in one step.

## [6.1.1] - 2026-12-15

### Changed
- Embed view, Text › Font and Box › Presets: the font strip and the line of saved looks scroll with a mouse. The wheel moves them sideways, and a press-and-drag pulls them along without picking the font or look it started on (or asking to delete a saved look held during the drag); a plain click still picks. Before, they didn't move with a mouse at all.

## [6.1.0] - 2026-12-15

### Added
- Embed view, Text tab: a Font row. A strip of the fonts Danbooru serves — Default and its twelve note fonts, each drawn in its own font — sets the font of the selected text, or of the whole note when nothing is selected, in one tap (one ↶ step). The strip scrolls sideways without moving the page. A font Danbooru draws under another name (`Comic Sans MS`, `Impact`, …) lights its button; a font outside the list is left alone and the row says so.
- Embed view, Box › Order: a row can be dragged to its place. On a phone, hold the row for a moment until it lifts, then move it; a swipe that starts right away still scrolls the list. With a mouse, just drag it. The list scrolls by itself at its top and bottom edges, the drop is one ↶ step (the same as pressing ▲ or ▼ that many times), and ▲ ▼ stay for one place at a time.
- Mouse: hold Shift while resizing a box to keep its shape, or Alt (Option on a Mac) to resize it around its center; hold both for both. Shift while moving a box keeps it to a straight line across or down. A key pressed or let go during the drag takes effect at once. The image edge stops a box that keeps its shape on both sides together. On a phone nothing changes.

### Changed
- Embed view, Text tab: the Mirror buttons moved under the fonts in the new Font row (the Mirror row is gone), with shorter names: Left–right, Up–down, Both.
- Embed view, Box › Corners: a corner or side press picks just that corner or side, so the sliders change only it; the middle, or the same press again, picks all four corners. Before, a press added or took out its corners, so with all four picked a corner press left the other three.
- Edit view: the note text box works as in the Embed view's Text row. Tags are dimmed so the words stand out, a note opens scrolled to the line its text starts on, and with a mouse the cursor is already before its first word (on a phone nothing is focused, so the keyboard stays down).
- Embed view: the style panel's Font list is hidden, as its Size list already was; the Font row does that job. The Edit view's style panel is unchanged.

### Fixed
- Style panel, Font: `slab sans`, `slab serif`, `formal serif` and `formal cursive` are saved. They were written as `font-family: "slab sans"` inside a `style="…"`, which ends the style at the first quote, and picking another font over them broke the tag (`<spanslab sans"" …>`). They are written in single quotes now, and a font written either way (or as Danbooru sends it back, `&quot;slab sans&quot;`) lights its row in the list.
- Style panel: picking a font, size, color, background or stroke again no longer piles span on span. A selection that takes in a span's own tags changes that span — before, a new span went around it and the old one inside won, so the text didn't change. A selection wider than an earlier pick takes the same setting out of the spans inside it, so the new value shows on all of it; Default takes it out of all of them.
- Style panel, B / I / U / S, sub / sup, TL note, code, link and ruby: a selection that takes in the tag (`<b>Hello</b>` selected whole) shows the button on, and a press takes the tag off; before, the button showed off and a press wrapped it again (`<b><b>…</b></b>`), so it could not be taken off. Applying one to a wider selection takes the same tag out from inside first (no more `<sub>` in `<sub>`, drawn smaller twice, or a link in a link), and taking it off takes off those inside too. Each press is one ↶ step.

### Internal
- `ui/slider-row`: the slider and field wiring of Rotate, Size & align, Corners and Shadow in one place — a slider writes on release only for the note its drag began on.
- `utils/note-box-attrs` (2,085 lines) is a folder of six parts behind an index with the same names; an architecture test keeps callers on the index.
- `utils/selection-markup`: what the style panel does inside a selection (whole elements read as the text they hold, the same value or tag taken out from inside), with `note-markup.matchTagPairs` pairing tags in one pass.
- `style-popover.detectOuterLayers` reads tags with `scanTags`, the one tag scanner, and a tag's style as the browser does (unquoted or with character references).
- The Embed popover's rows are listed once, in `popover.ts`'s `EMBED_ROW_PARTS`.
- `utils/note-fonts`: the note fonts and the aliases Danbooru serves, shared by the style panel's Font list and the Font row.

## [6.0.3] - 2026-12-15

### Fixed
- Safari with a Korean, Japanese or Chinese keyboard: the Enter that picks a character in the link, ruby, color and stroke boxes no longer confirms the box with the word half typed.

### Changed
- Link box: only web addresses (`http`, `https`) and paths on Danbooru are accepted, the same links Danbooru keeps in a note. Anything else closes the box without making a link, where Danbooru used to drop it on saving.

### Internal
- `CLAUDE.md` is down from 81 KB to 52 KB: the Embed view's rules moved word for word to `docs/rules/embed.md` (sections per row), with a line on each left behind. The checks run in three tiers — while editing (`tsc` and the related tests), before a commit (`npm run check`, new: lint + build) and before a release (all e2e) — and no longer run the tests and `tsc` twice.
- CI runs `npm run lint` before the build, so a push that breaks the code style no longer publishes a build.
- `createPopover` (400 lines) is split into one builder per part of the popover (header, textarea, Preview, Embed rows, side buttons, Commit row, credit line); the DOM it builds is unchanged.
- `src/styles.ts` is split into one part per panel under `src/styles/` (12 files, the largest 536 lines); `STYLES` joins them in the old order and the CSS is unchanged.
- Unit tests for the link, ruby, color and stroke boxes (`test/sub-modals.test.ts`): the link filter, the IME guard on Enter, the outside-tap close and its 500 ms click suppression.

## [6.0.2] - 2026-12-14

### Changed
- Embed view, Text › Text: the tags in the note's text are dimmed, so the words you are writing stand out from the box settings and style tags around them. The text itself, the caret and the selection look as before.
- Embed view with a mouse: when the Text row comes up (a note opened on it, or the row picked), the cursor is already in the note's text, before its first word. On a phone nothing is focused, so the keyboard doesn't come up when you only want to read.

## [6.0.1] - 2026-12-14

### Changed
- A tap on the image outside the open note now keeps what you did in it, like **Commit**: text, box settings, moving and resizing. It used to throw away everything since the last Commit, the way **Cancel** does. **Esc** and **Cancel** still undo. A new box with nothing in it is still removed.
- Embed view: the **eyedropper** now picks a point. Press it, then tap the spot whose color you want — anywhere on the image, a bit of the bubble between the letters will do. While it waits the note is hidden so you can see the image; it comes back after the tap. It used to read the whole area under the note, which failed when lettering filled most of it. Esc or a second press stops waiting.
- **Aa** and the style panel leave out the tags that hang off the ends of a selection (`>This … know!?</b>`), so a selection that is one character off next to a tag no longer blocks the styles.

### Fixed
- Embed view: the body length no longer runs into the row names (`Shadow`) on a PC. It now sits on the bottom line next to "view help", on both tabs, and the Text tab's row names are back at full size.

## [6.0.0] - 2026-12-14

Embedded notes. A second view, **Embed**, draws every note on the image the way Danbooru draws an embedded note, and its popover has controls for the box (color, corners, rotation, order, presets) and for the text on it (size, alignment, mirror, shadow) — no HTML to type. The Edit view works as before; what is different there is listed under Changed.

### Added

- **Embed view.** The arc menu has a third item, 🎨 **Embed**. In it the image shows the notes as Danbooru will draw them once the post has embedded notes: box color, round corners, rotation, text size and all. Outlines keep the Edit view's colors (blue on the server, green changed, red deleted, orange selected). A note's text is drawn from Danbooru's own sanitizer, so a moment after you stop typing the image shows exactly what readers will see; until the answer comes the text is drawn dimmed. Switching between Edit and Embed keeps your notes, the undo history and the draft.
- **Covers.** A tap on empty image space in the Embed view makes a **cover**: a white box with no text, for hiding the original lettering. A cover you never touch goes away when you tap elsewhere; one you moved, resized or styled is kept. Text goes on it in the Text tab. In the Edit view the same tap still makes an empty text note.
- **The Embed popover has two tabs, Box and Text**, in the size and place of the Edit popover. Every change shows on the image at once and is one ↶ step.
  - **Box › Color.** Swatches (white, black, the colors other notes on the post use, Danbooru's default), a HEX field, and an **eyedropper** that reads the bubble color under the note from the image itself. It takes the most common color, not an average, and says `⚠️ Mixed colors here — check the color` when the area isn't mostly one color.
  - **Box › Corners.** Pick a corner, a side or all four, and round them with a slider; unlink the two sliders for oval corners.
  - **Box › Rotate.** A slider to ±180° that catches at every 45°, `−1°` / `+1°` buttons and an angle field, plus three flips that mirror the box's shape without mirroring its text.
  - **Box › Order.** The selected note and the notes that overlap it, top first, with ▲ ▼ to move one. A ⚠ marks notes whose order Danbooru doesn't fix.
  - **Box › Presets.** A recent look, three built-in ones (Bubble, Round, Square) and up to ten of your own (hold one to delete it); **Copy** takes the look of a note you tap; **Clear** takes the box settings out; **Apply to others** gives this box to every note on the post that has none, after asking, and one ↶ takes it back.
  - **Text › Text.** The note's text, as in the Edit view. `Aa` opens the style panel.
  - **Text › Size & align.** Font size of the selected text or of the whole note (a slider that catches at 100 / 150 / 200%), line alignment, `No wrap`, and where the text sits in the box (a 3 × 3 pad).
  - **Text › Mirror.** Turns the letters over: left to right, top to bottom, or both.
  - **Text › Shadow.** One drop shadow or glow for the whole note: direction, distance, blur, black / white / HEX. It lives alongside a stroke from the style panel, and says `Hidden by the stroke` when the stroke would cover it on this screen.
- **Show original.** A side button of the Embed popover hides the selected note's cover and text, so you can read what is under it.
- **Embed notes switch in the Confirm popover.** It sets the post's "embedded notes" setting. It is on in advance when the send gives a note a box, shows on posts that already have embedded notes, and can be switched either way; turning it on says how many notes will be drawn on the image. A changed value appears in the summary as `Embed notes: Off → On`, counts on the orange badge, and is kept in drafts. With nothing else to send, Confirm in the Embed view opens for the switch alone.
- **`Box added: N notes` in the send summary.** Notes that only got a box, their text untouched, are counted on a line of their own instead of under `Edited` — these are often other people's notes, changed several at once by Apply to others.
- **Rotated notes stay where Danbooru leaves them.** Danbooru pushes a turned note back inside the image and marks it "out of bounds" when its corners reach past the edge. The Rotate row moves the note in as far as the angle needs (and back when you turn it back), refuses an angle that fits nowhere, and a turned note can't be dragged or resized past that limit.

### Changed

These also apply if you never open the Embed view.

- **The arc menu has three items**: Edit, Embed and Confirm, a little closer together. Tapping the item of the view you are in turns editing off; tapping the other one switches view. The floating button shows 🎨 in the Embed view.
- **A note with a rotation can't be moved or resized past the image edge it would be pushed back from**, in the Edit view too. It stops a couple of pixels short of the right and bottom edges, as Danbooru requires.
- **The Font list is the script's own**, not the system picker: each font is shown in its own typeface on a phone as well.
- **The Stroke picker opens on the stroke the text already has**: its color in the HEX field, its thickness and sides under Advanced. Choosing only a new color keeps the shape, `Custom stroke` marks a shape the picker can't draw, and removing the stroke leaves a shadow in place.
- **The style panel opens where it fits**: right of the note popover, else left, else below, and it keeps its side while you pan or zoom. The fixed 600 px rule is gone.
- **Confirm on a post that already has embedded notes** shows the Embed notes switch (see above). On other posts a plain Edit send looks as before.
- **While the Confirm popover is open, taps on the image do nothing.** Before, a note tapped behind it could be opened and changed, and the change was not part of what the summary showed.
- **Scrolling to the end of the note text, the Preview or the error list no longer scrolls the page.**

### Fixed

- **The first tap after dragging a box on a touch screen was ignored** for half a second.
- **A tap on the image while the selected note was over 5000 characters** left a box with no popover; now nothing is made.
- **`Aa` right after selecting text** could act on the earlier selection and say nothing was selected.

### Storage and requests

- One new `localStorage` key, `dmna_embed_presets`: the Presets row's recent and saved looks.
- In the Embed view the script asks Danbooru's note preview for the text you edit (at most two requests a second, paused for a minute if Danbooru says to slow down), and the eyedropper loads the post's image file once more to read its pixels. Still nothing leaves for anywhere but Danbooru.

## [5.3.2] - 2026-12-12

The script's buttons keep their own look instead of picking up Danbooru's white hover and disabled backgrounds.

### Fixed

- **Tag switches no longer get a grey or white block around them.** In the Confirm popover, a locked switch (Translation request while Check translation or Partially translated is on) had a grey rectangle behind it, and the switch tapped last a white one. Only the switch itself changes now.
- **Submit and Cancel stay readable under the mouse.** Pointing at Cancel turned it white with white text on a dark theme. The same goes for Retry and Cancel after a failed send.
- **Icon and style buttons keep their dark look.** The touch-zone, undo and `Aa` buttons and the buttons of the style panel turned white with a shadow when pointed at or, on a phone, after a tap. They now stay dark with white text: a light blue tint under the mouse, a stronger one while pressed, and nothing left behind after a tap on a phone. Commit / Cancel / Delete / History still look like Danbooru's own buttons, as before.

## [5.3.1] - 2026-12-12

Note boxes stay under panels opened by other scripts, and the floating button hides while one is open.

### Fixed

- **Note boxes no longer show through panels of other scripts.** In Edit mode the boxes were stacked far above the page, so they stayed visible on top of a full-screen panel opened by another userscript. They now stack in the same range as Danbooru's own notes, so whatever covers those covers the boxes too.
- **The floating button hides while a window of Danbooru Personal Favorite Pages is open.** It used to sit on top of the panel and cover its controls. It comes back when the window closes.

## [5.3.0] - 2026-12-12

Messages got a design pass: they stay off the note popover, keep a margin, last long enough to read and close on a tap. A dimmed `Aa` says why.

### Added

- **A dimmed `Aa` says why.** With nothing selected, tapping `Aa` used to do nothing; it now shows `Select the text to style first`. With a selection that cuts into a tag, pressing it still tints the note's text and now also shows `Select only the note text, not part of a tag`.

### Changed

- **Messages stay off the note popover.** A message normally appears at the bottom of the screen. While the note popover is there (typically with the keyboard up) it appears at the top instead, so it no longer covers Commit / Cancel / Delete or the text you are editing.
- **Messages keep a margin and wrap evenly.** A long message ran from one screen edge to the other; it is now at most 380 px wide with a margin on both sides, at any zoom, and its lines are balanced.
- **Messages are easier to see and read.** They have a border and a shadow (on Danbooru's dark theme they had no visible edge), the level color is the whole border instead of a sliver on the left, and fading in is quicker.
- **Messages stay long enough to read, and a tap closes one.** Every message is up for at least 4 s (a success message was 1.8 s) and a long one for up to 8 s, by its length. Tapping a message closes it at once without closing the popover or the keyboard.
- **Shorter, more uniform messages.** Every warning and error now starts with `⚠️` and says what to do: `⚠️ Couldn't load image info — try again`, `⚠️ Couldn't load notes — try again`, `⚠️ Couldn't load tags — try again` (were `Failed to load …`) and `⚠️ Can't check the server — try again` (was `Can't verify what the server saved — check your connection and retry`). `No changes to confirm` is now `No changes to send`, and `Drag to reposition` lost its `✥`.
- **The draft prompt's buttons are larger** (40 px high) and show keyboard focus.
- **Screen readers** are told about messages (errors at once, the rest politely).

### Fixed

- **`Aa` on a deleted note** is off like the other controls.

## [5.2.1] - 2026-12-11

The Confirm popover is light on Danbooru's light themes.

### Changed

- **The Confirm popover follows Danbooru's theme.** On a light theme (Light, Pumpkin Spice, or Auto on a light system) it now has a light background with dark text, and the counts in the send summary are black; on a dark theme it looks as before, with white counts. The summary labels use darker shades of the same colors on the light background, so they stay readable. The note popover and the style panel are still dark on every theme.

## [5.2.0] - 2026-12-11

The style button knows which part of a note is text, resizing stops at the image edge, and the send summary is color-coded.

### Added

- **The style button checks what you selected.** `Aa` now opens only for a selection the style buttons can wrap cleanly: text between the tags, or text together with whole tag pairs. A selection that starts or ends inside a tag (for example in the middle of `<span style="…">`), or takes only half of a pair, would have produced broken markup; for those the button is dimmed and the style panel closes. Tags are read the way Danbooru reads them: a `>` inside a quoted attribute value (`href="/posts?tags=score:>10"`) does not end the tag, and elements that need no closing tag (`<li>`, `<p>`, `<rt>`) count as whole.
- **Hold the dimmed `Aa` to see the note's text.** While you press it, the parts of the textarea that are rendered text are tinted and the tags are left plain, fading in on press and out on release, so you can see where to put the selection. A short tap shows it briefly.

### Changed

- **Send summary colors.** `New` is green, `Edited` amber and `Moved` blue; `Deleted` stays red and is the only bold one. The counts next to them are white.

### Fixed

- **Resizing past the image edge grew the box the other way.** With a box against the bottom or right edge, pulling its resize handle further out made it grow upward or to the left instead; pulling the top-left handle past the top or left edge moved the opposite corner. A handle now stops at the edge and the rest of the box stays where it is.

### Security

- **Development dependency update.** `cross-spawn` 7.0.6 → 7.1.2 (command injection on Windows). It is part of the build tooling only; the installed script never contained it.

## [5.1.7] - 2026-12-07

The style panel's dropdowns can be read on desktop.

### Fixed

- **Size and Font dropdowns were unreadable on desktop.** The opened list showed white text on a white background (only the highlighted row was visible). The list is now dark with light text, matching the style panel. Phones were not affected: they show their own picker.

## [5.1.6] - 2026-11-27

Boxes follow the image when the page around it moves.

### Fixed

- **Boxes stayed behind when the page shifted.** Opening or closing Danbooru's mobile navigation menu in Edit mode moved the image but left the script's boxes (and an open note popover) where they were, so they sat over the menu or below the image. Boxes now follow the image whenever the page around it is laid out again.

## [5.1.5] - 2026-11-27

Boxes are drawn the way Danbooru draws its notes, so what you place is what you see after saving.

### Fixed
- **A saved note looked slightly bigger than the box you drew.** Danbooru draws its note boxes with the 1 px border outside the note's rectangle; the script drew its border inside. The saved note was the same, but on the page it reached 2 px further right and down than the box had, which read as the note having moved. Boxes now use Danbooru's box model, so a box and the saved note line up edge for edge. Taps "near a box" are measured from that visible edge.

### Changed
- **Thinner box outline.** The border is 1 px like Danbooru's (was 1.2 px). Like Danbooru's, it still grows with pinch zoom.

## [5.1.4] - 2026-11-18

Touch precision: taps that just miss a small box, taps between packed notes, and new boxes made while zoomed in.

### Changed
- **A tap that just misses a box selects it.** A box's touch area was exactly its outline, so on a narrow box (a vertical speech bubble can be about 10 px wide) a tap one pixel off dropped a new box on top of it. A touch tap within 24 px of a box (on screen, so less of the image as you zoom in) now selects the nearest one. In case you did mean a new box, a dashed outline with a **+** marks where it would have gone: tap the **+** and the new box is created there. The outline never gets in the way of other boxes, so on a post packed with small notes you can still tap any neighbour to select it.
- **New boxes keep their on-screen size when you zoom in.** The default box was sized against the page, so after pinch-zooming far in, a new box could fill the screen and bury the small notes you had zoomed in to reach. Its size is now divided by the zoom level: it looks the same size at any zoom, and covers less of the image the further you zoom in. It is also never smaller than the smallest size a resize allows (48 px on screen), so the first touch of a resize handle no longer makes a new box jump from 38 to 48 px on a phone, and the dashed outline is exactly the box you get.
- **A tap between boxes asks which note you meant.** When the two nearest boxes are about equally close to the tap (their distances differ by 8 px or less on screen), the script doesn't guess. A list of the nearby notes opens, nearest first, each with its text. Tap a row to see which box it is (the box is outlined in yellow), tap the same row again to open it for editing. The last row, **+ New note here**, creates the box the tap would otherwise have made; the dashed outline shows where that is while the list is open. A tap outside the list, or Esc, closes it. The list slides in from the edge of the screen it docks to and slides back out when it closes (just a short fade with reduced motion on). A tap farther from every box creates a box at once, as before; mouse clicks are unchanged.

### Security
- **Development dependencies updated** to clear the open advisories: happy-dom 21, vitest 4.1.12, and newer `tmp`, `postcss`, `js-yaml`, `brace-expansion`, `ws`, `nanoid`, `source-map-js` (the last ones through `overrides` and the lockfile). All of them are test, lint and build tools; none of their code is in the published script, and the bundle is byte-for-byte the same as 5.1.3. If `npm install` fails with `Cannot read properties of null (reading 'edgesOut')` while changing dependencies, use `npx npm@11 install`; `npm ci` is unaffected.

## [5.1.3] - 2026-11-17

Maintenance release: new build tooling and reorganized docs. The script behaves the same as 5.1.2.

### Changed
- **Docs: the user manual moved to the wiki.** The README is now the front page (install, quick start, highlights, privacy, development) and links to the wiki for the manual. Corrected along the way: a Danbooru account is required (the README said "no login"), the error examples are real Danbooru messages, and the Development section matches the current modules, commands and tests.
- **Build: vite 8 and vite-plugin-monkey 8** (replaces Dependabot PR #1). vite 8 bundles with rolldown, so esbuild is no longer installed; `tsconfig.json` moves to `moduleResolution: "bundler"`, which vite 8's export-only types need. The userscript header is unchanged and the bundle is about 8% smaller; no user-facing change.

## [5.1.2] - 2026-11-17

Hotfix: Preview works again after Danbooru's preview validation change.

### Fixed
- **Preview always failed.** Danbooru now validates a previewed note like a new one before sanitizing it (post, position, size, length), and the script sent only the body, so every Preview came back 422 (`⚠️ Preview failed`). It now sends the note's post, position and size too, the same way Danbooru's own editor does.
- **Server reasons are shown.** Danbooru's note errors (`reasons: [...]`) now appear in the message — a refused Preview says why (`⚠️ Preview failed — …`), and so does the send error list — instead of raw JSON.

## [5.1.1] - 2026-11-17

Follow-up polish to 5.1.0: clearer send state, and no way to commit or switch away from a note Danbooru would reject for length.

### Changed
- **Unsent changes are orange, sent is green.** The floating button's outline and badge and the arc menu's Confirm item are now orange while changes wait for ✓ Confirm — not on the server yet — and turn green once everything was sent, until the page reloads. The highlight is a soft glow, like the open-menu state, with a lightly rippled edge that slowly turns (held still under `prefers-reduced-motion`).
- **Commit is off past 5000 characters.** Danbooru rejects a longer note whole (it does not truncate), which used to surface only at Confirm. While the counter is red, Commit and Ctrl/Cmd+Enter do nothing and tapping another box keeps the current one selected (with a warning) — switching used to commit a new box as-is, or leave an edited note's text for Confirm to send. Shorten it and Commit, or Cancel (back to the last committed text) / Delete. Typing is not blocked, so a long paste can be trimmed. The limit counts the note's markup too (`<b>`, `<span style=…>`), as Danbooru does.

## [5.1.0] - 2026-11-17

Reliability, security and mobile-fit release from a mobile-focused audit: safer sending, clearer state at a glance, native-looking controls, and faster edit mode on note-heavy posts. Every fix below was reproduced first in a Playwright mobile-emulation harness that now ships as the opt-in `npm run e2e` suite.

### Added
- **Note length counter.** The popover header shows the body length as Danbooru counts it — `54 / 5000` — and turns red past the server's 5000-character limit. It follows the server's normalization (a line break is stored as CRLF and counts 2; an emoji counts 1), so it matches what Confirm will be judged on.
- **Unsent-changes indicator.** While anything is waiting for ✓ Confirm, the floating button gets a green outline and a badge with the number of changes, and the arc menu's Confirm item is outlined. The count is exactly what Confirm would send — a new box you never committed doesn't count, a deletion does.
- `npm run e2e` — opt-in Playwright scenarios against a mock post page (Pixel 7 emulation, all requests intercepted); each scenario names the task it guards.

### Changed
- **Confirm always shows a send summary.** The Confirm popover now opens with `New 3 · Edited 2 · Moved 1 · Deleted 4` (zero buckets omitted, deletions in red) before anything is sent. A batch that only moved or resized boxes used to go out with no prompt; it now shows the summary with Submit / Cancel (no tag fetch, no toggles).
- **On touch, select a box before dragging it.** A swipe that starts on a box you haven't selected now scrolls the page instead of moving that box (previously a 200 px swipe moved someone's note 185 px and Confirm sent it). Tap selects as before; mouse press-and-drag is unchanged.
- **Switching boxes keeps a new box's text.** Tapping another box while a never-✔'d new box was active left it green but Confirm silently dropped it. Typed text is now committed as if ✔ was pressed (↶ still undoes it); an empty new box is removed.
- **Smaller boxes stack above larger ones.** A note covering the whole image no longer swallows taps meant for the notes under it; the selected box sits on top.
- **Preview links are display-only.** Tapping a link inside the Preview no longer navigates away from unsaved work.
- **Popover buttons look like Danbooru's note dialog.** The action row is now text — **Commit** / **Cancel** / **Delete** / **History** — in the site's form-button colors (following your theme), instead of ✔ ✖ 🗑 📜 glyphs. It's "Commit", not "Save": the note is checkpointed locally and only sent on ✓ Confirm. The buttons stay 36 px tall (the native dialog's 24 px is too small for thumbs).
- **Tag changes merge with other editors'.** The tag update now sends the tag string you saw as `old_tag_string`, the same way Danbooru's own edit form does, so a tag someone else changed in the meantime is kept — and the extra re-fetch before the update is gone.
- **The touch-zone button has its own icon.** The side button you hold to see a box's touch zones was a plain 👁, easy to mistake for the note **Preview** toggle next to it. It is now a dashed box with a small eye on its top-right corner.
- **Undo has a drawn arrow.** The ↶ glyph rendered small and looked different per font; the undo button now draws its own arrow, curving over the top and ending pointed left.

### Fixed
- **Note popover ran off screen.** On 360 px phones the 343 px popover never met the clamp threshold, and under pinch zoom the clamp compared on-screen px with layout px and switched itself off — both popovers could lose their side buttons off either edge. Placement now works in visual px: always clamped, shrunk slightly when the screen is narrower than popover + padding, and the arrow slides to keep pointing at the box. This replaces v5.0.2's "let it overflow under extreme pinch zoom" behavior.
- **"Leave" on the reload prompt didn't discard the draft.** Chromium fires `visibilitychange` after `pagehide`, which wrote the discarded draft straight back and produced a misleading Restore prompt. Saving after an explicit Leave is now off until a bfcache return; any input after the prompt counts as "Stay".
- **Draft lost while the Confirm popover was open.** Confirm cleared the draft on entry and blocked saves, so backgrounding the tab at the tag popover and losing it to an OS kill threw the work away. The draft is now kept and saved until the first request actually goes out.
- **A stalled request locked the UI for good.** Every request now times out after 20 s (response and body), which lands in the error modal with Retry.
- **Retry and re-sends duplicated notes.** A POST whose response was lost may have been stored, and Retry — or Cancel → Confirm, a draft restore, a timeout the server finished late, or editing the note afterwards — sent it again. A temp note now remembers every state it sent without getting a refusal (network, timeout, 5xx), kept across Cancel and in drafts, and every Confirm or Retry first looks those states up among the post's notes (same rounded geometry, same body after Danbooru's normalization, NEL included), including an unedited copy already loaded locally. A match is adopted and any later edit goes out as a PUT; if the server can't be asked, the POSTs are held back under the ⏳ lock while PUT / DELETE / tags still go out. A refused POST (4xx) is re-sent without a check.
- **Previewed note markup could cover the popover.** Danbooru allows `position` / `inset` / `z-index` in notes; the Preview box now contains them.
- **Floating button stuck in drag mode** after the OS cancelled a touch (notification shade, back gesture).
- **Script failed to boot where `localStorage` is blocked** (legacy-key cleanup ran unguarded at import).
- **Tag detection slowed on hostile note bodies.** The style popover's open-tag regex backtracked quadratically on long unterminated tags (~8 ms per call at the 5000-char body limit, twice per selection change); it is now linear.
- **Entering edit mode on note-heavy posts.** Notes were rendered one by one with a layout read each; on a throttled phone 1000 notes took about 9 s. They now render in one pass (about 0.35 s in the same test). Posts with more than 1000 notes (Danbooru allows 1200) now load all of them.
- **Rate limits.** A batch now stops at the first 429 instead of firing every remaining request (which lengthens Danbooru's lockout); the rest are listed as `Skipped — rate limited` and the error modal says to wait about a minute before Retry.
- **Old drafts piled up.** Drafts for posts you never reopened stayed in `localStorage` forever; expired and invalid ones are now swept once per page load.
- **Dragging a box** read the image position three times per frame; it now reads it once per gesture.
- **Scrolling that starts on the image** no longer waits on the script (its touch listener is now passive).
- **iOS Safari zoomed in when a field got focus.** Safari zooms the page for any focused field under 16px; the note textarea, the link / ruby / HEX inputs and the Size / Font selects are now 16px. The popovers keep their size. (Not yet checked on an iPhone.)
- **Pen input** now behaves like touch on boxes (tap to select, then drag): with a stylus the browser could take over a drag that started on an unselected box mid-gesture. A drag cancelled by the browser or OS now puts the box back instead of keeping a partial move.

### Security
- Draft note ids are validated (`digits` or `temp-<uuid>`, consistent with `isServerNote`) and PUT / DELETE refuse a non-numeric id, so a tampered `localStorage` draft can't point Confirm at another endpoint.
- CI: the build job runs with a read-only token, no npm install scripts and no persisted git credentials; only the publish job (which installs nothing) holds the token that can push to `build`. A compromised dependency could still alter the bundle it builds, so branch protection on `main` and `build` (repository settings) remains necessary. Third-party actions are pinned to commit SHAs.
- README names the `build` branch link as the only official copy and flags `testbuild` as unreviewed work in progress.

## [5.0.3] - 2026-05-15

Patch release for popover header cascade and mode-toggle appearance regressions surfaced post-v5.0.2.

### Fixed
- **Help link color overridden by Danbooru's cascade.** The bare `.dmna-popover-help-link` rule (specificity 0,1,0) lost to Danbooru selectors like `#wrapper a` (0,1,1), keeping the help link blue at rest regardless of the intended muted-gray color. Both `.dmna-popover-mode-toggle` and `.dmna-popover-help-link` are now scoped under `#dmna-popover-header` (raising specificity to 1,1,0) to win that cascade race.
- **UA focus-ring painted a white pill behind the mode toggle after click.** `background: transparent` and `outline: none` on `:hover` / `:focus` / `:active` states suppress the browser's default button focus-fill; the color-flip + underline on hover/focus remain as the accessible focus indicator.

### Changed
- **Mode-toggle and help link rest color** shifted from `#4a9eff` (the same blue as the hover accent) to `rgba(255,255,255,0.55)` — recessive at rest, lit on hover/focus, matching Danbooru's own icon-at-rest toolbar pattern.
- **`:focus` and `:active` states added** to both header controls for keyboard and touch parity with the existing `:hover`.
- **Mode-toggle label glyphs**: `Preview` → `👁 Preview`, `Edit` → `✎ Edit` for visual affordance at rest.

## [5.0.2] - 2026-05-14

Patch release for one mobile-only UX bug surfaced during post-v5.0.1 testing.

### Fixed
- **Note popover clipped at viewport edge.** When a note box sat near the left or right edge of a narrow screen, the box-centered popover (343 px wide) ran off the side and the leftmost / rightmost toolbar buttons (✖ / 📜) became unreachable. `updatePopoverPosition` now clamps `popVisualLeft` to `[POPOVER_VIEWPORT_PADDING, vvWidth − POPOVER_WIDTH − POPOVER_VIEWPORT_PADDING]` whenever the popover actually fits in the visual viewport. The clamp is intentionally skipped at extreme pinch-zoom (`vvWidth < POPOVER_WIDTH + 2 × PADDING`) — there pinning to the viewport edge would break the box-anchoring illusion entirely, so the v5.0.1 "let it overflow under pinch" behavior is preserved. The mobile-stacked style popover mirrors the same clamp so the two popovers slide together as one column.

## [5.0.1] - 2026-05-15

Patch release for two mobile-only UX regressions surfaced during post-v5.0.0 testing on real phones, plus a CI tooling change that lets future WIP branches publish to `testbuild` automatically.

### Fixed
- **Style popover unreachable on narrow viewports.** The v5.0 right-of-note-popover attach (with left-flip fallback) couldn't seat the 260 px style popover anywhere on screen once the viewport dropped below ~600 px wide — the 343 px note popover already claimed the center column, so both placements ran off the side and the user just saw nothing happen when they tapped Aa. On `window.innerWidth < 600` the popover now stacks under the note popover with a slide-up animation, horizontally centered on the same box anchor so the two read as one column. No clamp against the visual viewport bottom (the keyboard region IS where this popover is meant to land); a page swipe re-pins the whole column together since both popovers track the same visualViewport-scroll pipeline.
- **Sub-pickers dismissing on scroll.** Color / Stroke / Link / Ruby modals registered a document-level pointerdown capture listener for outside-tap dismiss. On mobile the first pointerdown of any scroll gesture landed outside both popovers, so the picker closed immediately AND the scroll itself was blocked by the handler's `preventDefault`. New `utils/pointer-tap.ts` wraps pointerdown → move → up into a single tap-event abstraction that fires only when the cumulative movement (scaled by `visualViewport.scale` so the threshold tracks visible pixels under pinch zoom) stays within `DRAG_THRESHOLD_PX` = 5. Scrolling now leaves the picker open with the browser's native scroll uninterrupted; a deliberate tap still dismisses.

### Changed
- **CI publish workflow.** `publish-build.yml` triggers widened from `main` / `develop` to also include `claude/**`, `feature/**`, `fix/**`, `hotfix/**`, and the publish-target router flipped to `main → build` / anything-else-matched `→ testbuild`. Any WIP branch push now refreshes the `testbuild` raw URL automatically — reviewers can Tampermonkey-refresh to pick up the latest in-progress build without bumping the production `@updateURL`. Same routing pattern as the sister project Danbooru-Insights uses.

## [5.0.0] - 2026-05-15

**The popover becomes a markup-aware editor.** v4.x's popover was a textarea + ✔/✖/🗑 surface; v5 turns it into the full inline-style editor Danbooru's own note dialog has on desktop, but rebuilt for mobile gestures. Style sub-popover with Bold / Italic / Underline / Strike / sub / sup / tn / code / link / ruby buttons; color / stroke / background pickers (Material-tone swatches + HEX); Size dropdown (6-stop %-based) and Font dropdown (12 wiki fonts with in-option preview); inline `<a href>` and `<ruby><rt>` modals for the two markup forms that need a second value. Layered on top: a Preview mode that round-trips through Danbooru's own sanitizer so the user sees the real rendered result before Confirm; a History button that opens the server-side note version log; a native-conflict guard that hides our floating button while Danbooru's translation mode or edit dialog is up (and gates `Shift+N` symmetrically); per-style undo so the popover ↶ rewinds individual style toggles; and a force-quit recovery hotfix that closes three regressions surfaced during this cycle's manual checks.

Major version bump (4 → 5) reflects the user-facing surface area, not a breaking change — every prior keyboard / gesture / API contract is preserved, and v4 installs auto-update through the `build` branch.

### Added — Popover scaffold (Phases 1-4)
- **Native conflict detection** (`state/native-conflict`). Single `MutationObserver` on `document.body` watches `body.mode-translation` and `.ui-dialog.note-edit-dialog`. While either is active our floating button auto-hides (OR-combined with the existing text-input-focus branch) and `setMode('active')` is gated with an explanatory toast. The reverse direction (`interactions/native-block`) swallows bare-N keydown and `#translate` sidebar clicks in the capture phase while our active mode is on, with a shared-cooldown toast so the user gets feedback instead of a silently broken trigger. `Shift+N` gains the symmetric guard.
- **History button (📜)** as the 4th popover action. Enabled for server-side notes (including soft-deleted ones — their version history is still meaningful); opens `/note_versions?search[note_id]=<id>` in a new tab so the main editing flow is preserved.
- **Preview mode.** Header row above the textarea hosts a Preview / Edit toggle. Tapping Preview POSTs the current body to `/notes/preview.json`, then renders the server's `sanitized_body` HTML in a read-only sibling of the textarea (same grid cell, only one displayed at a time). Loading state uses a `…` glyph on the toggle button; API failures surface a toast and bounce back to Edit with the typed text intact. `previewRequestId` invalidates in-flight calls on note swap / popover close so a late response can't slam stale HTML into the now-Edit slot. The preview container styles `<tn>` / `<div.note-body>` to match Danbooru's own sanitizer output, so a tag-only test renders identically.
- **Style sub-popover** (`ui/style-popover`). Sibling popover attached to the right of the note popover (flips to the left when right placement would overflow the viewport), pinch-zoom invariant via the same `1/scale` counter as the note popover. Wraps the textarea selection on tap, pulls active-tag highlights from a regex-walk of the surrounding markup so the user can see what's already applied, and re-selects the wrapped text after each mutation so a follow-up tap nests inward.
- **`view help` link** in the popover header (right of the Preview toggle), pointing at Danbooru's own `wiki_pages/help:notes`. Underlined-on-hover only, matching native link styling.

### Added — Markup integration (Phase 5)
- **Inline-style span model.** Color / Stroke / Background / Size / Font controls share a single unified `<span style="…">` per selection (option-A model, D17). Repeated changes mutate the existing span's style attribute in place rather than nesting; removing the last property unwraps the span entirely. `utils/style-attr.ts` parses + serializes the `style="…"` value with quote / paren tolerance.
- **Color picker** (`ui/color-picker`) for Text and Background. 14 Material-Design-toned swatches (`#000000` / `#FFFFFF` / `#E53935` / `#EC407A` / `#AB47BC` / `#5C6BC0` / `#1E88E5` / `#00ACC1` / `#43A047` / `#9CCC65` / `#FDD835` / `#FB8C00` / `#8D6E63` / `#757575`) in a 7-column grid + a HEX input (`#RRGGBB`, 6-digit only this cycle). BG also gets a leading transparent swatch that maps to property removal; Text collapses `#000000` to "remove color" since black is the textarea's default ink.
- **Stroke picker** (`ui/stroke-picker`). Same 14 swatches + HEX, plus an Advanced collapsible section with thickness (1 / 2 / 3 px) and per-side checkboxes (top / right / bottom / left). Output is a `text-shadow: …` value with one shadow per checked side, matching Danbooru's own stroke pattern.
- **Size dropdown** (6 stops). `−2 / −1 / Default / +1 / +2 / +3` map to `70% / 85% / normal / 125% / 150% / 200%` respectively. The "Default" sentinel removes the `font-size` property; current-applied size syncs back into the dropdown on selection change so the user always sees what's active.
- **Font dropdown** (12 wiki fonts). The full Danbooru `fonts` wiki list — `comic / narrow / mono / slab sans / slab serif / formal serif / formal cursive / print / hand / childlike / blackletter / scary` — with each `<option>` styled in its own font-family for in-dropdown preview. A leading empty option doubles as "no font set."
- **`sub` / `sup` / `code` tag buttons** alongside B / I / U / S in row 1-2. `tn` (translator note) and `code` get their own row. Active highlights flag any wrapping layer regardless of how it was authored — handwritten markup pulled in from a server note still lights up the matching button.
- **`<a href>` link sub-popover** (`ui/link-popover`). Inline modal layered above the note popover, mounted as a child of `#dmna-popover` so it inherits the popover's transform/scale. URL input normalizes its value (trim → strip `https://danbooru.donmai.us` host prefix so internal links become relative). Re-tapping the `<a>` button while the modal is open closes it (same-button toggle, parity with ruby).
- **`<ruby><rt>` modal** (`ui/ruby-popover`). Sibling pattern to the link modal but for kanji + reading wrapping. On confirm the selection becomes `<ruby>{base}<rt>{reading}</rt></ruby>` and the post-wrap selection covers the entire ruby content (`{base}<rt>{reading}</rt>`) so detection lights up the outer `<ruby>` and the user can stack other style tags on top. Unwrap path strips both the `<ruby>` wrapper AND every `<rt>` child (handles server multi-rt markup).
- **Per-style-action undo via popover ↶**. New `'text'` action log entry type with a `TextSnapshot` payload (textarea value + caret range). Every style mutation pushes a snapshot before rewriting the textarea, so a single ↶ tap rolls back exactly one style toggle while preserving raw keystrokes' native textarea undo history. `state/notes-store` calls into `ui/popover.applyTextUndoSnapshot` via the new `onTextUndo` hook (Z5 layer 2 → 3 inversion preserved).

### Changed
- **Popover layout.** Bottom actions move from `1fr×3` to `1fr×4` to make room for History; a header row is added above the input row (Preview/Edit toggle + view help link); the side stack grows from 2 to 3 buttons (eye / undo / style toggle) and the textarea grows `rows 3 → 4` so grid `align-items: stretch` resolves cleanly against the taller side stack. POPOVER_WIDTH 260 → 343 to keep action-row cell widths in sync with the new style-popover row.
- **Color row layout.** Phase 5 expanded the color row from 2-col (Text / BG) to 3-col (Text / Stroke / BG) to host the new Stroke picker. Stroke uses `Strk` (4-char abbrev) rather than `Stroke` so the swatch fits.
- **Hover/press contrast.** Hover/press feedback on every popover button shifts from a near-white tint to the popover's blue accent + dark text on white-glyph buttons (B / I / U / S / sub / sup, color row labels, ✔ / ✖, Aa / ↶). Colored buttons (tn / code / a / ruby / delete) keep their own hue. Avoids the v4.x glitch where white glyphs disappeared into the white hover background.
- **Stroke picker close affordance.** The redundant "Remove stroke" text button (which duplicated the leading transparent swatch) was removed; transparent swatch is the single way to clear the property, matching the BG color-picker pattern.

### Fixed — v4.1 force-quit recovery polish (Phases 1-3 manual checks)
- **`hasContentToSave` over-eager save.** The v4.1.0 gate (`mode==='active' && notes.size>0`) saved on no-op states — server-only collections with no local edits, fresh-new temp boxes the user opened but never typed into — and surfaced a misleading Restore toast on the next entry. Tightened to `hooks.hasPendingChanges()` OR any fresh-new temp with non-empty text (keystrokes that haven't been ✔'d yet are still user work we want to preserve).
- **`applyDraftSnapshot` render race.** At first page entry `originalWidth` is 0 until `enterActiveMode`'s async meta fetch resolves, but v4.1.0 rendered boxes immediately after `setMode`, plotting them with a zero denominator in the coord transform — visible as one giant misplaced box with neighbors apparently dropped. The function is now `async` and awaits `fetchPostMeta` before rendering.
- **`beforeunload` prompt + draft conflict.** v4.1.0 saved the draft unconditionally before showing the "Leave site?" prompt, so even when the user chose Leave (an explicit discard signal) the draft survived and prompted a misleading Restore on the next entry. A `promptedDiscardOnLeave` flag now coordinates `beforeunload` ↔ `pagehide`: prompted-leave clears the draft, otherwise the normal save path runs. Force-quit / OS-kill skips `beforeunload` entirely so the flag stays false and the normal save still fires.

### Fixed — Phase 5-h pre-release audit
Critical findings (release blockers) from a 3-area audit (security / runtime + race / architecture):
- **Z5 sibling rule violation.** `ui/arc-menu` was directly importing `runConfirmFlow` from `confirm/batch` — a layer-3 sibling import the architecture fitness test wasn't checking. Replaced with an `ArcMenuHooks` bag wired by `main.ts`; `test/architecture.test.ts` gains a `ui/ → confirm/` direction check.
- **`NotesStoreHooks` key count.** Architecture test expected 8 keys but the interface gained `onTextUndo` (9). Sync the constant + assertion so a future hook addition that bypasses `main.ts` wiring fails the test.
- **`isSending` lock leak.** `confirm/batch.isSending` unlatched at `sendBatch`'s try/finally, leaving a window in `handleSendResult` (after `applyServerStateToLocal`, during the error-modal Retry/Cancel wait) where local state mirrors partial server commits. A force-quit save in that window would persist a half-applied snapshot and double-send already-PUT items on the next entry. Added `isInConfirmPipeline` broader guard spanning `runConfirmFlow`'s full try/finally; lifecycle save handlers gate on both flags.
- **`dismissActivePopover` / `popoverCancel` text snapshot leftover.** Both paths roll `current` back to `confirmedState` but left `'text'` action-log entries in place — a later popover ↶ would resurrect the markup the user just canceled. New `clearTextActionsForNote` helper called from both paths.
- **IME composition guard.** Textarea `Ctrl/Cmd+Enter` Confirm shortcut and global `Esc` dismissal both gate on `!e.isComposing` (with the Safari `keyCode === 229` fallback). Prevents IME-commit Enter / composition-cancel Esc from routing to ✔ / dismiss with half-typed Hangul / Kana / Pinyin.

Major findings (release-window fixes):
- **Defense-in-depth client-side escape.** Link `normalizeUrl` rejects `javascript:` / `data:` / `vbscript:` / `file:` schemes and strips `<>"`; ruby `applyRubyWrap` strips `<>"` from the user-supplied reading before splicing into `<rt>`. Danbooru's `NoteSanitizer` is the authoritative backstop, but the client filter keeps the request payload always well-formed.
- **Preview innerHTML response shape.** `apiPreviewNote` throws on a missing or non-string `sanitized_body`; the popover sink also gates the assignment so a future API shape change fails closed.
- **Draft per-entry schema validation.** `isPersistedDraftV1` now walks each `notes[]` / `actionLog[]` entry, gating `NoteState` x/y/w/h via `Number.isFinite` + `text` as string + the discriminated `ActionLogEntry` union. Tampered or partially-corrupt localStorage entries no longer propagate `NaN` coords or non-string text into `applyDraftSnapshot`.
- **4-picker `suppressNextClick` TTL.** Color / stroke / link / ruby pickers' outside-tap suppress flag gets a 500 ms safety reset matching `drag-resize`'s pattern. An outside-tap that latches the flag without a matching click can no longer silently eat the next unrelated click.
- **`applyRubyUnwrap` multi-rt.** Regex gains the `/g` flag so server notes with per-character furigana (multi-rt markup) don't leave orphan `<rt>` after unwrap.
- **`selectionchange` global listener lifecycle.** Bound only while the popover is open (was: bound at boot for the page lifetime). The narrow narrow-the-callback condition still ran on every page-wide selection change in v4.x.
- **Style popover auto-hide race during sub-modals.** `refreshStylePopoverState` skips `hideStylePopover` while a sub-modal (color / stroke / link / ruby) is up. Sub-modal focus steals the textarea selection, which fires `selectionchange` with no live selection — the prior auto-hide raced the picker's own close path and tore the style popover out from under the user mid-pick.
- **Unsafe type-cast removal.** `confirm/classify.ts` narrows `noteId` via `isServerNoteId` guard instead of `as ServerNoteId`. `state/notes-store.pushAction` becomes overloaded so the `'create'` arm requires `prevState: null` and the geometry-bearing arms require a non-null `NoteState`. `applyDraftSnapshot` rebuild uses a discriminated-union switch instead of a spread cast.
- **`fetchServerNotes` in-flight dedupe.** A fast active-mode toggle no longer fans out two GETs; the cached promise short-circuits the second call.
- **`detectOuterLayers` test coverage.** The style-popover's regex-driven outer-layer parser was untested. New `test/detect-outer-layers.test.ts` covers nested wraps, attribute preservation, single/double-quoted style attrs, mismatched-close termination, and the Phase 5-d ruby+span composition case (15 cases total).

### Internal
- **New modules**: `state/native-conflict.ts`, `interactions/native-block.ts`, `ui/style-popover.ts`, `ui/color-picker.ts`, `ui/stroke-picker.ts`, `ui/link-popover.ts`, `ui/ruby-popover.ts`, `utils/style-attr.ts`. Layer assignments respect the Z5 split (state=2, interactions=4, ui=3, utils=1).
- **New hook bag**: `ArcMenuHooks` (`onConfirm`) wired by `main.ts`, replacing the prior direct `arc-menu → confirm/batch` import.
- **New cross-layer hook**: `NotesStoreHooks.onTextUndo` so `popoverUndo`'s `'text'` branch can route the textarea+selection restore through `ui/popover.applyTextUndoSnapshot` without state→ui inversion.
- **New action-log type**: `'text'` with a `TextSnapshot` payload (text + selectionStart/selectionEnd). `pushTextAction` is the dedicated push helper.
- **Architecture fitness gains**: `ui/ → confirm/` direction check, `NotesStoreHooks` key count synced (8 → 9), `ArcMenuHooks` interface check.
- **Lifecycle handlers reorganized**. `main.ts` `beforeunload` no longer saves directly; the new flag-and-defer pattern keeps save decisions in `pagehide` where the user's prompt response is known. `visibilitychange→hidden` stays as the OS-kill / background-into safety net.
- **`api/notes`**: `apiPreviewNote(body)` and per-call dedupe on `fetchServerNotes` added. Both gate response shape with explicit runtime checks before returning.
- **Build**: `dist/MobileNoteAssist.user.js` ~111 kB → ~206 kB across the cycle (~+95 kB raw / ~+18 kB gzip), reflecting the markup-editor surface area.
- **Tests**: 11 files / 298 cases (was 10 files / 283 cases). New: `test/detect-outer-layers.test.ts` (15 cases).

### Notes
- `@grant none` preserved.
- `@updateURL` / `@downloadURL` unchanged (still the `build` branch); v4.0+ installs auto-update.
- Preview mode treats Danbooru's `sanitized_body` as already-safe HTML and assigns it via `innerHTML`. XSS responsibility stays server-side; the client adds defense-in-depth shape gates as a backstop.
- No backwards-incompatible changes — every prior keyboard shortcut, gesture, and API contract works as in v4.x. Major version bump reflects the user-facing surface area only.

## [4.1.0] - 2026-05-13

**Force-quit / OS-kill recovery + structural cleanup.** Adds a `localStorage`-backed draft for in-progress note edits so mobile force-quits and OS background-kills no longer silently lose work. Bundled with mechanical type / structure cleanups (B3/B4/B6/B7/F2/F5) deferred from v4.0.

### Added
- **Draft persistence + restore prompt.** Three lifecycle handlers (`beforeunload`, `pagehide`, `visibilitychange→hidden`) snapshot the current notes Map + actionLog + mode + activeNoteId into `localStorage` under a per-post key (`dmna_draft_{postId}`, 24h TTL, `schemaVersion=1`). Boot path detects the draft and surfaces a two-button toast: **Restore** applies the snapshot via `applyDraftSnapshot`, **Discard** drops the key. The follow-up server fetch supplements with any newly added server-side notes; for shared ids, the `notes.has` guard means the draft's local edits win.
- **`safeSetItem` / `safeGetItem` helpers.** Shared `localStorage` wrapper with QuotaExceededError / SecurityError (private-mode) guard. `ui/floating-button` position saves now route through these so the floating-button persistence and the draft persistence share a single private-mode-safe code path.
- **`showToastWithActions(msg, actions[])`.** Two-button toast variant with auto-dismiss disabled, used by the restore prompt. The same `#dmna-toast` element reshapes from alarm-pill to left-aligned card via a `.has-actions` modifier; primary action gets a green accent.

### Changed
- **Single-source `ToastLevel`** (`B3`). `src/types.ts` now exports the canonical 4-variant union (`info | success | warning | error`); `ui/toast` re-exports it, `state/notes-store` and `confirm/batch` import directly. `NotesStoreHooks.onToast` widens from 3-variant to 4-variant (gains `success`).
- **`popoverConfirm` / `popoverDelete` collapse** (`B4`). The redundant `onNoteVisualsChanged(noteId)` call after `setActiveNote(null)` is removed — the `onActiveChanged(prev=noteId, null)` path already refreshes the prev box's visuals via main.ts's hook wiring. v3.1.1's double-firing was preserved through v4.0 for behavior parity; v4.1 collapses to a single hook.
- **`updatePopoverPosition` DRY** (`F2`). `ui/popover` now calls `utils/coords.getImageDisplayRect(img)` instead of inlining the equivalent `getBoundingClientRect + pageXOffset/Y + 0×0-guard` block.

### Internal
- **`imageToScreenRect` return type narrowed to `DisplayRect`** (`B6`). The `null` branch was unreachable — `originalWidth=0` always falls back to `scale=1` and returns an object. Callers in `ui/note-box` and `ui/popover` drop their defensive null guards. The JSDoc documents the intentional asymmetry with `screenToImageRect` (which does return `null` in that case as a "do not create a note" signal).
- **`PendingPut.serverId` / `PendingDelete.serverId` branded as `ServerNoteId`** (`B7`). Consistent with the same interfaces' branded `noteId` field. `classifyChanges` uses a compile-time `as ServerNoteId` cast inside the `isServerNote` branch (the value is already a branded string at runtime, so no factory call needed).
- **Test coverage**: +43 cases (213 → 256). New `test/draft.test.ts` (28) covers save/load round-trip, TTL expiry, schema mismatch, structural validation, `QuotaExceededError` catch, per-post key isolation, and the `safe{Get,Set}Item` helpers. `test/notes-store.test.ts` gains 15 cases for `hasContentToSave`, `serializeForDraft`, and `applyDraftSnapshot` (including the rebrand-at-load-boundary invariant).
- **F1 retracted.** Initial backlog flagged `getActiveModeGen` as a dead export; re-examination found 4 test callers verifying the `setMode → activeModeGen` bump invariant (which underwrites the async `enterActiveMode` stale-token bail-out). Export retained.
- **Build**: `dist/MobileNoteAssist.user.js` 103.99 kB → 111.73 kB across the cycle (+7.74 kB raw / ~+1.2 kB gzip), reflecting the new draft module and the toast/popover wiring.

### Notes
- `@grant none` preserved. No GM_* API introduced.
- `@updateURL` / `@downloadURL` target the `build` branch unchanged; v4.0 installs auto-update.
- The draft persistence and floating-button position are the only data the script writes to `localStorage`. Both are scoped to `danbooru.donmai.us` and never leave the browser.

## [4.0.0] - 2026-05-11

**TypeScript migration release.** No user-facing functional change relative to v3.1.1; the entire codebase was re-authored from a single ~3,700-line `MobileNoteAssist.user.js` IIFE into a typed, layered `src/` tree, then bundled to the same single `.user.js` artifact via `vite-plugin-monkey`. The `MAJOR` bump follows DI v6.5.2 → v7.0.0 convention — internal restructuring at this scale (source layout, debug surface paths, build/install URL) is treated as breaking even when behavior is preserved.

### Changed (minor UX deviations from v3.1.1)
- **Floating-button long-press shortened** from 1500ms to 1000ms (config constant `LONG_PRESS_DURATION`). User feedback during V1-7 manual verification: 1.5s felt unresponsive on mobile. The 1.0s value still clears the click vs. long-press boundary used elsewhere on the page (Tampermonkey's own context-menu trigger ≥ 500ms).
- **Tag-fetch failure now aborts the Confirm flow.** v3.1.1's `showTagPopover` opened with all four toggles OFF and a toast on `fetchPostTagString` rejection — misleading because the toggles didn't reflect the post's actual tag state and any downstream PATCH would also fail (the PATCH re-fetches tags before sending). v4.0 resolves the popover to `null` instead, which `runConfirmFlow` already treats as cancel, leaving the user in active mode with state intact.

### Infrastructure
- **Source layout**: 20+ modules under `src/` partitioned into 5 layers (`utils`, `state`/`api`, `confirm`/`ui`, `interactions`, `main`). Cross-layer dependencies inverted via hook bags injected at boot (`NotesStoreHooks`, `ConfirmFlowHooks`, `NoteBoxHooks`).
- **Branded `NoteId`**: `ServerNoteId | TempNoteId` phantom types with `asServerNoteId` / `asTempNoteId` factories at trust boundaries. Plain `string` no longer satisfies a `NoteId` parameter at compile time.
- **Build pipeline**: vite + vite-plugin-monkey for the userscript bundle, `vitest` + `happy-dom` for tests, `gts` for lint/format, TypeScript strict mode (`strict`, `noUnusedLocals`, `noUnusedParameters`). `npm run build` chains test + tsc + vite build.
- **Test coverage**: 213 vitest cases across 8 files — unit tests for `coords`, `classify`, `csrf`, `tag-popover`, `notes-store`, `note-box`, `confirm/batch`, plus an architecture-fitness suite that mechanically verifies the layer rule, hook-bag completeness at boot, the STYLES injection site, and type-only re-export integrity.
- **Install URL changed** from `JavaScripts/raw/main/MobileNoteAssist/MobileNoteAssist.user.js` (legacy mono-repo) to `Danbooru-Mobile-Note-Assist/raw/refs/heads/build/MobileNoteAssist.user.js` (the new orphan-style `build` branch carrying just the bundled artifact). v3.1.1 installs that pointed at the legacy URL are **not auto-migrated** — users need to reinstall once from the new URL.
- **`main` branch is source-only.** No root userscript file lives on `main`; the bundled artifact lives on `build`, and `dist/` is `.gitignore`d.

## [3.1.1] - 2026-05-07

### Changed
- **Repository migration.** Development moved to its own dedicated repository at `https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist`. Full git history preserved via `git subtree split`. This release embeds `@updateURL` / `@downloadURL` pointing to the new repository, so existing installations fetched from the legacy `JavaScripts/raw/main/MobileNoteAssist/MobileNoteAssist.user.js` URL will self-migrate to the new endpoint on the next Tampermonkey update check. No functional changes; the file body is byte-for-byte identical to v3.1.0 outside the metadata block + `SCRIPT_VERSION` constant.

## [3.1.0] - 2026-05-05

### Added
- **Pinch-zoom counter-scaled corner handles.** Each of the 4 resize/move handles is now scaled by `1 / visualViewport.scale` per active frame, so each handle's visual footprint stays a constant ~32 device-px across pinch-zoom levels. Per-corner `transform-origin` anchors each handle's box-touching point to the box's actual corner, so `scale()` collapses the handle TOWARD the box rather than away from it; the CSS bounding box (and pointer-event hit region) shrinks proportionally, which is what unlocks the device-px floor below. NW = `100% 100%`, NE = `0% 100%`, SE = `0% 50%`, SW = `100% 50%` — SE/SW are vertical-center anchors because those handles are shifted up by half (`bottom: -16px`), placing the box's bottom edge at their vertical middle. Driven by `updateActiveHandleScales`, which writes a single `--dmna-handle-scale` CSS custom property on the active note element (one property write per frame instead of four inline transforms) and is read by all four `.dmna-handle` elements. Called from `updateVisualViewportPositions`'s RAF batch and pre-reveal in `showPopover` (same flicker-avoidance pattern as the popover).
- **`MIN_DRAG_CREATE_SIZE_DISPLAY = 24px`** constant for PC drag-to-create's "this drag was deliberate" threshold. Decoupled from `MIN_BOX_SIZE_DISPLAY` so lowering the runtime resize floor doesn't make accidental tiny mouse jitters spawn boxes.

### Changed
- **`MIN_BOX_SIZE_DISPLAY` semantics changed: 24 CSS px → 48 device px.** User report: small features like single hiragana glyphs in tight word balloons (e.g. post #11304460's lower-right "ちょ") couldn't be marked because the pre-3.1 24-CSS-px floor grew to 72 device px at vv.scale=3 — pinch-zoom didn't help. The constant is now interpreted as a **device-px** floor (constant on-screen footprint across pinch zoom) via the new clamp expression `(MIN_BOX_SIZE_DISPLAY / vvScale) / scale`; the CSS-px floor and image-space floor both shrink with pinch zoom, so users can pinch in over a tiny feature, resize down, and pinch back out with the box staying small in image space. The chosen 48 device px is 1.5× the handle's device-px size — large enough that the box stays the visually dominant element of the active assembly rather than a sliver between four 32-device-px handles. Image-space floor at vv=3, scale=0.4 is 40 image px (vs 120 pre-3.1).
- **Resize clamp accounts for `visualViewport.scale`.** `onInteractionMove`'s `minImg` formula is now `Math.max(MIN_BOX_SIZE_IMG, (MIN_BOX_SIZE_DISPLAY / vvScale) / scale)`. The image-space safety floor (`MIN_BOX_SIZE_IMG = 8`) is unchanged.
- **SE corner triangle now scales with box display size.** The 8×8 CSS px `::after` resize-affordance was magnified by the visual viewport at high pinch zoom (e.g., 24 device px at vv.scale=3) and could fully cover a small box. Now `renderNoteBox` writes a `--dmna-triangle-size` CSS custom property = `min(width, height) / 6` (CSS px) on the active note element, capped at 8 CSS px — so the triangle stays an ~8-device-px affordance for any normal-size box (cap kicks in at box ≥ 48 CSS px = MIN_BOX_SIZE_DISPLAY at vv=1), and shrinks proportionally for sub-MIN states. The visual viewport magnifies both the box and the triangle by the same factor, keeping the on-screen ratio constant across zoom levels.
- **Popover layout switched from flex to CSS grid** for clean column alignment between the input row (textarea + 👁/↶ side-stack) and the button row (✔/✖/🗑). Button row uses `grid-template-columns: 1fr 1fr 1fr`. Input row uses `1fr calc((100% - 16px) / 6)` — the side-stack column is half a bottom-row button width, right-aligned with the delete button's right edge; the textarea takes the remainder. (Earlier iterations during development tried a full-button-column side-stack but it ate too much textarea width; the half-column layout keeps the visual right-edge gridline while preserving textarea space.)
- **Tag toggle row restructured to sidestep Android `<button>` rendering issues.** Some Android browsers (Chrome / Samsung Internet) paint a bright-white background on `<button>` tap/focus that overrode our CSS `background` and hid the white "Translated" label text — and unlike the per-note popover's ✓/✗/🗑 row, tag toggles don't close the popover on tap, so the focus state persisted. The row is now a non-interactive `<div class="dmna-tag-row">`; the click target is the inner pill switch only (`<button class="dmna-tag-switch-btn">` wrapping the existing 36×20 pill visual). The row never receives `:focus` / `:active` / tap-highlight. Hit area is ~52×36 around the pill — smaller than the row but acceptable for a popover used briefly during the Confirm flow. `is-on` / `is-disabled` classes moved to the row div; descendant selectors (e.g. `.dmna-tag-row.is-on .dmna-tag-switch`) updated accordingly.

## [3.0.1] - 2026-05-05

### Changed
- **Floating button hides while a note popover is open.** The button used to remain visible at the bottom-right while a per-note popover was up, which on mobile sits in the same screen region as the popover's ✔/✖/🗑 row. An accidental thumb-tap on the button could open the arc menu and let the user fire ✓ Confirm prematurely. Now `body.dmna-note-popover-open` is toggled in `showPopover` / `hidePopover` and a CSS rule fades the floating button out (`opacity: 0; visibility: hidden; pointer-events: none`) for the duration of the popover. Reuses the existing 0.2s opacity transition.

### Fixed
- **Toasts now flash on every `showToast` call, not just the first.** Previously, calling `showToast` while a previous toast was still on screen replaced the text but left the `.show` class unchanged — same className meant CSS transitions never re-fired. Pressing Shift+Enter for "No changes to confirm" right after another toast (e.g., Shift+N's "Edit mode on") looked like the second event did nothing, because the only visible cue was the silently-replaced text. Fixed by clearing the className + forcing a reflow before re-adding it, so each call runs the opacity / visibility transitions fresh.

## [3.0.0] - 2026-05-05

### Changed (BREAKING)
- **Workflow paradigm shift**: single-note immediate-save replaced with multi-note batched Confirm. Users now create/edit/delete several boxes in active mode and commit them all at once via the arc menu's ✓ Confirm — instead of each box round-tripping to the server on its own ✔. Rationale: bulk translation work was the dominant use case and per-note saves were 90% network-waiting.
- **Sidebar link removed**. The script entry point is now solely the floating button (and the new `Shift+N` shortcut). The Note Assist: ON/OFF link in the post sidebar is gone — its state was always redundant with the floating button.
- **Tag toggles moved**: translation tag toggles (translated / translation_request / check_translation / partially_translated) are no longer part of the per-note popover. They appear once per Confirm flow in a dedicated tag popover anchored to the Confirm button. Per-note popover only carries the textarea + ✔/✖/🗑/👁 + ↶.
- **`@version` now follows MAJOR.MINOR.PATCH**: `2.6` → `3.0.0`. Previous releases used `MAJOR.MINOR` only.

### Added
- **Arc menu UI**: long-press / tap-and-hold on the floating button opens a 2-item arc (✓ Confirm at -100°, ✏️ Edit at -150°). Replaces the v2.6 single button + sidebar combo.
- **Multi-note active mode**: `notes` Map indexed by id holds both temp (`temp-…`) and server-loaded notes. Boxes color-code by state (green = uncommitted, blue = ✔'d, red dashed = soft-deleted, etc.).
- **Per-note undo (↶)**: each note's popover has its own ↶ button, backed by a `Map<noteId, ActionLogEntry[]>` per-note stack. Undoes 4 action types: `create` (hard-delete), `edit` (revert ✔), `delete` (un-soft-delete), `transform` (geometry only — text/checkpoint preserved).
- **PC drag-to-create**: mouse-only. Drag on the image to draw a custom-size rectangle (with dashed yellow ghost preview); tap stays as default-size spawn. Touch tap behavior unchanged.
- **PC keyboard shortcuts**: `Ctrl/Cmd+Enter` from the textarea = ✔ Confirm box; `Esc` (when popover open) = dismiss with fresh-new=hard-delete / confirmed=revert routing; `Shift+N` (no popover, no input focus) = toggle Edit on/off.
- **iOS-style pill toggle switches** in the tag popover (label + 36×20 track + 16×16 thumb, ON = green track + thumb slides right). Restores v2.6's 4-rule interaction (translated exclusivity, c_t/p_t imply t_r).
- **Per-note popover side-stack**: 👁 (hold to show debug zones) above ↶ (per-note undo).
- **API error body surface**: `apiCall` now extracts `message` / `error` / `errors` from Danbooru's 4xx JSON bodies (or falls back to raw text, truncated to 200 chars). Previously a 422 from "Box overlaps existing note" or "tag_string can't be blank" showed only `HTTP 422` — now shows the actionable detail.
- **Per-type toast messages**: `showToast(msg, type)` accepts `'info' | 'success' | 'warning' | 'error'`. Each type has its own accent border color and auto-dismiss duration (success 1.8s, info 2.5s, warning 3s, error 4.5s). Existing call sites updated with appropriate types.
- **Confirm batch flow**: `classifyChanges` → tag popover (if needed) → `sendBatch` (DELETE → PUT → POST → tag PATCH) → `handleSendResult` (success: clear log + reload; failure: error modal with retry).
- **`Edit mode on/off` toast** on Shift+N keyboard toggle (mode change is otherwise only signaled by the floating button icon flip — the toast is for keyboard-only users).
- **MIN_BOX_SIZE_DISPLAY = 24px** (down from 40px). Allows marking small details like eyes / glyphs.

### Fixed
- **Race fix**: tapping the image during the `setMode('active')` → metadata-fetch window no longer surfaces an "Image dimensions unknown" toast. `spawnDefaultBoxAtClient` now awaits `postMetaPromise` and proceeds when ready (or bails silently if the user changed their mind during the await).
- **POST success local state**: `applyServerStateToLocal` builds the new server-note baseline from the server's normalized response (`x/y/width/height/body`) instead of the locally-rounded values we sent. Prevents phantom-dirty classification on the Retry path after partial sends.
- **Tap-creates-then-cancels regression**: PC drag-to-create's `pointerdown` now `preventDefault()`s, suppressing the entire compatibility mouse event chain (mousedown/mousemove/mouseup/click). This kills Danbooru's native `#image-container` mousedown handler regardless of which propagation phase it's bound on — the previous capture-phase blocker on `<img>` could be bypassed if Danbooru registered in capture phase too. The tap path is then simulated in `pointerup` so click-to-create still works.

### Performance
- `actionLog` data structure: `Array<ActionLogEntry>` → `Map<noteId, ActionLogEntry[]>`. Per-note stack means `popoverUndo` and `hardDeleteNote` are O(1) instead of an O(n) reverse-scan. Wave 3.5's drop of global Undo made the per-note shape natural.
- `updateAllNoteBoxPositions` reads the image rect once and passes it to each `renderNoteBox` call, instead of N notes each calling `getBoundingClientRect()` interleaved with N style writes (which forced N reflows under orientation change at large note counts).

### Removed
- **Single-note infrastructure**: old `boxElement`, single popover DOM, `setupCreationInteraction`, `setupDragAndResize`, `submitNote`, `hideBox`, sidebar link, `STATE_KEY` localStorage, `loadTagsFromDOM`, immediate-save on ✔. All replaced by the multi-note `notes` Map + popover-per-note rendering pipeline.
- **Global Undo (originally planned for Phase 5)**: Wave 3.5 simplified v3.0's scope to per-note ↶ only. The arc menu's third Undo slot was dropped, leaving 2 items (Confirm + Edit). Bulk discard still possible via page refresh.
- **Touch drag-to-create**: was never enabled in v3.0 (would conflict with mobile pinch/pan). Touch users tap to spawn default-size, drag handles to resize. PC drag-to-create is mouse-only.

## [2.6] - 2026-05-03

### Fixed
- `init()` re-binding bug. The `setTimeout(init, 1000)` fallback used to be a no-op even when the first `init()` ran but `#image` wasn't yet in the DOM, leaving image click/drag handlers permanently unbound. The completion flag is now set only after the image binding succeeds, so the fallback can re-attempt.
- Out-of-bounds check now also rejects boxes whose right/bottom edge exceeds the original image size — previously only top-left negative coordinates were caught, so a box dragged past the image edge could be submitted with invalid coordinates.
- Partial save failure handling. `Promise.all` results are now branched per-endpoint: note OK + tag fail, note fail + tag OK, and full failure each get distinct toasts (`⚠️ Note saved, tags failed` / `❌ Note save failed (tags updated)` / `❌ Save failed`). Previously all non-success cases collapsed into a single opaque `Error: Server returned error`.
- `touchcancel` now triggers the same cleanup path as `touchend` in box drag/resize, so an interrupted touch (incoming call, system gesture) no longer leaves global listeners attached.
- `suppressNextClick` flag now auto-releases after 500ms. Previously, if the trailing emulated click never arrived (e.g. focus shift right after drag), the flag would stay set and consume the next valid user click.

### Added
- `contenteditable` element support in `isTextInputElement` — the floating button now also auto-hides while focus is on a contenteditable region (e.g. rich-text editors), matching its behavior for `<input>` / `<textarea>`.
- Image dimension guards in `submitNote` — explicit `⚠️ Image dimensions unknown` / `⚠️ Image not visible` toasts when the original image size or rendered rect is zero, preventing `NaN` coordinates from being POSTed.

### Removed
- Two unreachable `e.target.closest('#dmna-box' | '#dmna-popover' | '#dmna-float-btn')` guards in the image `mousedown` / `click` handlers. Those elements are `<body>` siblings of `#image`, not descendants, so events on them never bubble to the image and the guards never fired.
- Unnecessary inner `const floatBtn = document.getElementById('dmna-float-btn')` shadowing the outer `floatBtn` reference inside `createUI`.

### Changed
- `parseInt(localStorage.getItem(POS_KEY), 10) || DEFAULT_BTN_MARGIN_Y` replaced with an explicit `Number.isFinite` branch. Hardens against a future change to the position clamp that could make `0` a legal saved value (currently impossible due to `Math.max(20, ...)`).

## [2.5] - 2026-04-20

### Fixed
- Tap-creates-then-cancels regression on mobile. A regression introduced in v2.3 (when PC drag support was added) caused the `mousedown` + `mouseup` + emulated `click` sequence to dual-fire: the box was created on `mouseup` and immediately toggled off by the trailing emulated `click`. Symptoms varied by browser (WebKit reproduced it; Chromium hid it). Reported by Fhtagn (Danbooru forum #405141).
- Restored v2.2's simpler responsibility split: `click` owns tap-to-create and tap-to-toggle (both touch and mouse), `mousedown`/`mouseup` handle drag-to-create only, and a new `suppressNextClick` flag consumes the emulated click that trails a successful drag.

### Added
- `DRAG_THRESHOLD_PX` constant (5px) — pointer movement above this counts as a drag, anything below is a tap. Replaces the previously-inline magic number.

### Changed
- GJS style cleanup in the touched call sites (drag/click handlers, eye-button event binding).

## [2.4] - 2026-03-23

### Changed
- Maintenance release. **No user-visible behavior change.**

### Fixed
- Initialization guard prevents the `setTimeout(init, 1000)` fallback from registering duplicate global event listeners when the first `init()` already ran.
- Null check for the floating button in `updateStateUI` (defensive — guards against the button being absent when the sidebar link triggers a state update).

### Added
- `POPOVER_WIDTH` constant — unifies the previously hard-coded popover width into a single source of truth.
- `isTextInputElement` helper — eliminates duplicated tag/type-check logic across the focus/blur auto-hide handlers.

### Removed
- Dead `GM_addStyle` branch (never reachable: `@grant none` makes it unavailable). CSS injection now uses `style.textContent` directly.
- Stray `console.log` left over from development.

### Changed (style)
- Braces on every single-statement `if`/`else` block (GJS 5.4.1 conformance).
- Multi-statement single-line blocks split into separate lines.

## [2.3] - prior to this repo

### Added
- PC drag-to-create support (click and drag on the image to draw a custom-size rectangle, in addition to the existing tap-to-create flow).

> Note: v2.3 and earlier predate this repository's commit history for `MobileNoteAssist/`. The v2.3 entry is reconstructed from the regression context documented in the v2.5 commit message.

## [2.2] - prior to this repo

The last release before PC drag support. Touch tap-to-create was the sole creation gesture; the click-to-toggle invariant was simple and unbroken. v2.5 restores this invariant on top of v2.4's structural cleanups.

[6.6.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.5.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.4.3]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.4.2]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.4.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.4.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.3.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.2.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.2.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.1.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.1.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.0.3]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.0.2]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.0.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[6.0.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.3.2]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.3.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.3.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.2.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.2.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.7]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.6]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.5]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.4]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.3]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.2]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.1.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.0.3]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.0.2]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.0.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[5.0.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[4.1.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[4.0.0]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[3.1.1]: https://github.com/AkaringoP/Danbooru-Mobile-Note-Assist/commits/main
[3.1.0]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
[3.0.1]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
[3.0.0]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
[2.6]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
[2.5]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
[2.4]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
[2.3]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
[2.2]: https://github.com/AkaringoP/JavaScripts/commits/main/MobileNoteAssist
