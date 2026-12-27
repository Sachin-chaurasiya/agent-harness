// Tells the story of a case in the terminal, one event at a time. The web page draws the same events.

import { clean, say } from './terminal.mjs';

export function createNarrator(sides) {
  const nameOf = letter => clean(letter === 'A' ? sides[0] : sides[1]);

  const tell = {
    opened({ question, situation }) {
      say(`\n${clean(question)}`, 'bold');
      if (situation) say(clean(situation));
      say(`A  ${nameOf('A')}\nB  ${nameOf('B')}`);
    },

    round: ({ round }) => say(`\nRound ${round}`, 'bold'),

    search({ side, query, status, pages, reason }) {
      if (status === 'started') say(`${side}  Looking for: ${clean(query)}`, 'dim');
      if (status === 'done')
        say(`${side}  Found ${pages} ${pages === 1 ? 'page' : 'pages'}`, 'dim');
      if (status === 'failed') say(`${side}  ${clean(reason)}`, 'yellow');
    },

    accepted({ id, claim, quote, url }) {
      say(`${id} ${clean(claim)}`, 'green');
      say(`   "${clean(quote)}"\n   ${clean(url)}`);
    },

    'thrown out'({ side, claim, quote, reason }) {
      say(`${side}  Thrown out: ${clean(reason)}`, 'red');
      say(`   ${clean(claim)}\n   "${clean(quote)}"`);
    },

    answer: ({ side, to, answer }) =>
      say(`${side}  answers ${to === 'fact' ? 'you' : to}: ${clean(answer)}`),

    fact: ({ fact }) => say(`\nYou added: ${clean(fact)}`, 'bold'),

    silent: ({ side }) => say(`${side}  did not answer what you added.`, 'yellow'),

    'cut short': ({ side, reason }) => say(`${side}  had to stop here (${reason}).`, 'yellow'),

    judging: () => say('\nThe judge is reading the evidence...', 'bold'),

    'ruling refused': ({ reason }) => say(`The referee refused a ruling: ${clean(reason)}`, 'red'),

    ended({ outcome, ruling, reason }) {
      if (outcome === 'ruled') tellRuling(ruling, nameOf);
      else say(`\n${whyNoRuling(outcome, reason)}`, 'bold');
    },
  };

  // Some events are only for the web page, so an unknown one is skipped.
  return event => tell[event.type]?.(event);
}

function whyNoRuling(outcome, reason) {
  switch (outcome) {
    case 'no evidence':
      return 'No ruling. Neither side brought a quote that passed the check, so there is not enough evidence.';
    case 'no ruling':
      return 'No ruling. The judge could not give one that rests on the evidence.';
    case 'stopped':
      return 'Stopped. A request that was already sent may still be charged.';
    default:
      return `No ruling. ${clean(reason)}`;
  }
}

function tellRuling(ruling, nameOf) {
  const { winner, summary, readings = [], reasons, would_change_it, still_unclear, cut } = ruling;

  say(`\nRuling: ${winner === 'unclear' ? 'unclear' : `${winner}, ${nameOf(winner)}`}`, 'bold');
  say(`${clean(summary)}\n`);

  // Only there when the two readings disagreed.
  for (const reading of readings) {
    const verdict =
      reading.winner === 'unclear' ? 'found it unclear' : `ruled for ${reading.winner}`;
    say(`Reading ${reading.first} first, it ${verdict}: ${clean(reading.summary)}\n`);
  }

  for (const { point, why } of reasons) say(`${point} ${clean(why)}`);

  say(would_change_it ? `\nWould change it: ${clean(would_change_it)}` : '');
  say(`Still unclear:   ${clean(still_unclear)}`);
  if (cut.length > 0) {
    say(`Cut short:       ${cut.join(' and ')} reached the limit and had to stop early.`);
  }
  say(
    "\nThe referee proves that each quote is on its page. It can't prove that the page is right.",
    'dim',
  );
}
