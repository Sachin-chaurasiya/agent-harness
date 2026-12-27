// The referee. No AI here: a quote counts only if it is on the page, word for word.
const WORDS = { least: 6, most: 60 };
const AROUND = 300;

// Pages and models write the same words with different spaces, quote marks and formatting signs. Only those are evened out.
const even = text => String(text).normalize('NFKC')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s*(?:#+|>+)\s/gm, ' ')
  .replace(/\*\*|__|`|(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, '')
  .replace(/[‘’‛]/g, "'").replace(/[“”„]/g, '"').replace(/[‐-―−]/g, '-')
  .replace(/\s+/g, ' ').trim();

// "able to scale" must not be found inside "unable to scale", nor "5 percent" inside "1.5 percent".
const cutsAWord = (page, start, end) =>
  /[\p{L}\p{N}]{2}$|\d[.,]\d$/u.test(page.slice(Math.max(0, start - 2), start + 1))
  || /^[\p{L}\p{N}]{2}|^\d[.,]\d/u.test(page.slice(end - 1, end + 2));

export function checkQuote(quote, pageText) {
  const wanted = even(quote).replace(/^[\s."']+|[\s"']+$|\s*\.{3}["']?$/g, '');
  const words = wanted.split(' ').filter(Boolean).length;
  if (words < WORDS.least || words > WORDS.most) throw Error(`A quote needs ${WORDS.least} to ${WORDS.most} words. This one has ${words}.`);

  const page = even(pageText);
  const [haystack, needle] = [page.toLowerCase(), wanted.toLowerCase()];
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    if (cutsAWord(page, at, end)) continue;
    // What counts is the page's own text, not the model's copy of it.
    return { quote: page.slice(at, end), context: page.slice(Math.max(0, at - AROUND), end + AROUND) };
  }
  throw Error(needle.includes('...') ? 'The quote joins separate parts of the page. Use one unbroken stretch.' : 'These words are not on the page.');
}

export function checkRuling({ winner, reasons = [], ...ruling }, evidence) {
  if (!['A', 'B', 'unclear'].includes(winner)) throw Error('The winner must be A, B or unclear.');
  if (!Array.isArray(reasons) || (winner !== 'unclear' && !reasons.length)) throw Error('A ruling needs at least one reason.');
  for (const { point } of reasons) if (!evidence.some(({ id }) => id === point)) throw Error(`There is no accepted point called ${point}.`);
  if (winner !== 'unclear' && !reasons.some(({ point }) => point.startsWith(winner))) throw Error(`Side ${winner} can't win without one of its own points.`);
  return { winner, reasons, ...ruling };
}
