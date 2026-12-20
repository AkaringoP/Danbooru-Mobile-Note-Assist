/**
 * The style panel's Font control (Layer 3, Task 7.38: split from
 * `ui/style-popover`). It is a list of the script's own, not a `<select>`:
 * phones open a select in the system's picker, which draws every option
 * in its own font. Each row here is drawn in the font it sets (Danbooru
 * loads the note fonts on the page) and the button shows the current
 * one. The list opens over the rows above the button and scrolls; like
 * the style buttons, nothing in it takes the focus, so the textarea
 * keeps its selection.
 *
 * The panel builds it once (`buildFontControl`, with what a pick does),
 * puts the list right after the rows (it opens over them, measured from
 * its parent), and keeps it in step with the selection (`syncFontList`).
 */

import {NOTE_FONTS, noteFontOf} from '../utils/note-fonts';

/** Room between the font list and its button, px. */
const FONT_LIST_GAP = 4;

let parts: {trigger: HTMLButtonElement; list: HTMLElement} | null = null;
let fontListOpen = false;

export function buildFontControl(onPick: (value: string) => void): {
  trigger: HTMLButtonElement;
  list: HTMLElement;
} {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'dmna-font-trigger';
  trigger.dataset.control = 'font';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('mousedown', e => e.preventDefault());
  trigger.addEventListener('click', e => {
    e.preventDefault();
    if (fontListOpen) {
      closeFontList();
    } else {
      openFontList();
    }
  });
  const list = document.createElement('div');
  list.className = 'dmna-font-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Font');
  list.hidden = true;
  // Each row in the font it sets: Danbooru loads the note fonts as
  // @font-face on the post page (D16).
  for (const opt of NOTE_FONTS) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'dmna-font-option';
    row.setAttribute('role', 'option');
    row.dataset.value = opt.value;
    row.textContent = opt.label;
    if (opt.value) {
      row.style.fontFamily = opt.value;
    }
    row.addEventListener('mousedown', e => e.preventDefault());
    row.addEventListener('click', e => {
      e.preventDefault();
      closeFontList();
      onPick(opt.value);
    });
    list.appendChild(row);
  }
  parts = {trigger, list};
  return {trigger, list};
}

function openFontList(): void {
  const inner = parts?.list.parentElement;
  if (!parts || !inner || parts.trigger.disabled) {
    return;
  }
  const {trigger, list} = parts;
  // Over the rows above the button, as far up as the panel goes.
  const top = trigger.offsetTop;
  list.style.bottom = `${inner.clientHeight - top + FONT_LIST_GAP}px`;
  list.style.maxHeight = `${Math.max(0, top - FONT_LIST_GAP)}px`;
  list.hidden = false;
  fontListOpen = true;
  trigger.setAttribute('aria-expanded', 'true');
  const picked = list.querySelector<HTMLElement>('[aria-selected="true"]');
  if (picked) {
    list.scrollTop =
      picked.offsetTop - (list.clientHeight - picked.offsetHeight) / 2;
  }
  document.addEventListener('pointerdown', onPointerDownOutsideFontList, true);
  document.addEventListener('keydown', onFontListKeydown, true);
}

export function closeFontList(): void {
  document.removeEventListener(
    'pointerdown',
    onPointerDownOutsideFontList,
    true,
  );
  document.removeEventListener('keydown', onFontListKeydown, true);
  if (!fontListOpen) {
    return;
  }
  fontListOpen = false;
  if (parts) {
    parts.list.hidden = true;
    parts.trigger.setAttribute('aria-expanded', 'false');
  }
}

/** A press anywhere but the list and its button closes the list. */
function onPointerDownOutsideFontList(e: PointerEvent): void {
  const target = e.target as Node | null;
  if (
    parts &&
    target &&
    (parts.list.contains(target) || parts.trigger.contains(target))
  ) {
    return;
  }
  closeFontList();
}

/** Esc closes the list only, before the popover's own Esc runs. */
function onFontListKeydown(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  closeFontList();
}

export function isFontListShown(): boolean {
  return fontListOpen;
}

/**
 * Shows on the button, and marks in the list, the font `fontFamily`
 * names — however it is quoted, or under a name fonts.css serves it as;
 * the default for none or one not in the list.
 */
export function syncFontList(fontFamily: string | undefined): void {
  if (!parts) {
    return;
  }
  const match = noteFontOf(fontFamily) ?? NOTE_FONTS[0];
  parts.trigger.textContent = match.label;
  parts.trigger.style.fontFamily = match.value;
  parts.list
    .querySelectorAll<HTMLElement>('.dmna-font-option')
    .forEach(row =>
      row.setAttribute(
        'aria-selected',
        String(row.dataset.value === match.value),
      ),
    );
}
