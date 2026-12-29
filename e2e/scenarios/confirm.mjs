// Confirm pipeline scenarios (Tasks 1.3, 1.4, 1.6).
import assert from 'node:assert/strict';
import {
  center,
  createConfirmedNote,
  enterActive,
  goHidden,
  gotoPost,
  submitConfirmPopover,
  tapArcConfirm,
  touchDrag,
  withPage,
} from '../lib.mjs';

/**
 * Mock where the first POST is stored but its response is lost, and the
 * notes GET can be switched off to make the follow-up check fail.
 */
function lostPostServer() {
  let count = 0;
  const stored = [];
  const st = {getOk: true};
  return {
    st,
    stored,
    api: {
      'GET /notes.json': route =>
        st.getOk
          ? route.fulfill({json: stored})
          : route.abort('connectionreset'),
      'POST /notes.json': async (route, req) => {
        count++;
        const n = JSON.parse(req.postData()).note;
        const saved = {
          id: 9000 + count,
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.height,
          body: n.body,
        };
        stored.push(saved);
        if (count === 1) {
          return route.abort('connectionreset');
        }
        return route.fulfill({status: 201, json: saved});
      },
    },
  };
}

/** Commit a box, Confirm with the lost POST + failed check, then Cancel. */
async function failThenCancel(page, server) {
  await gotoPost(page);
  await enterActive(page);
  await createConfirmedNote(page, 'dup?');
  server.st.getOk = false;
  await tapArcConfirm(page);
  await submitConfirmPopover(page);
  await page.waitForSelector('#dmna-error-modal.show', {timeout: 4000});
  await page.locator('.dmna-error-modal-btn[data-action="cancel"]').tap();
  await page.waitForTimeout(300);
  server.st.getOk = true;
}

const posts = log =>
  log.filter(l => l.method === 'POST' && l.path === '/notes.json');

export default [
  {
    name: 'hanging-request',
    task: '1.3',
    title: 'A request that never answers times out into the error modal',
    run: () =>
      withPage(
        {
          api: {
            'POST /notes.json': async () => {
              /* never respond */
            },
          },
        },
        async ({page}) => {
          await page.clock.install();
          await gotoPost(page);
          await enterActive(page);
          await createConfirmedNote(page, 'hang');
          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-sending'),
          );
          await page.clock.fastForward('00:25');
          const modal = await page
            .waitForSelector('#dmna-error-modal.show', {timeout: 3000})
            .then(() => true)
            .catch(() => false);
          assert.equal(modal, true, 'error modal after the timeout');
          const locked = await page.evaluate(() =>
            document.body.classList.contains('dmna-sending'),
          );
          assert.equal(locked, false, 'body.dmna-sending after the timeout');
        },
      ),
  },
  {
    name: 'lost-response',
    task: '1.4',
    title:
      'A POST stored server-side but whose response was lost is not resent',
    run: () => {
      let count = 0;
      const stored = [];
      return withPage(
        {
          api: {
            'GET /notes.json': route => route.fulfill({json: stored}),
            'POST /notes.json': async (route, req) => {
              count++;
              const n = JSON.parse(req.postData()).note;
              const saved = {
                id: 9000 + count,
                x: n.x,
                y: n.y,
                width: n.width,
                height: n.height,
                body: n.body,
              };
              stored.push(saved);
              if (count === 1) {
                return route.abort('connectionreset');
              }
              return route.fulfill({status: 201, json: saved});
            },
          },
        },
        async ({page, log}) => {
          await gotoPost(page);
          await enterActive(page);
          await createConfirmedNote(page, 'dup?');
          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          const modal = await page
            .waitForSelector('#dmna-error-modal.show', {timeout: 2500})
            .then(() => true)
            .catch(() => false);
          assert.equal(modal, false, 'error modal for a POST the server has');
          assert.equal(posts(log).length, 1, 'POST requests for one note');
        },
      );
    },
  },
  {
    name: 'unverified-cancel',
    task: '1.4',
    title: 'Cancel, then Confirm again: an unverified POST is not re-sent',
    run: () => {
      let count = 0;
      const stored = [];
      let getOk = true;
      return withPage(
        {
          api: {
            'GET /notes.json': route =>
              getOk
                ? route.fulfill({json: stored})
                : route.abort('connectionreset'),
            'POST /notes.json': async (route, req) => {
              count++;
              const n = JSON.parse(req.postData()).note;
              const saved = {
                id: 9000 + count,
                x: n.x,
                y: n.y,
                width: n.width,
                height: n.height,
                body: n.body,
              };
              stored.push(saved);
              if (count === 1) {
                return route.abort('connectionreset');
              }
              return route.fulfill({status: 201, json: saved});
            },
          },
        },
        async ({page, log}) => {
          await gotoPost(page);
          await enterActive(page);
          await createConfirmedNote(page, 'dup?');
          getOk = false;
          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          await page.waitForSelector('#dmna-error-modal.show', {timeout: 4000});
          await page
            .locator('.dmna-error-modal-btn[data-action="cancel"]')
            .tap();
          await page.waitForTimeout(300);
          getOk = true;
          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          await page.waitForTimeout(1500);
          assert.equal(posts(log).length, 1, 'POST requests for one note');
          assert.equal(stored.length, 1, 'notes stored server-side');
        },
      );
    },
  },
  {
    name: 'late-commit',
    task: '1.4',
    title: 'A timed-out POST the server stores late is found on Retry',
    run: () => {
      let count = 0;
      const stored = [];
      let late = null;
      return withPage(
        {
          api: {
            'GET /notes.json': route => route.fulfill({json: stored}),
            'POST /notes.json': async (route, req) => {
              count++;
              const n = JSON.parse(req.postData()).note;
              const saved = {
                id: 9000 + count,
                x: n.x,
                y: n.y,
                width: n.width,
                height: n.height,
                body: n.body,
              };
              if (count === 1) {
                late = saved; // never answered; stored after the check
                return;
              }
              stored.push(saved);
              return route.fulfill({status: 201, json: saved});
            },
          },
        },
        async ({page, log}) => {
          await page.clock.install();
          await gotoPost(page);
          await enterActive(page);
          await createConfirmedNote(page, 'slow');
          await tapArcConfirm(page);
          await submitConfirmPopover(page);
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-sending'),
          );
          await page.clock.fastForward('00:25');
          await page.waitForSelector('#dmna-error-modal.show', {timeout: 4000});
          stored.push(late);
          await page
            .locator('.dmna-error-modal-btn[data-action="retry"]')
            .tap();
          await page.clock.fastForward('00:02');
          await page.waitForTimeout(800);
          assert.equal(posts(log).length, 1, 'POST requests for one note');
        },
      );
    },
  },
  {
    name: 'restore-after-lost-post',
    task: '1.4',
    title: 'A restored draft does not re-POST a note the server already stored',
    run: () => {
      const server = lostPostServer();
      return withPage({api: server.api}, async ({page, context, log}) => {
        await failThenCancel(page, server);
        await goHidden(page);
        // OS kill: the old tab never unloads; a new one opens the post.
        const next = await context.newPage();
        await gotoPost(next);
        await next.waitForSelector('#dmna-toast.show.has-actions');
        await next.locator('#dmna-toast .dmna-toast-btn.is-primary').tap();
        await next.waitForTimeout(800);
        await tapArcConfirm(next);
        await next
          .waitForSelector('#dmna-tag-popover.show', {timeout: 2000})
          .then(() => submitConfirmPopover(next))
          .catch(() => {});
        await next.waitForTimeout(1500);
        assert.equal(posts(log).length, 1, 'POST requests for one note');
        assert.equal(server.stored.length, 1, 'notes stored server-side');
      });
    },
  },
  {
    name: 'edit-after-lost-post',
    task: '1.4',
    title: 'Editing an unverified note sends the edit as a PUT, not a new POST',
    run: () => {
      const server = lostPostServer();
      return withPage({api: server.api}, async ({page, log}) => {
        await failThenCancel(page, server);
        const c = await center(page, '.dmna-note-box');
        await page.touchscreen.tap(c.x, c.y);
        await page.waitForSelector('#dmna-popover.show');
        await page.locator('#dmna-popover-input').fill('dup? fixed typo');
        await page.locator('.dmna-popover-btn[data-action="confirm"]').tap();
        await page.waitForTimeout(300);
        await tapArcConfirm(page);
        await submitConfirmPopover(page);
        await page.waitForTimeout(1500);
        assert.equal(posts(log).length, 1, 'POST requests for one note');
        const puts = log.filter(
          l => l.method === 'PUT' && l.path === '/notes/9001.json',
        );
        assert.equal(puts.length, 1, 'PUT of the edit to the stored note');
        assert.equal(JSON.parse(puts[0].body).note.body, 'dup? fixed typo');
      });
    },
  },
  {
    name: 'focus-switch',
    task: '1.6',
    title: 'Switching boxes keeps typed text of an un-committed new box',
    run: async () => {
      await withPage({}, async ({page, log}) => {
        await gotoPost(page);
        await enterActive(page);
        await createConfirmedNote(page, 'B committed', {x: 100, y: 200});
        await page.touchscreen.tap(300, 500);
        await page.waitForSelector('#dmna-popover.show');
        await page.locator('#dmna-popover-input').fill('A typed, no commit');
        await page.touchscreen.tap(100, 200);
        await page.waitForTimeout(300);
        await page.locator('.dmna-popover-btn[data-action="cancel"]').tap();
        await page.waitForTimeout(200);
        await tapArcConfirm(page);
        await submitConfirmPopover(page);
        await page.waitForTimeout(600);
        const bodies = posts(log)
          .map(l => JSON.parse(l.body).note.body)
          .sort();
        assert.deepEqual(
          bodies,
          ['A typed, no commit', 'B committed'],
          'POSTed bodies',
        );
      });
      await withPage({}, async ({page}) => {
        await gotoPost(page);
        await enterActive(page);
        await createConfirmedNote(page, 'B committed', {x: 100, y: 200});
        await page.touchscreen.tap(300, 500);
        await page.waitForSelector('#dmna-popover.show');
        const b = await center(page, '.dmna-note-box:not(.is-active)');
        await page.touchscreen.tap(b.x, b.y);
        await page.waitForTimeout(300);
        assert.equal(
          await page.locator('.dmna-note-box').count(),
          1,
          'empty new box removed on switch',
        );
      });
    },
  },
  {
    name: 'open-tags-are-closed',
    task: '7.67',
    title:
      'Confirm closes tags left open or closed in the wrong order in notes whose text changed, says how many, and leaves an old note that only moved alone',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 71, x: 1100, y: 1800, width: 500, height: 300, body: '<b>Old'},
          ],
        },
        async ({page, errors, log}) => {
          await gotoPost(page);
          await enterActive(page);
          const old = '.dmna-note-box[data-note-id="71"]';
          await page.waitForSelector(old);
          await createConfirmedNote(page, "<b style='color:red'>One & two");
          await createConfirmedNote(page, '<b><i>Bold</b> slanted</i> x', {
            x: 200,
            y: 420,
          });
          const box = await center(page, old);
          await page.touchscreen.tap(box.x, box.y);
          await page.waitForSelector('#dmna-popover.show');
          await touchDrag(page, box, {x: -30, y: 0});
          await page.locator('.dmna-popover-btn[data-action="confirm"]').tap();

          await tapArcConfirm(page);
          await page.waitForSelector('#dmna-tag-popover.show');
          const summary = await page
            .locator('.dmna-tag-popover-summary')
            .innerText();
          assert.match(summary, /New\s*2 · Moved\s*1\s+Tags closed: 2 notes/);
          await submitConfirmPopover(page);
          await page.waitForFunction(() =>
            document.body.classList.contains('dmna-send-success'),
          );
          const bodies = method =>
            log
              .filter(l => l.method === method && l.path.startsWith('/notes'))
              .map(l => JSON.parse(l.body).note.body);
          assert.deepEqual(bodies('POST'), [
            "<b style='color:red'>One & two</b>",
            '<b><i>Bold</i></b><i> slanted</i> x',
          ]);
          assert.deepEqual(bodies('PUT'), ['<b>Old']);
          assert.deepEqual(errors, []);
        },
      ),
  },
  {
    name: 'confirm-waits-for-tags',
    task: '7.15',
    title:
      'While Confirm waits for the post’s tags, a tap on a note or on the image does nothing; the summary then comes up and Cancel leaves the notes as they were',
    run: () =>
      withPage(
        {
          serverNotes: [
            {id: 71, x: 1100, y: 1800, width: 500, height: 300, body: 'Old'},
          ],
          hold: ['GET /posts/123.json?only=tag_string'],
        },
        async ({page, errors, log, release, waitHeld}) => {
          await gotoPost(page);
          await enterActive(page);
          await page.waitForSelector('.dmna-note-box[data-note-id="71"]');
          await createConfirmedNote(page, 'New one');
          await tapArcConfirm(page);
          await waitHeld('GET /posts/123.json?only=tag_string');

          const box = await center(page, '.dmna-note-box[data-note-id="71"]');
          await page.touchscreen.tap(box.x, box.y);
          await page.waitForTimeout(300);
          const img = await page.locator('#image').boundingBox();
          await page.touchscreen.tap(
            img.x + img.width * 0.8,
            img.y + img.height * 0.15,
          );
          await page.waitForTimeout(300);
          assert.equal(
            await page.isVisible('#dmna-popover.show'),
            false,
            'no note opened behind the wait',
          );
          assert.equal(await page.locator('.dmna-note-box').count(), 2);

          release();
          await page.waitForSelector('#dmna-tag-popover.show');
          assert.match(
            await page.locator('.dmna-tag-popover-summary').innerText(),
            /New\s*1/,
          );
          await page.locator('#dmna-tag-popover [data-action="cancel"]').tap();
          await page.waitForSelector('#dmna-tag-popover:not(.show)', {
            state: 'attached',
          });
          assert.equal(await page.locator('.dmna-note-box').count(), 2);
          assert.equal(
            log.filter(l => l.method !== 'GET').length,
            0,
            'nothing sent',
          );
          // The selection lock ends with the flow.
          await page.touchscreen.tap(box.x, box.y);
          await page.waitForSelector('#dmna-popover.show');
          assert.deepEqual(errors, []);
        },
      ),
  },
];
