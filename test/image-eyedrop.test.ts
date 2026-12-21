/**
 * Unit tests for src/ui/image-eyedrop.ts: the presses that start no
 * wait, the original view that was already on, a tap that can't be
 * read, and a request with no button.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi — no explicit imports.
 */

vi.mock('../src/api/image-pixels', () => ({
  corsImageFailed: vi.fn(() => false),
  loadCorsImage: vi.fn(),
  readCoverPixels: vi.fn(),
}));
vi.mock('../src/state/image-state', () => ({
  getOriginalWidth: vi.fn(() => 1000),
  getOriginalHeight: vi.fn(() => 800),
}));
vi.mock('../src/ui/toast', () => ({
  showToast: vi.fn(),
}));

import {
  corsImageFailed,
  loadCorsImage,
  readCoverPixels,
} from '../src/api/image-pixels';
import {getOriginalWidth} from '../src/state/image-state';
import {showToast} from '../src/ui/toast';
import {
  EyedropRequest,
  MSG_EYEDROP_NO_IMAGE,
  endImageEyedrop,
  isImageEyedropBusy,
  isImageEyedropWaiting,
  startImageEyedrop,
} from '../src/ui/image-eyedrop';

const SRC = 'https://cdn.donmai.us/original/aa/bb/x.png';
const fakeImage = {} as HTMLImageElement;

function setPage({container = true, image = true} = {}): void {
  document.body.innerHTML = container
    ? '<section class="note-container"></section>'
    : '';
  if (image) {
    const img = document.createElement('img');
    img.id = 'image';
    img.src = SRC;
    img.getBoundingClientRect = () =>
      ({left: 0, top: 0, width: 500, height: 400}) as DOMRect;
    (document.querySelector('.note-container') ?? document.body).appendChild(
      img,
    );
  }
}

function request(over: Partial<EyedropRequest> = {}): EyedropRequest {
  return {message: 'Tap the image', onColor: vi.fn(), onEnd: vi.fn(), ...over};
}

const layer = () => document.getElementById('dmna-eyedrop-layer');

function tapLayer(x = 100, y = 100): void {
  layer()!.dispatchEvent(
    new MouseEvent('click', {bubbles: true, clientX: x, clientY: y}),
  );
}

/** One pixel of the given color, opaque. */
function pixels(r: number, g: number, b: number) {
  return {data: new Uint8ClampedArray([r, g, b, 255]), width: 1, height: 1};
}

beforeEach(() => {
  endImageEyedrop();
  setPage();
  vi.mocked(showToast).mockClear();
  vi.mocked(corsImageFailed).mockReturnValue(false);
  vi.mocked(loadCorsImage).mockReset().mockResolvedValue(fakeImage);
  vi.mocked(readCoverPixels)
    .mockReset()
    .mockReturnValue(pixels(255, 0, 0));
  vi.mocked(getOriginalWidth).mockReturnValue(1000);
});

describe('presses that start no wait', () => {
  it('no image on the page: false and silent', () => {
    setPage({image: false});
    expect(startImageEyedrop(request())).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('no note container: false with a toast', () => {
    setPage({container: false});
    expect(startImageEyedrop(request())).toBe(false);
    expect(showToast).toHaveBeenCalledWith(MSG_EYEDROP_NO_IMAGE, 'warning');
  });

  it('a file that failed before: false with a toast', () => {
    vi.mocked(corsImageFailed).mockReturnValue(true);
    expect(startImageEyedrop(request())).toBe(false);
    expect(showToast).toHaveBeenCalledWith(MSG_EYEDROP_NO_IMAGE, 'warning');
    expect(layer()).toBeNull();
  });

  it('while a read is on its way: false and silent, the read still lands', async () => {
    let finish!: (img: HTMLImageElement) => void;
    const first = request();
    expect(startImageEyedrop(first)).toBe(true);
    await Promise.resolve();
    vi.mocked(loadCorsImage).mockReturnValue(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    tapLayer();
    expect(isImageEyedropBusy()).toBe(true);
    vi.mocked(showToast).mockClear();

    expect(startImageEyedrop(request())).toBe(false);
    expect(showToast).not.toHaveBeenCalled();

    finish(fakeImage);
    await vi.waitFor(() =>
      expect(first.onColor).toHaveBeenCalledWith('#ff0000'),
    );
    expect(isImageEyedropBusy()).toBe(false);
  });
});

describe('the original view', () => {
  it('left on when it was on before the wait', () => {
    const set = vi.fn();
    startImageEyedrop(request({originalView: {isOn: () => true, set}}));
    expect(set).toHaveBeenCalledWith(true);

    endImageEyedrop();

    expect(set).not.toHaveBeenCalledWith(false);
  });

  it('left on after a read when it was on before', async () => {
    const set = vi.fn();
    const r = request({originalView: {isOn: () => true, set}});
    startImageEyedrop(r);
    tapLayer();
    await vi.waitFor(() => expect(r.onEnd).toHaveBeenCalled());
    expect(set).not.toHaveBeenCalledWith(false);
  });
});

describe('a tap that reads nothing', () => {
  it('keeps waiting while the post size is not known', () => {
    const r = request();
    startImageEyedrop(r);
    vi.mocked(getOriginalWidth).mockReturnValue(0);

    tapLayer();

    expect(isImageEyedropWaiting()).toBe(true);
    expect(loadCorsImage).toHaveBeenCalledTimes(1);
  });

  it('the file did not load by the tap: a toast, no color', async () => {
    const r = request();
    startImageEyedrop(r);
    vi.mocked(loadCorsImage).mockResolvedValue(null);

    tapLayer();

    await vi.waitFor(() => expect(r.onEnd).toHaveBeenCalled());
    expect(readCoverPixels).not.toHaveBeenCalled();
    expect(r.onColor).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenLastCalledWith(MSG_EYEDROP_NO_IMAGE, 'warning');
  });

  it('the canvas gave no pixels: a toast, no color', async () => {
    const r = request();
    startImageEyedrop(r);
    vi.mocked(readCoverPixels).mockReturnValue(null);

    tapLayer();

    await vi.waitFor(() => expect(r.onEnd).toHaveBeenCalled());
    expect(r.onColor).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenLastCalledWith(MSG_EYEDROP_NO_IMAGE, 'warning');
  });

  it('pixels with nothing in the circle: a toast, no color', async () => {
    const r = request();
    startImageEyedrop(r);
    vi.mocked(readCoverPixels).mockReturnValue({
      data: new Uint8ClampedArray(),
      width: 0,
      height: 0,
    });

    tapLayer();

    await vi.waitFor(() => expect(r.onEnd).toHaveBeenCalled());
    expect(r.onColor).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenLastCalledWith(MSG_EYEDROP_NO_IMAGE, 'warning');
  });
});

describe('a request with no button', () => {
  it('waits, reads and ends all the same', async () => {
    const r = request({button: null});
    expect(startImageEyedrop(r)).toBe(true);

    tapLayer();

    await vi.waitFor(() => expect(r.onColor).toHaveBeenCalledWith('#ff0000'));
    expect(r.onEnd).toHaveBeenCalledTimes(1);
  });
});
