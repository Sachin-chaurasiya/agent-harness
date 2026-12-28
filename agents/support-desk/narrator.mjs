// Shows a conversation in the terminal, one event at a time.

import { stripVTControlCharacters, styleText } from 'node:util';
import { dollars } from './money-and-dates.mjs';

// Customers and models write some of this text. Hidden characters in it could otherwise move the
// cursor or rewrite what is already on the screen, such as a receipt.
export const clean = text =>
  stripVTControlCharacters(String(text)).replace(/[\p{Cc}\p{Cf}]+/gu, ' ');

export const say = (line = '', style = 'reset') => console.log(styleText(style, line));

const TELL = {
  customer: ({ text }) => say(`\nCustomer  ${clean(text)}`, 'bold'),
  agent: ({ text }) => say(`Agent     ${clean(text)}`),
  shop: ({ text }) => say(`Shop      ${clean(text)}`),
  problem: ({ reason }) => say(`Problem   ${clean(reason)}`, 'red'),

  // Set apart from what the agent says, because only this is proof.
  receipt: ({ price, name, item }) =>
    say(`Receipt   ${dollars(price)} paid back for ${name} (${item})`, 'green'),

  tool({ name, input, status, error }) {
    const call = [name, ...Object.values(input).map(value => clean(value))].join(' | ');
    if (status === 'done') say(`  ok      ${call}`, 'dim');
    if (status === 'failed') {
      say(`  no      ${call}`, 'yellow');
      say(`          ${clean(error)}`, 'yellow');
    }
  },
};

// Some events, such as the context, are not told but can be asked for. See run.mjs.
export const tell = event => TELL[event.type]?.(event);
