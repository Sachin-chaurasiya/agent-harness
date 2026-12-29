// Which keys are found, and which ordinary text is left alone. All keys here are made up.

import assert from 'node:assert/strict';
import test from 'node:test';
import { KEYS } from '../testing.mjs';
import { redactKeys } from './secrets.mjs';

test('a file full of half-written secrets is checked quickly', () => {
  for (const beginning of ['secret=', 'password=', '-eyJabcdefgh', 'a.b://c:']) {
    const text = beginning.repeat(30_000);

    const started = Date.now();
    redactKeys(text);
    const took = Date.now() - started;

    assert.ok(took < 1000, `${beginning} took ${took} ms`);
  }
});

test('blacks out a whole password, also a short one with signs in it', () => {
  const passwords = {
    'password: S3cretPw!9': 'password: [REDACTED]',
    'DB_PASSWORD=Sommer2026!': 'DB_PASSWORD=[REDACTED]',
    '{"password": "Tr0ub4dor&3"}': '{"password": "[REDACTED]"}',
    'password=abcdefgh12345678!the-rest': 'password=[REDACTED]',
    'postgres://admin:S3cr3t@db.example.com/prod':
      'postgres://admin:[REDACTED]@db.example.com/prod',
  };

  for (const [line, expected] of Object.entries(passwords)) {
    assert.deepEqual(redactKeys(line), { text: expected, count: 1 });
  }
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
    'password: your-password-here',
    'Password: at least 8 characters',
    'postgres://user:password@localhost',
    'See http://localhost:4173/a@b',
  ];
  for (const line of ordinaryLines) assert.deepEqual(redactKeys(line), { text: line, count: 0 });
});
