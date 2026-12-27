/**
 * Unit tests for src/state/sanitized-html.ts — where the Embed preview
 * gets a body's sanitized HTML: the page's #notes articles, then a
 * queue of /notes/preview.json requests (Task 6.11).
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

import type {NoteId, NoteState} from '../src/types';
import type {SanitizedOutcome} from '../src/state/sanitized-html';

type Mod = typeof import('../src/state/sanitized-html');
type Csrf = typeof import('../src/api/csrf');

const id = (s: string) => s as NoteId;
const state = (text: string): NoteState => ({x: 1, y: 2, w: 30, h: 40, text});

interface Pending {
  state: NoteState;
  resolve: (html: string) => void;
  reject: (err: unknown) => void;
}

describe('state/sanitized-html', () => {
  let mod: Mod;
  let csrf: Csrf;
  let sent: Pending[];
  let results: Array<[NoteId, SanitizedOutcome]>;
  let pauses: number[];

  const answer = (i: number, html: string) => sent[i].resolve(html);
  const flush = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    sent = [];
    results = [];
    pauses = [];
    vi.resetModules();
    vi.doMock('../src/api/notes', () => ({
      apiPreviewNote: (s: NoteState) =>
        new Promise((resolve, reject) => {
          sent.push({
            state: s,
            resolve: html => resolve({sanitized_body: html}),
            reject,
          });
        }),
    }));
    csrf = await import('../src/api/csrf');
    mod = await import('../src/state/sanitized-html');
    mod.setSanitizedHtmlHooks({
      onResult: (noteId, outcome) => results.push([noteId, outcome]),
      onPaused: until => pauses.push(until),
    });
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.doUnmock('../src/api/notes');
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  describe('#notes articles', () => {
    const page = (articles: string) => {
      document.body.innerHTML = `<section id="notes">${articles}</section>`;
      mod.readArticles();
    };

    it('knows the HTML of every article body', () => {
      page(
        '<article data-id="1" data-body="&lt;b&gt;hi&lt;/b&gt;"><b>hi</b></article>' +
          '<article data-id="2" data-body="plain">plain</article>',
      );
      expect(mod.knownSanitizedHtml('<b>hi</b>')).toBe('<b>hi</b>');
      expect(mod.knownSanitizedHtml('plain')).toBe('plain');
      expect(mod.knownSanitizedHtml('other')).toBeNull();
    });

    it('two articles with one body: the first one keeps its HTML', () => {
      page(
        '<article data-id="1" data-body="same"><i>first</i></article>' +
          '<article data-id="2" data-body="same"><b>second</b></article>',
      );
      expect(mod.knownSanitizedHtml('same')).toBe('<i>first</i>');
    });

    it('matches a CRLF or CR body to the LF data-body the parser left', () => {
      page(
        '<article data-id="1" data-body="a&#13;&#10;b&#13;c">a\nb\nc</article>',
      );
      // The parser keeps a character reference's CR; a raw CRLF in the
      // markup would already be LF. Either way the comparison is on LF.
      expect(mod.knownSanitizedHtml('a\r\nb\rc')).toBe('a\nb\nc');
      expect(mod.knownSanitizedHtml('a\nb\nc')).toBe('a\nb\nc');
    });

    it('reads a raw CRLF in data-body as the parser does', () => {
      const html =
        '<section id="notes"><article data-id="1" data-body="x\r\ny">x\r\ny</article></section>';
      document.body.innerHTML = html;
      mod.readArticles();
      expect(mod.knownSanitizedHtml('x\r\ny')).not.toBeNull();
    });

    it('takes the content as HTML, like .html()', () => {
      page(
        '<article data-id="1" data-body="&lt;i&gt;x&lt;/i&gt; &amp;"><i>x</i> &amp;</article>',
      );
      expect(mod.knownSanitizedHtml('<i>x</i> &')).toBe('<i>x</i> &amp;');
    });

    it('skips articles without data-body and re-reads from scratch', () => {
      page('<article data-id="1">nothing</article>');
      expect(mod.knownSanitizedHtml('nothing')).toBeNull();
      page('<article data-id="2" data-body="b">B</article>');
      expect(mod.knownSanitizedHtml('b')).toBe('B');
      page('');
      expect(mod.knownSanitizedHtml('b')).toBeNull();
    });

    it('answers a known body at once, without a request', () => {
      page('<article data-id="1" data-body="hi">hi!</article>');
      mod.requestSanitizedHtml(id('temp-a'), state('hi'));
      expect(sent).toHaveLength(0);
      expect(results).toEqual([
        [id('temp-a'), {kind: 'html', body: 'hi', html: 'hi!'}],
      ]);
    });
  });

  describe('preview queue', () => {
    it('sends the whole note and reports the answer', async () => {
      mod.requestSanitizedHtml(id('5'), state('<b>x</b>'));
      expect(sent).toHaveLength(1);
      expect(sent[0].state).toEqual(state('<b>x</b>'));
      answer(0, '<b>x</b>');
      await flush();
      expect(results).toEqual([
        [id('5'), {kind: 'html', body: '<b>x</b>', html: '<b>x</b>'}],
      ]);
      expect(mod.knownSanitizedHtml('<b>x</b>')).toBe('<b>x</b>');
    });

    it('sends one at a time, at most one per 500 ms', async () => {
      mod.requestSanitizedHtml(id('1'), state('a'));
      mod.requestSanitizedHtml(id('2'), state('b'));
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(sent).toHaveLength(1); // first still open
      answer(0, 'A');
      await flush();
      expect(sent).toHaveLength(2); // 1000 ms since the first start
      answer(1, 'B');
      await flush();
      mod.requestSanitizedHtml(id('3'), state('c'));
      expect(sent).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(499);
      expect(sent).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent).toHaveLength(3);
    });

    it('keeps only the newest body of a queued note', async () => {
      mod.requestSanitizedHtml(id('1'), state('a'));
      mod.requestSanitizedHtml(id('2'), state('b1'));
      mod.requestSanitizedHtml(id('2'), state('b2'));
      answer(0, 'A');
      await vi.advanceTimersByTimeAsync(500);
      expect(sent.map(p => p.state.text)).toEqual(['a', 'b2']);
    });

    it('never asks for a body twice', async () => {
      mod.requestSanitizedHtml(id('1'), state('same'));
      answer(0, 'S');
      await flush();
      await vi.advanceTimersByTimeAsync(500);
      mod.requestSanitizedHtml(id('2'), state('same'));
      expect(sent).toHaveLength(1);
      expect(results[1]).toEqual([
        id('2'),
        {kind: 'html', body: 'same', html: 'S'},
      ]);
    });

    it('answers a queued body that another answer made known', async () => {
      mod.requestSanitizedHtml(id('1'), state('same'));
      mod.requestSanitizedHtml(id('2'), state('same'));
      answer(0, 'S');
      await vi.advanceTimersByTimeAsync(500);
      expect(sent).toHaveLength(1);
      expect(results.map(r => r[0])).toEqual([id('1'), id('2')]);
    });

    it('reports a failure without caching it', async () => {
      mod.requestSanitizedHtml(id('1'), state('bad'));
      sent[0].reject(new csrf.ApiError('Unprocessable', 'http', 422));
      await flush();
      expect(results[0][1].kind).toBe('failed');
      expect(mod.knownSanitizedHtml('bad')).toBeNull();
      await vi.advanceTimersByTimeAsync(500);
      mod.requestSanitizedHtml(id('1'), state('bad'));
      expect(sent).toHaveLength(2);
    });

    it('asks once more, 5 s after a failure that was no refusal', async () => {
      mod.requestSanitizedHtml(id('1'), state('slow'));
      sent[0].reject(new csrf.ApiError('Timed out', 'timeout', null));
      await flush();
      expect(results[0][1].kind).toBe('failed');
      await vi.advanceTimersByTimeAsync(4999);
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent).toHaveLength(2);
      expect(sent[1].state.text).toBe('slow');
      answer(1, '<b>ok</b>');
      await flush();
      expect(results[1]).toEqual([
        id('1'),
        {kind: 'html', body: 'slow', html: '<b>ok</b>'},
      ]);
    });

    it('retries a 5xx once and never a second time', async () => {
      mod.requestSanitizedHtml(id('1'), state('down'));
      sent[0].reject(new csrf.ApiError('Bad gateway', 'http', 502));
      await vi.advanceTimersByTimeAsync(5000);
      expect(sent).toHaveLength(2);
      sent[1].reject(new csrf.ApiError('Bad gateway', 'http', 502));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent).toHaveLength(2);
      expect(results.map(r => r[1].kind)).toEqual(['failed', 'failed']);
    });

    it('does not retry a refusal', async () => {
      mod.requestSanitizedHtml(id('1'), state('bad'));
      sent[0].reject(new csrf.ApiError('Unprocessable', 'http', 422));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent).toHaveLength(1);
    });

    it('drops the retry when the note is asked about again or cancelled', async () => {
      mod.requestSanitizedHtml(id('1'), state('one'));
      sent[0].reject(new csrf.ApiError('Offline', 'network', null));
      await flush();
      mod.requestSanitizedHtml(id('1'), state('two'));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent.map(s => s.state.text)).toEqual(['one', 'two']);
      answer(1, 'ok');
      await flush();

      mod.requestSanitizedHtml(id('2'), state('three'));
      await vi.advanceTimersByTimeAsync(600);
      sent[2].reject(new csrf.ApiError('Offline', 'network', null));
      await flush();
      mod.cancelSanitizedRequests();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent).toHaveLength(3);
    });

    it('does not retry an http error that came without a status', async () => {
      mod.requestSanitizedHtml(id('1'), state('odd'));
      sent[0].reject(new csrf.ApiError('Odd', 'http', null));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent).toHaveLength(1);
      expect(results[0][1].kind).toBe('failed');
    });

    it('a retry stopped by a 429 goes back as a retry: one more failure ends it', async () => {
      mod.requestSanitizedHtml(id('1'), state('flaky'));
      sent[0].reject(new csrf.ApiError('Offline', 'network', null));
      await vi.advanceTimersByTimeAsync(5000);
      expect(sent).toHaveLength(2);
      sent[1].reject(new csrf.ApiError('Too many', 'http', 429));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent).toHaveLength(3);
      sent[2].reject(new csrf.ApiError('Offline', 'network', null));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent).toHaveLength(3);
      expect(results.map(r => r[1].kind)).toEqual(['failed', 'failed']);
    });

    it('a 429 that answers after a cancel neither reports a pause nor queues', async () => {
      mod.requestSanitizedHtml(id('1'), state('gone'));
      mod.cancelSanitizedRequests();
      sent[0].reject(new csrf.ApiError('Too many', 'http', 429));
      await flush();
      expect(pauses).toEqual([]);
      // The pause holds a later request back; the canceled one is gone.
      mod.requestSanitizedHtml(id('2'), state('later'));
      await vi.advanceTimersByTimeAsync(59_999);
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(sent.map(p => p.state.text)).toEqual(['gone', 'later']);
    });

    it('cancel while the next request waits its turn: it never goes', async () => {
      mod.requestSanitizedHtml(id('1'), state('a'));
      mod.requestSanitizedHtml(id('2'), state('b'));
      answer(0, 'A');
      await flush();
      expect(sent).toHaveLength(1);
      mod.cancelSanitizedRequests();
      await vi.advanceTimersByTimeAsync(1000);
      expect(sent).toHaveLength(1);
      mod.requestSanitizedHtml(id('3'), state('c'));
      expect(sent).toHaveLength(2);
    });

    it('does not send a body over the length limit', () => {
      mod.requestSanitizedHtml(id('1'), state('x'.repeat(5001)));
      expect(sent).toHaveLength(0);
      expect(results[0][1].kind).toBe('failed');
    });

    it('stops for a minute on a 429, then goes on with the queue', async () => {
      mod.requestSanitizedHtml(id('1'), state('a'));
      mod.requestSanitizedHtml(id('2'), state('b'));
      sent[0].reject(new csrf.ApiError('Too many', 'http', 429));
      await flush();
      expect(pauses).toEqual([1_000_000 + 60_000]);
      expect(results).toEqual([]);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(sent).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      // 'b' was queued first; 'a' went back to the end.
      expect(sent.map(p => p.state.text)).toEqual(['a', 'b']);
      answer(1, 'B');
      await vi.advanceTimersByTimeAsync(500);
      expect(sent.map(p => p.state.text)).toEqual(['a', 'b', 'a']);
    });

    it('does not put back a 429 body the note has moved on from', async () => {
      mod.requestSanitizedHtml(id('1'), state('old'));
      mod.requestSanitizedHtml(id('1'), state('new'));
      sent[0].reject(new csrf.ApiError('Too many', 'http', 429));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sent.map(p => p.state.text)).toEqual(['old', 'new']);
    });

    it('cancel drops the queue and the open answer, which still fills the table', async () => {
      mod.requestSanitizedHtml(id('1'), state('a'));
      mod.requestSanitizedHtml(id('2'), state('b'));
      mod.cancelSanitizedRequests();
      answer(0, 'A');
      await vi.advanceTimersByTimeAsync(1000);
      expect(results).toEqual([]);
      expect(sent).toHaveLength(1);
      expect(mod.knownSanitizedHtml('a')).toBe('A');
    });

    it('keeps the 200 newest answers', async () => {
      for (let i = 0; i <= 200; i++) {
        mod.requestSanitizedHtml(id(String(i)), state(`b${i}`));
        answer(i, `H${i}`);
        await vi.advanceTimersByTimeAsync(500);
      }
      expect(mod.knownSanitizedHtml('b0')).toBeNull();
      expect(mod.knownSanitizedHtml('b1')).toBe('H1');
      expect(mod.knownSanitizedHtml('b200')).toBe('H200');
    });
  });
});
