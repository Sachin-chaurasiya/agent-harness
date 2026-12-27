// The referee. No AI here: a quote counts only if it is on the page, word for word.
const WORDS = { least: 6, most: 60 };
const AROUND = 300;

// Pages and models write the same words with different spaces, quote marks and formatting signs. Only those are evened out.
// A sign that changes a number, such as the ² in 10², has to stay.
const even = text => String(text).normalize('NFC')
  .replace(/!?\[([^[\]]*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"\n]*")?\)/g, '$1') // links keep their text
  .replace(/^[^\S\n]*(?:#+|>+)\s/gm, ' ')
  .replace(/__|`|(?<!\d)\*\*|\*\*(?!\d)/g, '')
  .replace(/(?<![\p{L}\p{N}*])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\p{N}*])/gu, '')
  .replace(/[ﬀ-ﬆ]/g, letters => letters.normalize('NFKC'))
  .replace(/…/g, '...').replace(/İ/g, 'I') // İ grows when made lowercase, which would shift every position after it
  .replace(/[‘’‛]/g, "'").replace(/[“”„]/g, '"').replace(/[—―]/g, ' - ').replace(/[‐-–−]/g, '-')
  .replace(/\s+/g, ' ').trim();

// A quote may not start or end inside a word or number: "able" in "unable", "5 percent" in "-5 percent", "can" in "can't".
const cutBefore = (before, first) =>
  /[\p{L}\p{N}]$|[\p{L}\p{N}]['/-]$/u.test(before) && /^[\p{L}\p{N}]/u.test(first)
  || /(?:^|[^\p{L}\p{N}])[-+.]$|\d[.,:]$|[$€£<>≤≥~≈±]\s?$/u.test(before) && /^\p{N}/u.test(first)
  || /\d $/.test(before) && /^\d{3}(?!\d)/.test(first);
const cutAfter = (last, after) =>
  /[\p{L}\p{N}]$/u.test(last) && /^[\p{L}\p{N}]|^['/-][\p{L}\p{N}]/u.test(after)
  || /\p{N}$/u.test(last) && /^[.,:]\d|^\s?[%‰°]|^ \d{3}(?!\d)/.test(after);

export function checkQuote(quote, pageText) {
  const wanted = even(quote).replace(/^(?:[\s"']|\.{3})+|(?:[\s"']|\.{3})+$/g, '');
  const words = wanted.split(' ').filter(Boolean).length;
  if (words < WORDS.least || words > WORDS.most) throw Error(`A quote needs ${WORDS.least} to ${WORDS.most} words. This one has ${words}.`);

  const page = even(pageText);
  const [haystack, needle] = [page.toLowerCase(), wanted.toLowerCase()];
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    if (cutBefore(page.slice(Math.max(0, at - 3), at), page.slice(at, at + 4)) || cutAfter(page.slice(end - 1, end), page.slice(end, end + 5))) continue;
    // What counts is the page's own text, not the model's copy of it.
    return { quote: page.slice(at, end), context: page.slice(Math.max(0, at - AROUND), end + AROUND) };
  }
  throw Error(needle.includes('...') ? 'The quote joins separate parts of the page. Use one unbroken stretch.' : 'These words are not on the page.');
}

const isText = value => typeof value === 'string' && value.trim() !== '';

// Hands back only what it has checked, whatever else the model sent along.
export function checkRuling({ winner, summary, reasons, would_change_it, still_unclear }, evidence) {
  if (!['A', 'B', 'unclear'].includes(winner)) throw Error('The winner must be A, B or unclear.');
  if (![summary, would_change_it, still_unclear].every(isText)) throw Error('A ruling needs a summary, what would change it, and what is still unclear.');
  if (!Array.isArray(reasons) || (winner !== 'unclear' && !reasons.length)) throw Error('A ruling needs at least one reason.');
  if (!reasons.every(reason => isText(reason?.point) && isText(reason.why))) throw Error('Each reason needs a point and a why.');
  for (const { point } of reasons) if (!evidence.some(({ id }) => id === point)) throw Error(`There is no accepted point called ${point}.`);
  if (winner !== 'unclear' && !reasons.some(({ point }) => point.startsWith(winner))) throw Error(`Side ${winner} can't win without one of its own points.`);
  const once = reasons.filter(({ point }, i) => reasons.findIndex(other => other.point === point) === i);
  return { winner, summary, reasons: once.map(({ point, why }) => ({ point, why })), would_change_it, still_unclear };
}
