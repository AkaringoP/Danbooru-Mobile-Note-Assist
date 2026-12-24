/**
 * Static guards on the injected STYLES string — CSS that a regression
 * could quietly drop without any runtime test noticing.
 * vitest globals: describe/it/expect — no explicit imports needed.
 */

import {EMBED_HEADER_HEIGHT, EMBED_INPUT_ROW_HEIGHT} from '../src/config';
import {STYLES} from '../src/styles';

/** Concatenated bodies of every rule whose selector list is exactly `selector`. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[\\s}])${escaped}\\s*\\{([^}]*)\\}`, 'g');
  return [...STYLES.matchAll(re)].map(m => m[1]).join('\n');
}

describe('Preview containment (Task 2.1)', () => {
  it('the preview is a positioned, paint-contained box', () => {
    const body = ruleBody('#dmna-popover-preview');
    expect(body).toMatch(/position:\s*relative/);
    expect(body).toMatch(/isolation:\s*isolate/);
    expect(body).toMatch(/contain:\s*paint/);
  });

  it('links inside the preview are not tappable', () => {
    expect(ruleBody('#dmna-popover-preview a')).toMatch(
      /pointer-events:\s*none/,
    );
  });
});

describe('Box touch-action (Task 2.5)', () => {
  it('unselected boxes let the browser scroll; the selected box takes drags', () => {
    expect(ruleBody('body.dmna-mode-active .dmna-note-box')).toMatch(
      /touch-action:\s*manipulation/,
    );
    expect(ruleBody('body.dmna-mode-active .dmna-note-box.is-active')).toMatch(
      /touch-action:\s*none/,
    );
  });

  it('handles keep touch-action: none', () => {
    expect(ruleBody('.dmna-handle')).toMatch(/touch-action:\s*none/);
  });
});

describe('Box stacking (Task 2.6)', () => {
  const z = (selector: string): number =>
    Number(/z-index:\s*(\d+)/.exec(ruleBody(selector))![1]);
  const PICKED = 'body.dmna-mode-active .dmna-note-box.is-chooser-pick';

  it('boxes take their z-index from --dmna-box-z', () => {
    expect(ruleBody('.dmna-note-box')).toMatch(
      /z-index:\s*var\(--dmna-box-z,\s*100\)/,
    );
  });

  it('embed layer, hint, boxes, picked box, selected box, ghost: in that order', () => {
    expect(z('#dmna-embed-layer')).toBeLessThan(z('#dmna-create-hint'));
    expect(z('#dmna-create-hint')).toBeLessThan(100);
    expect(z(PICKED)).toBeGreaterThan(198);
    expect(z('.dmna-note-box.is-active')).toBeGreaterThan(z(PICKED));
    expect(z('#dmna-drag-ghost')).toBeGreaterThan(
      z('.dmna-note-box.is-active'),
    );
  });

  // Danbooru: div.note-box 100, hovered 200, #note-preview 250. A panel
  // of another script that covers native notes must cover ours too.
  it('everything on the image stays in the range of Danbooru’s notes', () => {
    for (const selector of [
      '#dmna-embed-layer',
      '#dmna-create-hint',
      PICKED,
      'body.dmna-mode-active .dmna-note-box.is-order-pick',
      '.dmna-note-box.is-active',
      '#dmna-drag-ghost',
    ]) {
      expect(z(selector)).toBeLessThanOrEqual(250);
    }
  });
});

describe('Popover action buttons (Task 4.7)', () => {
  it('stay a touch-sized target (min-height ≥ 34px)', () => {
    const m = ruleBody('.dmna-popover-btn').match(/min-height:\s*(\d+)px/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(34);
  });

  it('use Danbooru form-button colors with fallbacks', () => {
    const body = ruleBody('.dmna-popover-btn');
    expect(body).toMatch(/var\(--form-button-background,\s*#[0-9a-f]{6}\)/i);
    expect(body).toMatch(/var\(--form-button-text-color,\s*#[0-9a-f]{6}\)/i);
  });
});

describe('Pending highlight (Task 4.8)', () => {
  it('outlines the floating button and the Confirm item in orange (not sent yet)', () => {
    expect(STYLES).toMatch(
      /body\.dmna-has-pending:not\(\.dmna-sending\) #dmna-float-btn:not\(\.expanded\):not\(\.dragging\)[^{]*\{[^}]*#ff9800/,
    );
    expect(STYLES).toMatch(
      /body\.dmna-has-pending \.dmna-menu-item\[data-action="confirm"\][^{]*\{[^}]*#ff9800/,
    );
  });

  it('turns them green once everything was sent', () => {
    expect(STYLES).toMatch(
      /body\.dmna-send-success:not\(\.dmna-sending\) #dmna-float-btn:not\(\.expanded\):not\(\.dragging\)[^{]*\{[^}]*#43a047/,
    );
    expect(STYLES).toMatch(
      /body\.dmna-send-success \.dmna-menu-item\[data-action="confirm"\][^{]*\{[^}]*#43a047/,
    );
  });

  it('glows like the open-menu state instead of a hard ring', () => {
    expect(STYLES).toMatch(
      /body\.dmna-has-pending:not\(\.dmna-sending\) #dmna-float-btn:not\(\.expanded\):not\(\.dragging\)[^{]*\{[^}]*box-shadow:\s*0 0 12px rgba\(255, 152, 0/,
    );
    expect(STYLES).toMatch(
      /body\.dmna-send-success:not\(\.dmna-sending\) #dmna-float-btn:not\(\.expanded\):not\(\.dragging\)[^{]*\{[^}]*box-shadow:\s*0 0 12px rgba\(67, 160, 71/,
    );
  });

  it('adds a rippled ring that turns, on the button and the Confirm item', () => {
    const ring = STYLES.match(
      /#dmna-float-btn:not\(\.expanded\):not\(\.dragging\)::before,[^{]*\.dmna-menu-item\[data-action="confirm"\]::before\s*\{([^}]*)\}/,
    );
    expect(ring).not.toBeNull();
    expect(ring![1]).toMatch(/mask:\s*url\("data:image\/svg\+xml,/);
    expect(ring![1]).toMatch(/animation:\s*dmna-ripple 8\.6s linear infinite/);
    const svg = decodeURIComponent(
      ring![1].match(/mask:\s*url\("data:image\/svg\+xml,([^"]*)"\)/)![1],
    );
    // A filled band from the wavy edge in to the button border, no gaps.
    expect(svg).toMatch(/fill-rule="evenodd"/);
    expect(svg).not.toMatch(/fill="none"/);
    expect(ring![1]).toMatch(/pointer-events:\s*none/);
    expect(STYLES).toMatch(/@keyframes dmna-ripple/);
  });

  it('holds the ring still for prefers-reduced-motion', () => {
    expect(STYLES).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*::before[^{]*\{[^}]*animation:\s*none/,
    );
  });

  it('draws the count badge from data-pending-count', () => {
    expect(STYLES).toMatch(/content:\s*attr\(data-pending-count\)/);
  });
});

describe('iOS focus zoom: text inputs are at least 16px (Task 4.5)', () => {
  it.each([
    '#dmna-popover-input',
    '#dmna-link-modal-input',
    '#dmna-ruby-modal-input',
    '#dmna-color-hex',
    '#dmna-stroke-hex',
    '.dmna-style-select',
    '#dmna-style-popover .dmna-font-trigger',
    '#dmna-popover .dmna-box-color-hex',
  ])('%s', selector => {
    const m = ruleBody(selector).match(/font-size:\s*(\d+)px/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(16);
  });
});

describe('Create hint never blocks a box', () => {
  it('the outline sits below every box and lets taps through', () => {
    const body = ruleBody('#dmna-create-hint');
    expect(body).toMatch(/pointer-events:\s*none/);
    const z = Number(body.match(/z-index:\s*(\d+)/)![1]);
    // Boxes take 100 and up (see .dmna-note-box).
    expect(z).toBeLessThan(100);
  });

  it('the "+" target keeps a fixed on-screen size under pinch zoom', () => {
    const body = ruleBody('#dmna-create-hint .dmna-create-hint-target');
    expect(body).toMatch(/pointer-events:\s*auto/);
    expect(body).toMatch(
      /width:\s*min\(100%, calc\(44px \* var\(--dmna-hint-scale, 1\)\)\)/,
    );
  });
});

describe('Note chooser animation', () => {
  it('the card fades and slides; open puts it in place', () => {
    const card = ruleBody('#dmna-note-chooser .dmna-chooser-card');
    expect(card).toMatch(/opacity:\s*0/);
    expect(card).toMatch(
      /transform:\s*translateY\(var\(--dmna-chooser-from, 24px\)\)/,
    );
    expect(card).toMatch(/transition:[^;]*opacity[^;]*transform/);
    const open = ruleBody('#dmna-note-chooser.is-open .dmna-chooser-card');
    expect(open).toMatch(/opacity:\s*1/);
    expect(open).toMatch(/transform:\s*none/);
  });

  it('docked at the top it comes down from above', () => {
    expect(ruleBody('#dmna-note-chooser.is-dock-top')).toMatch(
      /--dmna-chooser-from:\s*-24px/,
    );
  });

  it('only the open list takes taps', () => {
    expect(ruleBody('#dmna-note-chooser')).toMatch(/pointer-events:\s*none/);
    expect(ruleBody('#dmna-note-chooser.is-open')).toMatch(
      /pointer-events:\s*auto/,
    );
  });

  it('prefers-reduced-motion keeps only a short fade', () => {
    expect(STYLES).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*#dmna-note-chooser \.dmna-chooser-card\s*\{[^}]*transform:\s*none/,
    );
  });
});

describe("Box outline matches Danbooru's own note box", () => {
  // Danbooru: div.note-box { box-sizing: content-box; border: 1px solid }.
  // The border sits outside the note's rectangle, so a saved note is
  // 2 px wider and taller on screen than a border-box of the same size.
  it('draws a 1 px border outside the note rectangle', () => {
    const body = ruleBody('.dmna-note-box');
    expect(body).toMatch(/box-sizing:\s*content-box/);
    expect(body).toMatch(/border:\s*1px solid/);
  });
});

describe('Style popover dropdowns are readable on desktop', () => {
  // The select's white text is inherited by its options, while the
  // opened list is drawn by the browser on a light background.
  it('asks the browser for a dark dropdown list', () => {
    expect(ruleBody('.dmna-style-select')).toMatch(/color-scheme:\s*dark/);
  });

  it('gives the options a dark background with light text', () => {
    const body = ruleBody('.dmna-style-select option');
    expect(body).toMatch(/background-color:\s*#[0-9a-f]{3,6}/i);
    expect(body).toMatch(/color:\s*(white|#fff\b|#ffffff)/i);
  });
});

/** The `--dmna-tp-*` colors one rule of the Confirm popover sets. */
function palette(ruleStart: string): Record<string, string> {
  const at = STYLES.indexOf(ruleStart);
  expect(at, ruleStart).toBeGreaterThan(-1);
  const body = STYLES.slice(at, STYLES.indexOf('}', at));
  return Object.fromEntries(
    [...body.matchAll(/--dmna-tp-([a-z-]+):\s*([^;]+);/g)].map(m => [
      m[1],
      m[2].trim(),
    ]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const KINDS = ['new', 'edited', 'moved', 'deleted'];
const LIGHT_RULE = `body[data-current-user-theme="light"] #dmna-tag-popover,
    body[data-current-user-theme="pumpkin_spice"] #dmna-tag-popover,
    body[data-current-user-theme="candy_cane"] #dmna-tag-popover {`;

describe('Confirm popover follows the site theme', () => {
  const dark = (): Record<string, string> => palette('#dmna-tag-popover {');
  const light = (): Record<string, string> => palette(LIGHT_RULE);

  it('is dark unless Danbooru is on one of its light themes', () => {
    expect(dark().bg).toBe('rgba(30, 30, 30, 0.96)');
    expect(dark().text).toBe('#ffffff');
    expect(light().bg).toBe('rgba(255, 255, 255, 0.97)');
    expect(light().text).toBe('#000000');
  });

  it('the light palette replaces every color of the dark one', () => {
    expect(Object.keys(light()).sort()).toEqual(Object.keys(dark()).sort());
  });

  it('labels and text are readable on both backgrounds', () => {
    for (const [colors, background] of [
      [dark(), '#1e1e1e'],
      [light(), '#ffffff'],
    ] as const) {
      for (const name of [...KINDS, 'embed', 'text', 'muted']) {
        expect(colors[name], name).toMatch(/^#[0-9a-f]{6}$/);
        expect(
          contrast(colors[name], background),
          `${name} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      expect(new Set(KINDS.map(k => colors[k])).size).toBe(4);
    }
  });

  it('no part of the popover keeps a fixed white or dark color', () => {
    for (const selector of [
      '.dmna-tag-popover-header',
      '.dmna-tag-row',
      '.dmna-tag-popover-btn',
    ]) {
      expect(ruleBody(selector), selector).toMatch(
        /[^-]color:\s*var\(--dmna-tp-text\)/,
      );
    }
    expect(ruleBody('#dmna-tag-popover-arrow')).toMatch(/var\(--dmna-tp-bg\)/);
  });
});

describe('Delete label on christmas_night', () => {
  it("is readable on the theme's red buttons, hovered and pressed too", () => {
    const [, color] =
      /body\[data-current-user-theme="christmas_night"\]\s+\.dmna-popover-btn\[data-action="delete"\]:not\(:disabled\) \{\s*color: (#[0-9a-f]{6});/.exec(
        STYLES,
      ) ?? [];
    expect(color).toBeDefined();
    // --form-button-background, -hover-background and -active-background
    // of the theme: red-7, red-6 and red-8 (danbooru 5d95121e0).
    for (const background of ['#861011', '#c00004', '#5c1313']) {
      expect(contrast(color, background), background).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});

describe("Buttons against Danbooru's own button rules", () => {
  // Danbooru paints every hovered, pressed or disabled \`button\`:
  // button:not(:disabled):hover is (0,2,1), so only a rule with an id
  // keeps a script button's own look.
  const BUTTON_CLASSES = [
    'dmna-popover-side-btn',
    'dmna-tab-btn',
    'dmna-row-tab',
    'dmna-style-btn',
    'dmna-font-trigger',
    'dmna-font-option',
    'dmna-style-color-text',
    'dmna-style-color-stroke',
    'dmna-style-color-bg',
    'dmna-tag-switch-btn',
    'dmna-tag-popover-btn',
    'dmna-error-modal-btn',
    'dmna-toast-btn',
    'dmna-color-swatch',
    'dmna-stroke-thickness-btn',
    'dmna-box-swatch',
    'dmna-box-eyedrop',
    'dmna-corner-pick',
    'dmna-corner-link',
    'dmna-rotate-step',
    'dmna-rotate-flip',
    'dmna-order-move',
    'dmna-size-step',
    'dmna-measure-btn',
    'dmna-align-btn',
    'dmna-nowrap-btn',
    'dmna-pos-cell',
    'dmna-preset-slot',
    'dmna-preset-btn',
    'dmna-mirror-btn',
    'dmna-shadow-cell',
    'dmna-shadow-swatch',
  ];
  const selectors = STYLES.replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/[{}]/)
    .filter((_, i) => i % 2 === 0)
    .flatMap(list => list.split(','))
    .map(sel => sel.trim());

  it('every rule for a script button has an id in its selector', () => {
    for (const name of BUTTON_CLASSES) {
      const own = selectors.filter(sel =>
        new RegExp(`\\.${name}(?![\\w-])[^ ]*$`).test(sel),
      );
      expect(own.length, name).toBeGreaterThan(0);
      expect(
        own.filter(sel => !sel.includes('#dmna-')),
        name,
      ).toEqual([]);
    }
  });

  it('hover tints are for devices that hover', () => {
    for (const name of [
      'dmna-popover-side-btn',
      'dmna-style-btn',
      'dmna-font-trigger',
      'dmna-font-option',
      'dmna-tag-popover-btn',
      'dmna-error-modal-btn',
      'dmna-box-eyedrop',
      'dmna-rotate-step',
      'dmna-rotate-flip',
      'dmna-order-move',
      'dmna-size-step',
      'dmna-measure-btn',
      'dmna-align-btn',
      'dmna-nowrap-btn',
      'dmna-pos-cell',
      'dmna-preset-slot',
      'dmna-preset-btn',
      'dmna-mirror-btn',
      'dmna-shadow-cell',
      'dmna-shadow-swatch',
    ]) {
      const hover = new RegExp(`\\.${name}[^,{]*:hover\\s*\\{`, 'g');
      const outside = STYLES.replace(
        /@media \(hover: hover\) \{[\s\S]*?\n {4}\}/g,
        '',
      );
      expect(STYLES.match(hover), name).not.toBeNull();
      expect(outside.match(hover), name).toBeNull();
    }
  });
});

describe('Embed popover (Task 6.15)', () => {
  it('its header and its original-view button are off outside the Embed view', () => {
    expect(ruleBody('#dmna-popover-embed-header')).toMatch(/display:\s*none/);
    expect(ruleBody('#dmna-popover #dmna-popover-orig')).toMatch(
      /display:\s*none/,
    );
    expect(ruleBody('#dmna-popover .dmna-embed-pane')).toMatch(
      /display:\s*none/,
    );
  });

  it('every other rule of the Embed look needs .is-embed or an Embed-only part', () => {
    const selectors = STYLES.replace(/\/\*[\s\S]*?\*\//g, '')
      .split(/[{}]/)
      .filter((_, i) => i % 2 === 0)
      .flatMap(list => list.split(','))
      .map(sel => sel.trim())
      .filter(sel => /embed-tab|embed-row|is-embed/.test(sel));
    expect(selectors.length).toBeGreaterThan(5);
    const embedOnly =
      /\.is-embed|#dmna-popover-embed-header|\.dmna-row-tab|\.dmna-tab-btn/;
    expect(selectors.filter(sel => !embedOnly.test(sel))).toEqual([]);
  });

  it('pins the header and the input row: the size never changes with the row', () => {
    expect(EMBED_HEADER_HEIGHT - 19).toBeGreaterThanOrEqual(8);
    expect(EMBED_HEADER_HEIGHT - 19).toBeLessThanOrEqual(12);
    expect(ruleBody('#dmna-popover-embed-header')).toMatch(
      new RegExp(`height:\\s*${EMBED_HEADER_HEIGHT}px`),
    );
    // Room for 44px controls (Task 6.32): three 46px side buttons.
    expect(EMBED_INPUT_ROW_HEIGHT).toBe(3 * 46 + 2 * 6);
    expect(ruleBody('#dmna-popover.is-embed #dmna-popover-input-row')).toMatch(
      new RegExp(`height:\\s*${EMBED_INPUT_ROW_HEIGHT}px`),
    );
  });

  it('a row that does not fit is cut off, it never grows the popover', () => {
    const body = ruleBody('#dmna-popover .dmna-embed-pane');
    expect(body).toMatch(/overflow:\s*hidden/);
    expect(body).toMatch(/min-height:\s*0/);
    expect(body).toMatch(/min-width:\s*0/);
  });

  it('shows the pane of the open row only', () => {
    for (const row of [
      'color',
      'corners',
      'rotate',
      'order',
      'presets',
      'size',
    ]) {
      expect(STYLES).toContain(
        `#dmna-popover.is-embed[data-embed-row="${row}"] .dmna-embed-pane[data-row="${row}"]`,
      );
    }
  });

  it('tabs paint themselves and take a tall touch area', () => {
    const body = ruleBody(
      '#dmna-popover .dmna-tab-btn,\n    #dmna-popover .dmna-row-tab',
    );
    for (const prop of ['background', 'color', 'cursor', 'box-shadow']) {
      expect(body, prop).toMatch(new RegExp(`(^|\\s)${prop}:`));
    }
    expect(
      ruleBody(
        '#dmna-popover .dmna-tab-btn::after,\n    #dmna-popover .dmna-row-tab::after',
      ),
    ).toMatch(/inset:\s*-8px 0/);
  });

  it('original view hides the cover and the text, not the outline', () => {
    expect(
      ruleBody('#dmna-embed-layer > .dmna-embed-box.dmna-embed-original'),
    ).toMatch(/background-color:\s*transparent\s*!important/);
    expect(
      ruleBody(
        '#dmna-embed-layer > .dmna-embed-box.dmna-embed-original > .note-box-inner-border',
      ),
    ).toMatch(/visibility:\s*hidden/);
  });
});

describe('Send summary colors', () => {
  it('colors New, Edited, Moved and Deleted differently', () => {
    for (const kind of KINDS) {
      expect(ruleBody(`.dmna-tag-popover-summary-${kind}`)).toMatch(
        new RegExp(`color:\\s*var\\(--dmna-tp-${kind}\\)`),
      );
    }
  });

  it('labels the Embed notes flag in a color of its own (v6.0)', () => {
    expect(ruleBody('.dmna-tag-popover-summary-embed')).toMatch(
      /color:\s*var\(--dmna-tp-embed\)/,
    );
  });

  it('labels the box-only notes in the same color (v6.0 audit, C1)', () => {
    expect(ruleBody('.dmna-tag-popover-summary-box')).toMatch(
      /color:\s*var\(--dmna-tp-embed\)/,
    );
  });

  it('shows the counts in the popover text color, not the label color', () => {
    expect(ruleBody('.dmna-tag-popover-summary-count')).toMatch(
      /color:\s*var\(--dmna-tp-text\)/,
    );
  });

  it('keeps Deleted the loudest: the only bold one', () => {
    expect(ruleBody('.dmna-tag-popover-summary-deleted')).toMatch(
      /font-weight:\s*bold/,
    );
    for (const kind of ['new', 'edited', 'moved']) {
      expect(ruleBody(`.dmna-tag-popover-summary-${kind}`)).not.toMatch(
        /font-weight/,
      );
    }
  });
});

describe('Toast', () => {
  it('keeps a side margin on a phone and a readable width on desktop', () => {
    expect(ruleBody('#dmna-toast')).toMatch(
      /max-width:\s*min\(\d+px,\s*calc\(100vw - \d+px\)\)/,
    );
  });

  it('takes taps only while it is up', () => {
    expect(ruleBody('#dmna-toast')).toMatch(/pointer-events:\s*none/);
    expect(ruleBody('#dmna-toast.show')).toMatch(/pointer-events:\s*auto/);
  });

  it('is above the note popover but never over the button or its menu', () => {
    const z = (selector: string): number =>
      Number(/z-index:\s*(\d+)/.exec(ruleBody(selector))![1]);
    expect(z('#dmna-toast')).toBeGreaterThan(z('#dmna-style-popover'));
    expect(z('#dmna-toast')).toBeLessThan(z('#dmna-menu'));
    expect(z('#dmna-toast')).toBeLessThan(z('#dmna-float-btn'));
  });

  it('has an edge of its own, so it shows on a dark page', () => {
    const body = ruleBody('#dmna-toast');
    expect(body).toMatch(/border:\s*1px solid/);
    expect(body).toMatch(/box-shadow:/);
  });

  it('marks the level with the whole border, not a sliver on a pill', () => {
    expect(STYLES).not.toMatch(/#dmna-toast[^{]*\{[^}]*border-left/);
    for (const level of ['success', 'warning', 'error']) {
      expect(ruleBody(`#dmna-toast.dmna-toast-${level}`)).toMatch(
        /border-color:/,
      );
    }
  });

  it('its buttons are finger-sized and show keyboard focus', () => {
    expect(ruleBody('.dmna-toast-btn')).toMatch(/min-height:\s*4\dpx/);
    expect(ruleBody('.dmna-toast-btn:focus-visible')).toMatch(/outline:/);
    expect(STYLES).not.toMatch(/\.dmna-toast-btn[^{]*\{[^}]*outline:\s*none/);
  });

  it('Aa with nothing selected reads as off but takes the press', () => {
    expect(ruleBody('#dmna-popover-style-toggle.is-empty')).toMatch(
      /opacity:\s*0\.4/,
    );
  });
});

describe('Embed preview layer (Task 6.9)', () => {
  it('is clipped to the image and takes no taps, like div.embedded-notes', () => {
    const body = ruleBody('#dmna-embed-layer');
    expect(body).toMatch(/position:\s*absolute/);
    expect(body).toMatch(/inset:\s*0/);
    expect(body).toMatch(/overflow:\s*hidden/);
    expect(body).toMatch(/contain:\s*paint/);
    expect(body).toMatch(/pointer-events:\s*none/);
  });

  it('active mode hides native boxes but not the preview boxes', () => {
    expect(STYLES).not.toMatch(/body\.dmna-mode-active \.note-box\s*,/);
    expect(
      ruleBody(
        'body.dmna-mode-active .note-box:not(.dmna-embed-box),\n    body.dmna-mode-active .note-body',
      ),
    ).toMatch(/display:\s*none\s*!important/);
  });

  it('preview boxes ignore hide-notes and the native editor’s fade', () => {
    const body = ruleBody('#dmna-embed-layer > .note-box.dmna-embed-box');
    expect(body).toMatch(/visibility:\s*visible/);
    expect(body).toMatch(/opacity:\s*1/);
    expect(body).toMatch(/pointer-events:\s*none/);
  });

  it('Embed view: MNA boxes draw nothing but the selected one’s frame (Task 6.12)', () => {
    const all = ruleBody(
      'body.dmna-mode-active.dmna-view-embed .dmna-note-box',
    );
    expect(all).toMatch(/border-color:\s*transparent/);
    expect(all).toMatch(/background-color:\s*transparent/);
    const active = ruleBody(
      'body.dmna-mode-active.dmna-view-embed .dmna-note-box.is-active',
    );
    expect(active).toMatch(/border-style:\s*dashed/);
    expect(active).toMatch(/border-color:\s*#ff9800/);
    // Must outrank the Edit view's most specific box rule.
    expect(
      STYLES.indexOf('.dmna-note-box.is-deleted.is-active {'),
    ).toBeLessThan(
      STYLES.indexOf('body.dmna-mode-active.dmna-view-embed .dmna-note-box {'),
    );
  });

  it('Embed view: preview outlines in the Edit view’s state colors (Task 6.12)', () => {
    const base = ruleBody('#dmna-embed-layer > .dmna-embed-box');
    expect(base).toMatch(/outline:\s*1px dashed #0073ff/);
    expect(base).toMatch(/outline-offset:\s*-1px/);
    expect(
      ruleBody('#dmna-embed-layer > .dmna-embed-box.dmna-embed-dirty'),
    ).toMatch(/outline-color:\s*#43a047/);
    const deleted = ruleBody(
      '#dmna-embed-layer > .dmna-embed-box.dmna-embed-deleted',
    );
    expect(deleted).toMatch(/outline-color:\s*#e53935/);
    expect(deleted).toMatch(/background-color:\s*transparent !important/);
    expect(
      ruleBody(
        '#dmna-embed-layer > .dmna-embed-box.dmna-embed-deleted > .note-box-inner-border',
      ),
    ).toMatch(/opacity:\s*0\.35/);
    const active = ruleBody(
      '#dmna-embed-layer > .dmna-embed-box.dmna-embed-active',
    );
    expect(active).toMatch(/outline-style:\s*solid/);
    expect(active).toMatch(/outline-color:\s*#ff9800/);
    expect(
      ruleBody(
        '#dmna-embed-layer > .dmna-embed-box.dmna-embed-deleted.dmna-embed-active',
      ),
    ).toMatch(/outline-color:\s*#e53935/);
  });

  it('dims the text of an unconfirmed box (Task 6.11)', () => {
    expect(
      ruleBody(
        '#dmna-embed-layer > .dmna-embed-box.dmna-embed-unconfirmed > .note-box-inner-border',
      ),
    ).toMatch(/opacity:\s*0\.6/);
  });
});
