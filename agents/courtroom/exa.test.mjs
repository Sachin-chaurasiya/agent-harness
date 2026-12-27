// What the web search promises, checked inside a real case but without reaching the real service.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holdCase, PAGE, point, search } from './court-for-tests.mjs';
import { exa } from './exa.mjs';

test('a failed search is news for the side, but a refused key ends the case', async () => {
  const answeringWith = status =>
    exa({ key: 'k', fetch: async () => new Response('{}', { status }) });
  const A = [[search], 'Done.', 'Done.'];

  const serviceDown = await holdCase({ A, search: answeringWith(500) });
  assert.equal(serviceDown.outcome, 'no evidence');

  const keyRefused = await holdCase({ A, search: answeringWith(401) });
  assert.equal(keyRefused.outcome, 'failed');
  assert.match(keyRefused.reason, /Exa key was not accepted/);
});

test('the model reads short passages while the full page stays with the referee', async () => {
  const goodResult = {
    url: 'https://example.com/a',
    title: null,
    publishedDate: '2026-01-02T00:00:00Z',
    highlights: ['We tried it.'],
    text: PAGE.text,
  };
  const dangerousResult = { url: 'javascript:alert(1)', text: 'x' };
  let sentToExa;
  const pretendFetch = async (url, options) => {
    sentToExa = JSON.parse(options.body);
    return Response.json({ results: [goodResult, dangerousResult] });
  };
  const searchWithGoal = ['search', { query: 'teams', objective: 'first-hand accounts' }];

  const { models, eventsOf } = await holdCase({
    A: [[searchWithGoal], [point()], 'Done.', 'Done.'],
    search: exa({ key: 'k', fetch: pretendFetch }),
  });

  assert.equal(sentToExa.query, 'teams');
  assert.equal(sentToExa.objective, 'first-hand accounts');

  const [searchResult] = models.A.requests[1].messages.at(-1).content;
  assert.deepEqual(JSON.parse(searchResult.content).pages, [
    {
      page: 1,
      url: 'https://example.com/a',
      title: 'https://example.com/a',
      published: '2026-01-02',
      passages: ['We tried it.'],
    },
  ]);
  // The quote is only in the full text, so accepting it shows that the referee has that text.
  assert.equal(eventsOf('accepted').length, 1);
});
