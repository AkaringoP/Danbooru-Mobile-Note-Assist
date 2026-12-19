/**
 * The ratio check of test/linear-time.ts tells linear from quadratic.
 */
import {LINEAR_RATIO_LIMIT, growthRatio} from './linear-time';

const letters = (n: number) => 'a'.repeat(n);

describe('growthRatio', () => {
  it('passes a linear scan', () => {
    const scan = (t: string) => {
      let c = 0;
      for (let i = 0; i < t.length; i++) {
        c += t.charCodeAt(i) & 1;
      }
      return c;
    };
    expect(growthRatio(letters, scan, 500_000)).toBeLessThan(
      LINEAR_RATIO_LIMIT,
    );
  });

  it('fails a scan that starts over at every character', () => {
    // Like a regex that may start a match anywhere and then scan on.
    const rescan = (t: string) => {
      let c = 0;
      for (let i = 0; i < t.length; i++) {
        for (let j = i; j < t.length; j++) {
          c += t.charCodeAt(j) & 1;
        }
      }
      return c;
    };
    expect(growthRatio(letters, rescan, 3_000)).toBeGreaterThan(
      LINEAR_RATIO_LIMIT,
    );
  });
});
