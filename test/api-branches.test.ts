/**
 * Branch tests for src/api/notes.ts and src/api/posts.ts (Task 7.37):
 * shared in-flight requests, a page without a post id, the page cap,
 * bodies sent for a note without text, preview answers of the wrong
 * shape, and post answers without usable dimensions. Each test loads
 * fresh modules: the in-flight promises and the cached dimensions are
 * module state.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

export {};

type NotesApi = typeof import('../src/api/notes');
type PostsApi = typeof import('../src/api/posts');
type ImageState = typeof import('../src/state/image-state');

let fetchMock: ReturnType<typeof vi.fn>;
let notesApi: NotesApi;
let postsApi: PostsApi;
let imageState: ImageState;

const NO_TEXT = {x: 1.4, y: 2.6, w: 30.5, h: 40.2} as {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
};

const sentBody = (i = 0) =>
  JSON.parse(
    String((fetchMock.mock.calls[i] as [string, RequestInit])[1].body),
  );
const url = (i: number) => String(fetchMock.mock.calls[i][0]);

function deferred<T>(): {promise: Promise<T>; resolve: (v: T) => void} {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return {promise, resolve};
}

function notesPage(from: number, count: number) {
  return Array.from({length: count}, (_, i) => ({
    id: from - i,
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    body: '',
  }));
}

beforeEach(async () => {
  window.history.pushState(null, '', '/posts/123');
  fetchMock = vi.fn(async () => Response.json({}));
  vi.stubGlobal('fetch', fetchMock);
  vi.resetModules();
  notesApi = await import('../src/api/notes');
  postsApi = await import('../src/api/posts');
  imageState = await import('../src/state/image-state');
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState(null, '', '/posts/123');
});

describe('fetchServerNotes', () => {
  it('a second call while one is on its way shares it', async () => {
    const gate = deferred<Response>();
    fetchMock.mockImplementationOnce(() => gate.promise);
    const a = notesApi.fetchServerNotes();
    const b = notesApi.fetchServerNotes();
    expect(b).toBe(a);
    gate.resolve(Response.json(notesPage(10, 2)));
    await expect(a).resolves.toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks again once the last request ended, failed or not', async () => {
    fetchMock
      .mockImplementationOnce(async () => new Response('', {status: 500}))
      .mockImplementationOnce(async () => Response.json(notesPage(10, 1)))
      .mockImplementationOnce(async () => Response.json(notesPage(10, 3)));
    await expect(notesApi.fetchServerNotes()).rejects.toThrow(/500/);
    await expect(notesApi.fetchServerNotes()).resolves.toHaveLength(1);
    await expect(notesApi.fetchServerNotes()).resolves.toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('a page without a post id is refused without a request', async () => {
    window.history.pushState(null, '', '/posts');
    await expect(notesApi.fetchServerNotes()).rejects.toThrow(/No post id/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks only for the active notes of the post, 1000 at a time', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json([]));
    await notesApi.fetchServerNotes();
    expect(url(0)).toBe(
      '/notes.json?search%5Bpost_id%5D=123&search%5Bis_active%5D=true&limit=1000',
    );
  });

  it('stops after five full pages', async () => {
    for (let i = 0; i < 6; i++) {
      const from = 10000 - i * 1000;
      fetchMock.mockImplementationOnce(async () =>
        Response.json(notesPage(from, 1000)),
      );
    }
    await expect(notesApi.fetchServerNotes()).resolves.toHaveLength(5000);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(url(4)).toContain('&page=b6001');
    expect(url(4)).not.toContain('page=b7001');
  });

  it('a page of exactly 999 is the last', async () => {
    fetchMock.mockImplementationOnce(async () =>
      Response.json(notesPage(5000, 999)),
    );
    await expect(notesApi.fetchServerNotes()).resolves.toHaveLength(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('writes for a note without text', () => {
  it('POST sends the rounded box with an empty body', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json({id: 9}));
    await expect(notesApi.apiPostNote(NO_TEXT)).resolves.toEqual({id: 9});
    expect(url(0)).toBe('/notes.json');
    expect(sentBody()).toEqual({
      note: {post_id: 123, x: 1, y: 3, width: 31, height: 40, body: ''},
    });
  });

  it('PUT sends the rounded box with an empty body and no post id', async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response(null, {status: 204}),
    );
    await expect(notesApi.apiPutNote('77', NO_TEXT)).resolves.toBeNull();
    expect(url(0)).toBe('/notes/77.json');
    expect(sentBody()).toEqual({
      note: {x: 1, y: 3, width: 31, height: 40, body: ''},
    });
  });

  it('DELETE sends no body', async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response(null, {status: 204}),
    );
    await notesApi.apiDeleteNote('78');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('DELETE');
    expect(init.body ?? null).toBeNull();
  });
});

describe('apiPreviewNote answers', () => {
  it('an empty answer is an error', async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response(null, {status: 204}),
    );
    await expect(notesApi.apiPreviewNote(NO_TEXT)).rejects.toThrow(
      'Empty preview response',
    );
    expect(sentBody().note.body).toBe('');
  });

  it.each([{}, {sanitized_body: null}, {sanitized_body: 5}])(
    '%j is refused before it reaches the page',
    async answer => {
      fetchMock.mockImplementationOnce(async () => Response.json(answer));
      await expect(notesApi.apiPreviewNote(NO_TEXT)).rejects.toThrow(
        /sanitized_body missing/,
      );
    },
  );

  it('an empty string is a body', async () => {
    fetchMock.mockImplementationOnce(async () =>
      Response.json({sanitized_body: ''}),
    );
    await expect(notesApi.apiPreviewNote(NO_TEXT)).resolves.toEqual({
      sanitized_body: '',
    });
  });
});

describe('fetchPostMeta', () => {
  it('known dimensions are answered without a request', async () => {
    imageState.setPostMeta(640, 480);
    await expect(postsApi.fetchPostMeta()).resolves.toEqual({
      width: 640,
      height: 480,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a second call while one is on its way shares it', async () => {
    const gate = deferred<Response>();
    fetchMock.mockImplementationOnce(() => gate.promise);
    const a = postsApi.fetchPostMeta();
    const b = postsApi.fetchPostMeta();
    expect(b).toBe(a);
    gate.resolve(Response.json({image_width: 10, image_height: 20}));
    await expect(b).resolves.toEqual({width: 10, height: 20});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(postsApi.fetchPostMeta()).resolves.toEqual({
      width: 10,
      height: 20,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a page without a post id is refused without a request', async () => {
    window.history.pushState(null, '', '/');
    await expect(postsApi.fetchPostMeta()).rejects.toThrow(/No post id/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [{}, 'both missing'],
    [{image_width: 100}, 'no height'],
    [{image_height: 100}, 'no width'],
    [{image_width: 'wide', image_height: 100}, 'a width that is no number'],
    [{image_width: 0, image_height: 100}, 'a zero width'],
  ])(
    '%j (%s) is an error, and the next call asks again',
    async (answer, _label) => {
      fetchMock
        .mockImplementationOnce(async () => Response.json(answer))
        .mockImplementationOnce(async () =>
          Response.json({image_width: '300', image_height: '200'}),
        );
      await expect(postsApi.fetchPostMeta()).rejects.toThrow(
        'Image dimensions missing in response',
      );
      expect(imageState.getOriginalWidth()).toBe(0);
      expect(imageState.getPostMetaPromise()).toBeNull();
      await expect(postsApi.fetchPostMeta()).resolves.toEqual({
        width: 300,
        height: 200,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('a failed request is not cached either', async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response('', {status: 503}),
    );
    await expect(postsApi.fetchPostMeta()).rejects.toThrow(/503/);
    expect(imageState.getPostMetaPromise()).toBeNull();
  });
});

describe('fetchPostEditBase', () => {
  it('a page without a post id is refused without a request', async () => {
    window.history.pushState(null, '', '/notes');
    await expect(postsApi.fetchPostEditBase()).rejects.toThrow(/No post id/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a missing tag string is an empty one', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json({}));
    await expect(postsApi.fetchPostEditBase()).resolves.toEqual({
      tagString: '',
      hasEmbeddedNotes: null,
    });
  });
});
