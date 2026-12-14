import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {EYEDROP_MAX_SAMPLES, REQUEST_TIMEOUT_MS} from '../src/config';

type ImagePixels = typeof import('../src/api/image-pixels');

/** [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Matrix = [number, number, number, number, number, number];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

interface Canvas2dStub {
  matrix: Matrix;
  drawn: Array<[unknown, number, number]>;
  read: Array<[number, number, number, number]>;
  imageSmoothingEnabled: boolean;
  throwOnRead: boolean;
}

/** A 2D context that only keeps its transform and what was asked of it. */
function stubCanvas(withContext = true): {
  ctx: Canvas2dStub;
  size: () => {width: number; height: number};
} {
  const ctx: Canvas2dStub & Record<string, unknown> = {
    matrix: [1, 0, 0, 1, 0, 0],
    drawn: [],
    read: [],
    imageSmoothingEnabled: true,
    throwOnRead: false,
    translate(x: number, y: number) {
      ctx.matrix = multiply(ctx.matrix, [1, 0, 0, 1, x, y]);
    },
    scale(x: number, y: number) {
      ctx.matrix = multiply(ctx.matrix, [x, 0, 0, y, 0, 0]);
    },
    rotate(angle: number) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      ctx.matrix = multiply(ctx.matrix, [cos, sin, -sin, cos, 0, 0]);
    },
    drawImage(image: unknown, x: number, y: number) {
      ctx.drawn.push([image, x, y]);
    },
    getImageData(x: number, y: number, w: number, h: number) {
      if (ctx.throwOnRead) {
        throw new DOMException('tainted', 'SecurityError');
      }
      ctx.read.push([x, y, w, h]);
      return {width: w, height: h, data: new Uint8ClampedArray(w * h * 4)};
    },
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => (withContext ? ctx : null),
  };
  const create = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
    tag === 'canvas' ? canvas : create(tag)) as typeof document.createElement);
  return {ctx, size: () => ({width: canvas.width, height: canvas.height})};
}

const fileImage = (naturalWidth: number, naturalHeight: number) =>
  ({naturalWidth, naturalHeight}) as HTMLImageElement;

/** Where the file's pixel (x, y) lands on the canvas. */
const onCanvas = (m: Matrix, x: number, y: number) => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
});

describe('readCoverPixels', () => {
  let mod: ImagePixels;

  beforeEach(async () => {
    vi.resetModules();
    mod = await import('../src/api/image-pixels');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("draws the note's area, corner to corner, at file scale", () => {
    const {ctx, size} = stubCanvas();
    const image = fileImage(1000, 1400);
    // Post px are twice the file's: the area is 40 × 20 file px.
    const area = {x: 200, y: 400, w: 80, h: 40, angle: 0};
    const pixels = mod.readCoverPixels(image, area, 2000, 2800);

    expect(size()).toEqual({width: 40, height: 20});
    expect(pixels).toMatchObject({width: 40, height: 20});
    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect(ctx.drawn).toEqual([[image, 0, 0]]);
    expect(ctx.read).toEqual([[0, 0, 40, 20]]);
    const topLeft = onCanvas(ctx.matrix, 100, 200);
    const bottomRight = onCanvas(ctx.matrix, 140, 220);
    expect(topLeft.x).toBeCloseTo(0);
    expect(topLeft.y).toBeCloseTo(0);
    expect(bottomRight.x).toBeCloseTo(40);
    expect(bottomRight.y).toBeCloseTo(20);
  });

  it(`samples a large area down to ${EYEDROP_MAX_SAMPLES} a side`, () => {
    const {ctx, size} = stubCanvas();
    const area = {x: 0, y: 0, w: 1000, h: 500, angle: 0};
    mod.readCoverPixels(fileImage(2000, 2800), area, 2000, 2800);

    expect(size()).toEqual({
      width: EYEDROP_MAX_SAMPLES,
      height: EYEDROP_MAX_SAMPLES,
    });
    const far = onCanvas(ctx.matrix, 1000, 500);
    expect(far.x).toBeCloseTo(EYEDROP_MAX_SAMPLES);
    expect(far.y).toBeCloseTo(EYEDROP_MAX_SAMPLES);
  });

  it('keeps one sample for an area under a file pixel', () => {
    const {size} = stubCanvas();
    const area = {x: 10, y: 10, w: 1, h: 1, angle: 0};
    mod.readCoverPixels(fileImage(500, 700), area, 2000, 2800);
    expect(size()).toEqual({width: 1, height: 1});
  });

  it("turns the image back so a rotated cover's corners are the canvas's", () => {
    const {ctx} = stubCanvas();
    const angle = Math.PI / 6;
    const area = {x: 300, y: 500, w: 60, h: 30, angle};
    mod.readCoverPixels(fileImage(2000, 2800), area, 2000, 2800);

    const cx = area.x + area.w / 2;
    const cy = area.y + area.h / 2;
    // The cover's corners as drawn: turned clockwise about its center.
    const turned = (dx: number, dy: number) => ({
      x: cx + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: cy + dx * Math.sin(angle) + dy * Math.cos(angle),
    });
    const center = onCanvas(ctx.matrix, cx, cy);
    expect(center.x).toBeCloseTo(30);
    expect(center.y).toBeCloseTo(15);
    const tl = turned(-30, -15);
    const br = turned(30, 15);
    const tr = turned(30, -15);
    expect(onCanvas(ctx.matrix, tl.x, tl.y).x).toBeCloseTo(0);
    expect(onCanvas(ctx.matrix, tl.x, tl.y).y).toBeCloseTo(0);
    expect(onCanvas(ctx.matrix, br.x, br.y).x).toBeCloseTo(60);
    expect(onCanvas(ctx.matrix, br.x, br.y).y).toBeCloseTo(30);
    expect(onCanvas(ctx.matrix, tr.x, tr.y).x).toBeCloseTo(60);
    expect(onCanvas(ctx.matrix, tr.x, tr.y).y).toBeCloseTo(0);
  });

  it('reads nothing for an empty area or without a 2D context', () => {
    const {ctx} = stubCanvas();
    const image = fileImage(1000, 1400);
    expect(
      mod.readCoverPixels(
        image,
        {x: 0, y: 0, w: 0, h: 10, angle: 0},
        2000,
        2800,
      ),
    ).toBeNull();
    expect(ctx.drawn).toEqual([]);

    vi.restoreAllMocks();
    stubCanvas(false);
    expect(
      mod.readCoverPixels(
        image,
        {x: 0, y: 0, w: 10, h: 10, angle: 0},
        2000,
        2800,
      ),
    ).toBeNull();
  });
});

describe('loadCorsImage', () => {
  let mod: ImagePixels;
  let made: FakeImage[];

  class FakeImage {
    crossOrigin: string | null = null;
    decoding = '';
    src = '';
    naturalWidth = 0;
    naturalHeight = 0;
    settle: {resolve: () => void; reject: () => void} | null = null;
    removed: string[] = [];
    constructor() {
      made.push(this);
    }
    decode(): Promise<void> {
      return new Promise((resolve, reject) => {
        this.settle = {resolve, reject: () => reject(new Error('decode'))};
      });
    }
    removeAttribute(name: string): void {
      this.removed.push(name);
    }
  }

  const URL_A = 'https://cdn.donmai.us/sample/aa/bb/sample-a.jpg';
  const URL_B = 'https://cdn.donmai.us/sample/cc/dd/sample-b.jpg';

  beforeEach(async () => {
    made = [];
    vi.stubGlobal('Image', FakeImage);
    vi.resetModules();
    mod = await import('../src/api/image-pixels');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks for the file as a CORS image, once per URL', async () => {
    const first = mod.loadCorsImage(URL_A);
    const again = mod.loadCorsImage(URL_A);
    expect(again).toBe(first);
    expect(made).toHaveLength(1);
    expect(made[0].crossOrigin).toBe('anonymous');
    expect(made[0].src).toBe(URL_A);

    made[0].naturalWidth = 850;
    made[0].naturalHeight = 1190;
    made[0].settle!.resolve();
    expect(await first).toBe(made[0]);
    expect(mod.corsImageFailed(URL_A)).toBe(false);

    void mod.loadCorsImage(URL_B);
    expect(made).toHaveLength(2);
  });

  it('remembers a URL that could not be loaded', async () => {
    const pending = mod.loadCorsImage(URL_A);
    made[0].settle!.reject();
    expect(await pending).toBeNull();
    expect(mod.corsImageFailed(URL_A)).toBe(true);
    expect(mod.corsImageFailed(URL_B)).toBe(false);
  });

  it('counts an image that decoded to nothing as a failure', async () => {
    const pending = mod.loadCorsImage(URL_A);
    made[0].settle!.resolve();
    expect(await pending).toBeNull();
    expect(mod.corsImageFailed(URL_A)).toBe(true);
  });

  it(`gives up after ${REQUEST_TIMEOUT_MS / 1000} s without an answer`, async () => {
    vi.useFakeTimers();
    const pending = mod.loadCorsImage(URL_A);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(made[0].removed).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBeNull();
    expect(made[0].removed).toEqual(['src']);
    expect(mod.corsImageFailed(URL_A)).toBe(true);
  });

  it('turns the eyedropper off for the URL when the canvas is tainted', async () => {
    const pending = mod.loadCorsImage(URL_A);
    made[0].naturalWidth = 850;
    made[0].naturalHeight = 1190;
    made[0].settle!.resolve();
    const image = await pending;
    expect(mod.corsImageFailed(URL_A)).toBe(false);

    const {ctx} = stubCanvas();
    ctx.throwOnRead = true;
    expect(
      mod.readCoverPixels(
        image as unknown as HTMLImageElement,
        {x: 0, y: 0, w: 100, h: 100, angle: 0},
        2000,
        2800,
      ),
    ).toBeNull();
    expect(mod.corsImageFailed(URL_A)).toBe(true);
  });
});
