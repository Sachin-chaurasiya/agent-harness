// The referee. There is no AI in this file, and that is the point of the courtroom.
//
// A model can make up a convincing quote, and asking it "are you sure?" doesn't fix that. So plain code
// decides: a quote counts only if it is on the page, word for word, and a ruling counts only if it
// rests on accepted points.
//
// The error texts go back to the model, so each one says what to do better.

import { cutsThroughWord, evenOut } from './page-text.mjs';

// Fewer words can mean anything. More would hide the one sentence that matters.
const QUOTE_WORDS = { least: 6, most: 60 };

// The judge sees this many characters before and after a quote, to notice one taken out of context.
const CONTEXT_CHARACTERS = 300;

// Finds the quote on the page and returns the page's own words, not the copy the model made of them.
export function checkQuote(quote, pageText) {
  const wanted = trimEnds(evenOut(quote));
  checkLength(wanted);

  const page = evenOut(pageText);
  const start = findWholeWords(page, wanted);
  if (start === -1) {
    throw Error(
      wanted.includes('...')
        ? 'The quote joins separate parts of the page. Use one unbroken stretch.'
        : 'These words are not on the page.',
    );
  }

  const end = start + wanted.length;
  return {
    quote: page.slice(start, end),
    context: page.slice(Math.max(0, start - CONTEXT_CHARACTERS), end + CONTEXT_CHARACTERS),
  };
}

// Models like to put quote marks or "..." around a quote. Those are not part of it.
const trimEnds = quote => quote.replace(/^(?:[\s"']|\.{3})+|(?:[\s"']|\.{3})+$/g, '');

function checkLength(quote) {
  const words = quote.split(' ').filter(Boolean).length;
  if (words < QUOTE_WORDS.least || words > QUOTE_WORDS.most) {
    throw Error(
      `A quote needs ${QUOTE_WORDS.least} to ${QUOTE_WORDS.most} words. This one has ${words}.`,
    );
  }
}

function findWholeWords(page, quote) {
  const pageInLowercase = page.toLowerCase();
  const quoteInLowercase = quote.toLowerCase();

  // The first match can be inside another word while a later one is fine, so look at all of them.
  let start = pageInLowercase.indexOf(quoteInLowercase);
  while (start !== -1 && cutsThroughWord(page, start, start + quote.length)) {
    start = pageInLowercase.indexOf(quoteInLowercase, start + 1);
  }
  return start;
}

// Returns only the parts it has checked, whatever else the model sent along.
export function checkRuling(ruling, evidence) {
  const { winner, summary, reasons, would_change_it, still_unclear } = ruling;

  if (!['A', 'B', 'unclear'].includes(winner)) {
    throw Error('The winner must be A, B or unclear.');
  }
  if (![summary, would_change_it, still_unclear].every(isText)) {
    throw Error('A ruling needs a summary, what would change it, and what is still unclear.');
  }
  checkReasons(reasons, winner, evidence);

  return {
    winner,
    summary,
    reasons: withoutRepeats(reasons).map(({ point, why }) => ({ point, why })),
    would_change_it,
    still_unclear,
  };
}

function checkReasons(reasons, winner, evidence) {
  // "Unclear" is the one ruling that may have no reasons: there may be nothing to point to.
  const needsReason = winner !== 'unclear';
  if (!Array.isArray(reasons) || (needsReason && reasons.length === 0)) {
    throw Error('A ruling needs at least one reason.');
  }
  if (!reasons.every(reason => isText(reason?.point) && isText(reason.why))) {
    throw Error('Each reason needs a point and a why.');
  }

  const acceptedIds = evidence.map(point => point.id);
  const unknown = reasons.find(({ point }) => !acceptedIds.includes(point));
  if (unknown) throw Error(`There is no accepted point called ${unknown.point}.`);

  // Point ids start with the letter of their side.
  const usesWinnersPoint = reasons.some(({ point }) => point.startsWith(winner));
  if (needsReason && !usesWinnersPoint) {
    throw Error(`Side ${winner} can't win without one of its own points.`);
  }
}

const withoutRepeats = reasons =>
  reasons.filter(
    (reason, index) => reasons.findIndex(other => other.point === reason.point) === index,
  );

const isText = value => typeof value === 'string' && value.trim() !== '';
