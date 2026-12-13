/**
 * Unit tests for src/api/posts.ts — post metadata, the Confirm
 * popover's base values and the post update (tags, embedded flag).
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

type PostsApi = typeof import('../src/api/posts');
type PostEmbed = typeof import('../src/state/post-embed');

describe('api/posts', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let api: PostsApi;
  let embed: PostEmbed;

  const respond = (body: unknown) =>
    fetchMock.mockImplementationOnce(async () => Response.json(body));
  const lastCall = () =>
    fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [
      string,
      RequestInit,
    ];
  const sentBody = () => JSON.parse(String(lastCall()[1].body));

  beforeEach(async () => {
    window.history.pushState(null, '', '/posts/123');
    fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal('fetch', fetchMock);
    // Fresh module state (cached dimensions, flag) for every test.
    vi.resetModules();
    api = await import('../src/api/posts');
    embed = await import('../src/state/post-embed');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('fetchPostMeta', () => {
    it('reads the dimensions and the embedded flag in one GET', async () => {
      respond({image_width: 1000, image_height: 800, bit_flags: 1});
      await expect(api.fetchPostMeta()).resolves.toEqual({
        width: 1000,
        height: 800,
      });
      expect(lastCall()[0]).toBe(
        '/posts/123.json?only=image_width,image_height,bit_flags',
      );
      expect(embed.getServerEmbedded()).toBe(true);
    });

    it('reads bit 0 only', async () => {
      respond({image_width: 10, image_height: 10, bit_flags: 6});
      await api.fetchPostMeta();
      expect(embed.getServerEmbedded()).toBe(false);
    });

    it('leaves the flag unknown when bit_flags is missing or malformed', async () => {
      for (const bitFlags of [undefined, null, -1, 1.5, 'x', {}, true]) {
        vi.resetModules();
        api = await import('../src/api/posts');
        embed = await import('../src/state/post-embed');
        respond({image_width: 10, image_height: 10, bit_flags: bitFlags});
        await api.fetchPostMeta();
        expect(embed.getServerEmbedded(), String(bitFlags)).toBeNull();
      }
    });

    it('accepts bit_flags as a numeric string', async () => {
      respond({image_width: 10, image_height: 10, bit_flags: '1'});
      await api.fetchPostMeta();
      expect(embed.getServerEmbedded()).toBe(true);
    });
  });

  describe('fetchPostEditBase', () => {
    it('reads the live tag string and flag, uncached', async () => {
      respond({tag_string: '1girl solo', bit_flags: 0});
      await expect(api.fetchPostEditBase()).resolves.toEqual({
        tagString: '1girl solo',
        hasEmbeddedNotes: false,
      });
      expect(lastCall()[0]).toBe('/posts/123.json?only=tag_string,bit_flags');
      expect(embed.getServerEmbedded()).toBe(false);

      respond({tag_string: '1girl', bit_flags: 1});
      await expect(api.fetchPostEditBase()).resolves.toEqual({
        tagString: '1girl',
        hasEmbeddedNotes: true,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(embed.getServerEmbedded()).toBe(true);
    });

    it('reports an unknown flag as null and keeps the last known one', async () => {
      embed.setServerEmbedded(true);
      respond({tag_string: ''});
      await expect(api.fetchPostEditBase()).resolves.toEqual({
        tagString: '',
        hasEmbeddedNotes: null,
      });
      expect(embed.getServerEmbedded()).toBe(true);
    });
  });

  describe('apiUpdatePost', () => {
    const tags = {
      tagsToAdd: ['translated'],
      tagsToRemove: ['translation_request'],
      baseTagString: '1girl translation_request solo',
    };

    it('sends the tags with old_tag_string so Danbooru merges them (Task 4.4)', async () => {
      await api.apiUpdatePost({tags});
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = lastCall();
      expect(url).toBe('/posts/123.json');
      expect(init.method).toBe('PUT');
      expect(sentBody()).toEqual({
        post: {
          old_tag_string: '1girl translation_request solo',
          tag_string: '1girl solo translated',
        },
      });
      expect(embed.getServerEmbedded()).toBeNull();
    });

    it('sends the flag alone without touching the tags', async () => {
      respond({id: 123, bit_flags: 1});
      await api.apiUpdatePost({hasEmbeddedNotes: true});
      expect(sentBody()).toEqual({post: {has_embedded_notes: true}});
      expect(embed.getServerEmbedded()).toBe(true);
    });

    it('sends tags and flag in one PUT', async () => {
      respond({id: 123, bit_flags: 0});
      await api.apiUpdatePost({tags, hasEmbeddedNotes: false});
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sentBody()).toEqual({
        post: {
          old_tag_string: '1girl translation_request solo',
          tag_string: '1girl solo translated',
          has_embedded_notes: false,
        },
      });
      expect(embed.getServerEmbedded()).toBe(false);
    });

    it('trusts the stored flag the response reports', async () => {
      respond({id: 123, bit_flags: 0});
      await api.apiUpdatePost({hasEmbeddedNotes: true});
      expect(embed.getServerEmbedded()).toBe(false);
    });

    it('falls back to the sent flag when the response has none', async () => {
      fetchMock.mockImplementationOnce(
        async () => new Response(null, {status: 204}),
      );
      await api.apiUpdatePost({hasEmbeddedNotes: true});
      expect(embed.getServerEmbedded()).toBe(true);
    });

    it('leaves the flag as it was when the PUT fails', async () => {
      embed.setServerEmbedded(false);
      fetchMock.mockImplementationOnce(async () =>
        Response.json({message: 'Access denied'}, {status: 403}),
      );
      await expect(
        api.apiUpdatePost({hasEmbeddedNotes: true}),
      ).rejects.toMatchObject({kind: 'http', status: 403});
      expect(embed.getServerEmbedded()).toBe(false);
    });

    it('refuses to send an empty update', async () => {
      await expect(api.apiUpdatePost({})).rejects.toThrow('Nothing to update');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});

describe('state/post-embed', () => {
  beforeEach(() => vi.resetModules());

  it('starts unknown, untouched and in the note view', async () => {
    const embed = await import('../src/state/post-embed');
    expect(embed.getServerEmbedded()).toBeNull();
    expect(embed.getEmbedSwitch()).toBeNull();
    expect(embed.getView()).toBe('note');
  });

  it('keeps what it is given', async () => {
    const embed = await import('../src/state/post-embed');
    embed.setServerEmbedded(true);
    embed.setEmbedSwitch(false);
    embed.setView('embed');
    expect(embed.getServerEmbedded()).toBe(true);
    expect(embed.getEmbedSwitch()).toBe(false);
    expect(embed.getView()).toBe('embed');
    embed.setEmbedSwitch(null);
    expect(embed.getEmbedSwitch()).toBeNull();
  });
});
