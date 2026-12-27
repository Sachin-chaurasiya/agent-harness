// A card with one accepted point: the quote, the text around it, and a link to the page.

import { element } from './page.js';
import { nameOf } from './state.js';

export function pointCard(point, { title }) {
  const side = point.id[0];
  return element(
    'li',
    { className: `card ${side.toLowerCase()}` },
    element(
      'h3',
      {},
      // People who can't see the color of the card hear whose point it is.
      element('span', { className: 'hush' }, `${nameOf(side)}: `),
      element('span', { className: 'id' }, point.id),
      ' ',
      title,
    ),
    element('blockquote', {}, `“${point.quote}”`),
    element(
      'details',
      {},
      element('summary', {}, 'See it on the page'),
      quoteInContext(point),
      sourceLine(point),
    ),
  );
}

function quoteInContext({ quote, context }) {
  const start = context.indexOf(quote);
  const textBefore = context.slice(0, start);
  const textAfter = context.slice(start + quote.length);
  return element('p', {}, '... ', textBefore, element('mark', {}, quote), textAfter, ' ...');
}

function sourceLine({ url, quote, title, published }) {
  const link = element(
    'a',
    { href: linkToQuote(url, quote), target: '_blank', rel: 'noopener noreferrer' },
    title,
  );
  return element('p', {}, link, published && ` (${published})`);
}

// Longer quotes are named by their first and last words, which keeps the link short.
const LONGEST_FULL_QUOTE = 10;
const WORDS_AT_EACH_END = 5;

// Asks the browser to jump to the quote on the real page, where it knows how. This is called a text
// fragment: https://developer.mozilla.org/docs/Web/URI/Reference/Fragment/Text_fragments
function linkToQuote(url, quote) {
  const words = quote.split(' ');
  let target = encodeWords(words);
  if (words.length > LONGEST_FULL_QUOTE) {
    const start = encodeWords(words.slice(0, WORDS_AT_EACH_END));
    const end = encodeWords(words.slice(-WORDS_AT_EACH_END));
    target = `${start},${end}`;
  }
  const hash = url.includes('#') ? '' : '#';
  return `${url}${hash}:~:text=${target}`;
}

// A dash has a meaning of its own in these links, and encodeURIComponent leaves it as it is.
function encodeWords(words) {
  return encodeURIComponent(words.join(' ')).replaceAll('-', '%2D');
}
