// What the view promises: no secret it knows gets through, and the model is told what is missing.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redact, withView } from './view.mjs';

// Joined here so that no secret scanner mistakes it for a real key.
const key = ['sk', 'made-up-value-000000'].join('-');

// What the model would see of a tool that returns this text.
const show = (text, limit) => withView({ run: () => text }, limit).run({});

test('hides keys and passwords, and leaves ordinary words alone', () => {
  assert.deepEqual(redact(`a ${key} b`), { text: 'a [hidden] b', found: 1 });
  assert.equal(redact('password: hunter2').text, 'password: [hidden]');
  assert.equal(redact(`api_key = ${key}`).found, 1);
  assert.equal(redact('Use the keyboard to reset your password.').found, 0);
});

test('a key that crosses the cut does not leak in part, wherever the cut falls', async () => {
  // The text is shorter than 40 characters, so this cuts it in every possible place.
  for (let limit = 1; limit < 40; limit++) {
    const { text } = await show(`port 80 ${key} end`, limit);

    assert.ok(!text.includes('sk-'), `leaked at ${limit}: ${text}`);
  }
});

test('says when something was hidden or cut, and says nothing when it was not', async () => {
  assert.deepEqual(await show('short'), { text: 'short' });

  const { cut, hidden } = await show(`${key} ${'x'.repeat(50)}`, 20);

  assert.match(cut, /first 20/);
  assert.match(hidden, /^1 /);
});

test('shows what is in a list or an object, without its secrets', async () => {
  const { text } = await show({ moved: ['a.txt'], password: 'hunter2' });

  assert.equal(text, '{"moved":["a.txt"],"password":"[hidden]"}');
});

test('hides the everyday ways to write a password', () => {
  const lines = [
    '{"password": "hunter2"}',
    'DB_PASSWORD=hunter2',
    'AWS_SECRET_ACCESS_KEY=hunter2',
    "api-key: 'hunter2'",
    'GITHUB_TOKEN = hunter2',
  ];

  for (const line of lines) assert.ok(!redact(line).text.includes('hunter2'), line);
});

test('hides secrets in error messages too', async () => {
  const tool = withView({
    run: () => {
      throw Error('Bad line: password = hunter2');
    },
  });

  await assert.rejects(tool.run({}), { message: 'Bad line: password = [hidden]' });
});
