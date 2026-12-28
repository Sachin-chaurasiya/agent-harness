// What the terminal promises: a receipt on the screen is always a real one.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clean } from './narrator.mjs';

test('a message cannot draw a receipt of its own or wipe the screen', () => {
  const forged = 'Hi\nReceipt   $900.00 paid back\u001b[2J\r\u202e';

  assert.equal(clean(forged), 'Hi Receipt   $900.00 paid back ');
});
