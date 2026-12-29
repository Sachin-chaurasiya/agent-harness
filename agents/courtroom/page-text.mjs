// Helps the referee compare a quote with a page fairly.
//
// Pages and models write the same words with different spaces, quote marks and formatting signs. Those
// differences are evened out here. Anything that could change the meaning has to stay: 10² must never
// turn into 102.

// The order matters: each step expects the ones above it to be done.
const REPLACEMENTS = [
  // A link, [text](address), keeps only its text. The address may hold one pair of brackets.
  [/!?\[([^[\]]*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"\n]*")?\)/g, '$1'],

  // The signs in front of a heading or a quoted line. Before a number > stays, because "> 100 users"
  // means more than 100.
  [/^[^\S\n]*(?:#+|>+(?!\s*\d))\s/gm, ' '],

  // Bold and code signs. Next to a digit ** stays, because 2**10 is a number.
  [/__|`|(?<!\d)\*\*|\*\*(?!\d)/g, ''],

  // Italic signs at the edge of a word. A star on its own stays, because 2 * 3 is a sum.
  [/(?<![\p{L}\p{N}*])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\p{N}*])/gu, ''],

  // Some fonts join letters, such as fi, into one character.
  [/[ﬀ-ﬆ]/g, letters => letters.normalize('NFKC')],
  [/…/g, '...'],

  // This letter becomes longer in lowercase, which would shift every position after it.
  [/İ/g, 'I'],

  // Curly and straight quote marks, and the many kinds of dashes.
  [/[‘’‛]/g, "'"],
  [/[“”„]/g, '"'],
  [/[—―]/g, ' - '],
  [/[‐-–−]/g, '-'],

  [/\s+/g, ' '],
];

export function evenOut(text) {
  let result = String(text).normalize('NFC');
  for (const [pattern, replacement] of REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result.trim();
}

// A quote that starts or ends inside a word or number can say the opposite of the page:
// "able" in "unable", "5 percent" in "-5 percent", "can" in "can't".
export function cutsThroughWord(page, start, end) {
  // A few characters on each side are enough to tell. Behind it, enough for a word like "thousand".
  const before = page.slice(Math.max(0, start - 3), start);
  const first = page.slice(start, start + 4);
  const last = page.slice(end - 1, end);
  const after = page.slice(end, end + 12);
  return startsInside(before, first) || endsInside(last, after);
}

function startsInside(before, first) {
  // "able" in "unable", or "profitable" in "non-profitable".
  const insideWord =
    /[\p{L}\p{N}]$|[\p{L}\p{N}]['/-]$/u.test(before) && /^[\p{L}\p{N}]/u.test(first);

  // "5" in "-5", ".5", "1.5", "$5" or "<5".
  const dropsSign =
    /(?:^|[^\p{L}\p{N}])[-+.]$|\d[.,:]$|[$€£<>≤≥~≈±]\s?$/u.test(before) && /^\p{N}/u.test(first);

  // "000" in "12 000".
  const insideSpacedNumber = /\d $/.test(before) && /^\d{3}(?!\d)/.test(first);

  return insideWord || dropsSign || insideSpacedNumber;
}

function endsInside(last, after) {
  // "can" in "can't", or "non" in "non-profit".
  const insideWord = /[\p{L}\p{N}]$/u.test(last) && /^[\p{L}\p{N}]|^['/-][\p{L}\p{N}]/u.test(after);

  // "1" in "1.5", "5" in "5%", or "12" in "12 000".
  const insideNumber = /\p{N}$/u.test(last) && /^[.,:]\d|^\s?[%‰°]|^ \d{3}(?!\d)/.test(after);

  // "5" in "5 million", "5€" or "5 percent", and "2" in "2^10" or "2**10".
  const dropsUnit =
    /\p{N}$/u.test(last) &&
    /^\s?[€$£¥]|^\^|^\*\*|^[\s-]?(?:hundred|thousand|million|billion|trillion|per ?cent)/i.test(
      after,
    );

  return insideWord || insideNumber || dropsUnit;
}
