/**
 * The note popover's side-button icons (Layer 3 — ui): ↶, the original
 * view and the touch zones. Drawn with DOM calls, so `innerHTML` stays
 * for sanitized note HTML only.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(
  tag: string,
  attrs: Record<string, string | number>,
): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Undo icon: the line runs down the right side, curves over the top and
 * ends in an arrowhead pointing left (9 o'clock). The ↶ glyph rendered
 * small and differed per font.
 */
export function createUndoIcon(): SVGElement {
  const svg = svgEl('svg', {
    class: 'dmna-undo-icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  svg.appendChild(svgEl('path', {d: 'M4.5 8 H11 A8 8 0 0 1 19 16 V19.5'}));
  svg.appendChild(svgEl('path', {d: 'M8.5 4 L4.5 8 L8.5 12'}));
  return svg;
}

/**
 * Original-view icon: a framed picture (the image itself), as opposed
 * to the eye of Edit's Preview, which shows the note's result. Two
 * drawings, switched by the button's `.is-on` (STYLES): the picture
 * with a note's box over most of it (its left and bottom edges show)
 * while the note is drawn on the image, the picture alone while the
 * image shows through. The picture is in the same place in both, so
 * only the box comes and goes.
 */
export function createOriginalIcon(): SVGElement {
  const svg = svgEl('svg', {
    class: 'dmna-orig-icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.6,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  const sun = {cx: 8.5, cy: 10, r: 1.5};
  const hills = 'M4 17 L9.5 12.5 L13 15.5 L16 13 L20 16.5';

  const covered = svgEl('g', {class: 'dmna-orig-covered'});
  // What the box leaves of the picture: its left and bottom edges and
  // the foot of the hills. They stop short of the box, so the box needs
  // nothing under it and reads on the idle and the pressed color alike.
  covered.appendChild(
    svgEl('path', {
      d: 'M5.8 5 H5 A2 2 0 0 0 3 7 V17 A2 2 0 0 0 5 19 H19 A2 2 0 0 0 20.8 17.9',
    }),
  );
  covered.appendChild(svgEl('path', {d: 'M4 17 L5.8 15.5'}));
  covered.appendChild(
    svgEl('rect', {
      x: 8,
      y: 1,
      width: 15,
      height: 15,
      rx: 2,
      ry: 2,
      fill: 'currentColor',
      stroke: 'none',
    }),
  );
  svg.appendChild(covered);

  const plain = svgEl('g', {class: 'dmna-orig-plain'});
  plain.appendChild(
    svgEl('rect', {x: 3, y: 5, width: 18, height: 14, rx: 2, ry: 2}),
  );
  plain.appendChild(svgEl('circle', sun));
  plain.appendChild(svgEl('path', {d: hills}));
  svg.appendChild(plain);
  return svg;
}

/**
 * Touch-zone button icon: a dashed box (the note box's zones) with a
 * small eye on its top-right corner. The plain 👁 read as a second "Preview"
 * next to the header toggle (v5.1). Built with DOM calls — innerHTML
 * stays for sanitized note HTML only.
 */
export function createZoneIcon(): SVGElement {
  const svg = svgEl('svg', {
    class: 'dmna-zone-icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
  });
  // The box outline stops short of the corner the eye sits on, so the
  // eye needs no fill and works on both the idle and the pressed color.
  svg.appendChild(
    svgEl('path', {
      d: 'M9.5 7.5 H2.5 V21.5 H16.5 V14',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.6,
      'stroke-dasharray': '2.6 2',
    }),
  );
  svg.appendChild(
    svgEl('path', {
      d: 'M10.5 6.5 Q16.5 0.8 22.5 6.5 Q16.5 12.2 10.5 6.5 Z',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.5,
      'stroke-linejoin': 'round',
    }),
  );
  svg.appendChild(
    svgEl('circle', {cx: 16.5, cy: 6.5, r: 2.1, fill: 'currentColor'}),
  );
  return svg;
}
