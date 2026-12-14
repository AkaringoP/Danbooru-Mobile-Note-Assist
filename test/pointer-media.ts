/**
 * happy-dom answers `(pointer: fine)` like a desktop with a mouse. The
 * popover asks it before it focuses the textarea by itself (v6.0.1), so
 * tests pick the device; `stubPointer` lasts until `restorePointer`.
 */
import {MockInstance, vi} from 'vitest';

let spy: MockInstance<typeof window.matchMedia> | null = null;

export function stubPointer(kind: 'mouse' | 'touch'): void {
  restorePointer();
  const real = window.matchMedia.bind(window);
  spy = vi.spyOn(window, 'matchMedia').mockImplementation(query => {
    const list = real(query);
    if (!query.includes('pointer: fine')) {
      return list;
    }
    return Object.create(list, {
      matches: {value: kind === 'mouse', enumerable: true},
    }) as MediaQueryList;
  });
}

export function restorePointer(): void {
  spy?.mockRestore();
  spy = null;
}
