// The last screen: who won, why, and which quotes that rests on.

import { pointCard } from './card.js';
import { floodPage } from './motion.js';
import { element, find, showScreen } from './page.js';
import { showStart } from './start.js';
import { nameOf, state } from './state.js';

const NO_RULING = {
  'no evidence': {
    title: 'Not enough evidence',
    summary: 'Neither side brought a quote that passed the referee.',
  },
  'no ruling': {
    title: 'No ruling',
    summary: 'The judge could not give a ruling that rests on the accepted evidence.',
  },
  stopped: {
    title: 'Stopped',
    summary: 'You stopped this case. A request that was already sent may still be charged.',
  },
};

export function showRuling({ outcome, ruling, reason }) {
  const page = find('#ruling');
  const hasWinner = ruling?.winner === 'A' || ruling?.winner === 'B';
  const winner = hasWinner ? ruling.winner : 'none';
  const { title, summary } = verdict({ outcome, ruling, reason, hasWinner });

  // In app.css this class gives the page the color of the winner.
  page.className = winner;
  const heading = verdictHeading(title);
  const parts = [
    winner !== 'A' && nameStrip('A'),
    verdictBody({ heading, summary, ruling }),
    winner !== 'B' && nameStrip('B'),
  ];
  page.replaceChildren(...parts.filter(Boolean));

  floodPage(page, winner, () => {
    showScreen('ruling');
    if (state.live) heading.focus({ preventScroll: true });
  });
}

function verdict({ outcome, ruling, reason, hasWinner }) {
  if (ruling) {
    return { title: hasWinner ? nameOf(ruling.winner) : 'It’s unclear', summary: ruling.summary };
  }
  // Any other outcome is a problem, and then the app says what it was.
  return NO_RULING[outcome] ?? { title: 'No ruling', summary: reason };
}

// ---- The parts of the page

// The name is as large as the page allows. app.css divides the width of the page by this number,
// which is about the width of the title for a letter size of 1.
const LONGEST_ON_ONE_LINE = 16;
const FEWEST_LETTERS = 8;
const LETTER_WIDTH = 0.66;

function verdictHeading(title) {
  const heading = element('h1', { tabIndex: -1 }, title);
  // Long names wrap, so they are measured by about half their length.
  const letters = title.length > LONGEST_ON_ONE_LINE ? title.length * 0.62 : title.length;
  heading.style.setProperty('--title-width', Math.max(FEWEST_LETTERS, letters) * LETTER_WIDTH);
  return heading;
}

// The side that did not win keeps a narrow strip at its edge.
function nameStrip(side) {
  return element('p', { className: `strip ${side.toLowerCase()}` }, nameOf(side));
}

function verdictBody({ heading, summary, ruling }) {
  const { question, fact } = state.case;
  return element(
    'div',
    { className: 'verdict' },
    element('p', { className: 'asked' }, question, fact && ` You added: ${fact}`),
    heading,
    element(
      'div',
      { className: 'say' },
      element('p', {}, summary),
      ruling && element('dl', {}, ...rulingDetails(ruling)),
      element('div', { className: 'next' }, newCaseButton(), wholeCaseButton()),
      ruling &&
        element(
          'p',
          { className: 'fine' },
          'The referee proves that each quote is on its page. It can’t prove that the page is right.',
        ),
    ),
    ruling?.reasons.length > 0 && reasonCards(ruling.reasons),
  );
}

// The same cards as in the case. Here the title says why the point matters.
function reasonCards(reasons) {
  const cards = reasons.map(({ point, why }) =>
    pointCard(state.case.points.get(point), { title: why }),
  );
  return element('ul', { className: 'why', ariaLabel: 'What it rests on' }, ...cards);
}

function newCaseButton() {
  const onclick = () => showStart({ moveFocus: true });
  return element('button', { type: 'button', className: 'go', onclick }, 'New case');
}

function wholeCaseButton() {
  const onclick = () => {
    showScreen('case');
    find('#case h1').focus();
  };
  return element('button', { type: 'button', className: 'plain', onclick }, 'See the whole case');
}

find('#back').addEventListener('click', () => {
  showScreen('ruling');
  find('#ruling h1').focus();
});

// ---- What else there is to know about the ruling

function rulingDetails({ readings = [], would_change_it, still_unclear, silent, cut }) {
  const rows = readings.map(readingRow);
  if (would_change_it) rows.push(row('What would change this', would_change_it));
  rows.push(row('Still unclear', still_unclear));
  if (silent.length > 0) {
    rows.push(row('Left unanswered', `${quotedNames(silent)} did not answer what you added.`));
  }
  if (cut.length > 0) {
    rows.push(row('Cut short', `${quotedNames(cut)} reached its limit and had to stop early.`));
  }
  return rows;
}

// Only there when the judge's two readings did not agree.
function readingRow({ first, winner, summary }) {
  const result = winner === 'unclear' ? 'found it unclear' : `ruled for “${nameOf(winner)}”`;
  return row(`Reading “${nameOf(first)}” first, it ${result}`, summary);
}

function row(term, description) {
  return element('div', {}, element('dt', {}, term), element('dd', {}, description));
}

function quotedNames(sides) {
  return sides.map(side => `“${nameOf(side)}”`).join(' and ');
}
