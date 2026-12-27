import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redact, withView } from './view.mjs';

const key = ['sk', 'made-up-value-000000'].join('-');
const show = (text, limit) => withView({ run: () => text }, limit).run({});

test('hides keys and passwords, and leaves ordinary words alone', () => {
  assert.deepEqual(redact(`a ${key} b`), { text: 'a [hidden] b', found: 1 });
  assert.equal(redact('password: hunter2').text, 'password: [hidden]');
  assert.equal(redact(`api_key = ${key}`).found, 1);
  assert.equal(redact('Use the keyboard to reset your password.').found, 0);
});

test('a key that crosses the cut does not leak in part, wherever the cut falls', async () => {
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

test('hides the everyday ways to write a password', () => {
  for (const line of ['{"password": "hunter2"}', 'DB_PASSWORD=hunter2', 'AWS_SECRET_ACCESS_KEY=hunter2', "api-key: 'hunter2'", 'GITHUB_TOKEN = hunter2'])
    assert.ok(!redact(line).text.includes('hunter2'), line);
});

test('hides secrets in error messages too', async () => {
  const tool = withView({ run: () => { throw Error('Bad line: password = hunter2'); } });
  await assert.rejects(tool.run({}), { message: 'Bad line: password = [hidden]' });
});
