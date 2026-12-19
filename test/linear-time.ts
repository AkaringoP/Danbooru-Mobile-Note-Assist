/**
 * How much longer `run` takes on an input four times as large: about 4
 * when it is linear, 16 when quadratic. A ratio, not a time, so a slow
 * machine or coverage instrumentation (which made one parser three
 * times slower and a 500 ms limit fail) does not move it. After a
 * warm-up, the two sizes are timed in turn five times each and the
 * fastest run of each counts: test files run side by side, and taking
 * turns puts a busy moment on both sizes alike, while the minimum drops
 * a garbage collection.
 */
export function growthRatio(
  build: (n: number) => string,
  run: (text: string) => unknown,
  n: number,
): number {
  const small = build(n);
  const large = build(4 * n);
  const time = (text: string): number => {
    const t0 = performance.now();
    run(text);
    return performance.now() - t0;
  };
  run(small);
  let bestSmall = Infinity;
  let bestLarge = Infinity;
  for (let i = 0; i < 5; i++) {
    bestSmall = Math.min(bestSmall, time(small));
    bestLarge = Math.min(bestLarge, time(large));
  }
  return bestLarge / Math.max(bestSmall, 0.01);
}

/** Below this, an input four times as large is not quadratic. */
export const LINEAR_RATIO_LIMIT = 8;
