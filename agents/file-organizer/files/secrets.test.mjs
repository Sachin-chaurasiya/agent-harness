// Which keys are found, and which ordinary text is left alone. All keys here are made up.

import assert from 'node:assert/strict';
import test from 'node:test';
import { KEYS } from '../testing.mjs';
import { redactKeys } from './secrets.mjs';

test('a file full of half-written secrets is checked quickly', () => {
  const text = 'secret='.repeat(30_000);

  const started = Date.now();
  redactKeys(text);
  const took = Date.now() - started;

  assert.ok(took < 1000, `took ${took} ms`);
});

test('redacts every known key and assigned secrets, and leaves ordinary text alone', () => {
  for (const [name, key] of Object.entries(KEYS)) {
    const { text, count } = redactKeys(`before ${key} middle ${key} after`);
    assert.equal(count, 2, name);
    assert.equal(text, 'before [REDACTED] middle [REDACTED] after', name);
  }

  const value = 'zZ9' + 'x7'.repeat(12);
  const linesWithSecret = [
    `API_KEY=${value}`,
    `"apiKey": "${value}"`,
    `my api key is ${value}`,
    `AWS_SECRET_ACCESS_KEY = ${value}`,
    `Authorization: Bearer ${value}`,
  ];
  for (const line of linesWithSecret) {
    const { text, count } = redactKeys(line);
    assert.equal(count, 1, line);
    assert.ok(!text.includes(value), line);
  }

  // A private key counts even if its last line is missing.
  const privateKey = '-----BEGIN RSA ' + 'PRIVATE KEY-----\nabc\n';
  const lastLine = '-----END RSA ' + 'PRIVATE KEY-----';
  assert.equal(redactKeys(privateKey + lastLine).text, '[REDACTED]');
  assert.equal(redactKeys(privateKey).text, '[REDACTED]');

  const ordinaryLines = [
    'risk-management-framework-for-2026-planning',
    'apiKey: process.env.ANTHROPIC_API_KEY',
    'API_KEY=your-api-key-goes-here',
    'The secret is to whisk the eggs well',
    'Flight XX117, ref TEST01',
  ];
  for (const line of ordinaryLines) assert.deepEqual(redactKeys(line), { text: line, count: 0 });
});
