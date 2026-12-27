import { createInterface } from 'node:readline/promises';
import { parseArgs, stripVTControlCharacters, styleText } from 'node:util';
import { count, createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { claude } from '../../concepts/model.mjs';
import { runCase } from './court.mjs';
import { exa } from './exa.mjs';
import { example } from './example.mjs';

const WAIT_SECONDS = 30;
const { values: given } = parseArgs({ options: { example: { type: 'boolean' }, question: { type: 'string' }, a: { type: 'string' }, b: { type: 'string' }, situation: { type: 'string' }, fact: { type: 'string' } } });
const { ANTHROPIC_API_KEY, EXA_API_KEY } = process.env; // loaded from .env by concepts/model.mjs
const person = process.stdin.isTTY && process.stdout.isTTY;

const stop = new AbortController();
process.once('SIGINT', () => stop.abort());

// Web pages and models write this text. Without cleaning, hidden characters in it could control the terminal.
const clean = text => stripVTControlCharacters(String(text)).replace(/[\p{Cc}\p{Cf}]+/gu, ' ');
const say = (line = '', style = 'reset') => console.log(styleText(style, line));

async function ask(label, { seconds } = {}) {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  input.on('SIGINT', () => stop.abort());
  const quiet = new AbortController();
  const timer = seconds && setTimeout(() => quiet.abort(), seconds * 1000);
  const typing = () => clearTimeout(timer);
  process.stdin.once('keypress', typing);
  try {
    return (await input.question(label, { signal: AbortSignal.any([stop.signal, quiet.signal]) })).trim();
  } catch {
    console.log();
    return '';
  } finally {
    clearTimeout(timer);
    process.stdin.off('keypress', typing);
    input.close();
  }
}

let sides;
const show = {
  opened: ({ question, situation }) => { say(`\n${clean(question)}`, 'bold'); if (situation) say(clean(situation)); say(`A  ${clean(sides[0])}\nB  ${clean(sides[1])}`); },
  round: ({ round }) => say(`\nRound ${round}`, 'bold'),
  search: ({ side, query, status, pages, reason }) => {
    if (status === 'started') say(`${side}  Looking for: ${clean(query)}`, 'dim');
    if (status === 'done') say(`${side}  Found ${pages} ${pages === 1 ? 'page' : 'pages'}`, 'dim');
    if (status === 'failed') say(`${side}  ${clean(reason)}`, 'yellow');
  },
  accepted: ({ id, claim, quote, url }) => { say(`${id} ${clean(claim)}`, 'green'); say(`   "${clean(quote)}"\n   ${clean(url)}`); },
  'thrown out': ({ side, claim, quote, reason }) => { say(`${side}  Thrown out: ${clean(reason)}`, 'red'); say(`   ${clean(claim)}\n   "${clean(quote)}"`); },
  answer: ({ side, to, answer }) => say(`${side}  answers ${to === 'fact' ? 'you' : to}: ${clean(answer)}`),
  fact: ({ fact }) => say(`\nYou added: ${clean(fact)}`, 'bold'),
  silent: ({ side }) => say(`${side}  did not answer what you added.`, 'yellow'),
  'cut short': ({ side, reason }) => say(`${side}  had to stop here (${reason}).`, 'yellow'),
  judging: () => say('\nThe judge is reading the evidence...', 'bold'),
  'ruling refused': ({ reason }) => say(`The referee refused a ruling: ${clean(reason)}`, 'red'),
  ended: ({ outcome, ruling, reason }) => {
    if (outcome !== 'ruled') return say(`\n${{
      'no evidence': 'No ruling. Neither side brought a quote that passed the check, so there is not enough evidence.',
      'no ruling': 'No ruling. The judge could not give one that rests on the evidence.',
      stopped: 'Stopped. A request that was already sent may still be charged.',
      failed: `No ruling. ${clean(reason)}`,
    }[outcome]}`, 'bold');
    say(`\nRuling: ${ruling.winner === 'unclear' ? 'unclear' : `${ruling.winner}, ${clean(sides[ruling.winner === 'A' ? 0 : 1])}`}`, 'bold');
    say(`${clean(ruling.summary)}\n`);
    for (const { first, winner, summary } of ruling.readings ?? []) say(`Reading ${first} first, it ${winner === 'unclear' ? 'found it unclear' : `ruled for ${winner}`}: ${clean(summary)}\n`);
    for (const { point, why } of ruling.reasons) say(`${point} ${clean(why)}`);
    say(`${ruling.would_change_it ? `\nWould change it: ${clean(ruling.would_change_it)}` : ''}\nStill unclear:   ${clean(ruling.still_unclear)}`);
    if (ruling.cut.length) say(`Cut short:       ${ruling.cut.join(' and ')} reached the limit and had to stop early.`);
    say('\nThe referee proves that each quote is on its page. It can\'t prove that the page is right.', 'dim');
  },
};

async function openCase() {
  const feed = createFeed();
  feed.watch(event => show[event.type]?.(event));

  if (given.example || (!ANTHROPIC_API_KEY && !EXA_API_KEY)) {
    say(`A made-up example. The pages and replies are invented, and the referee is real.${given.example ? '' : '\nTo bring your own question, add ANTHROPIC_API_KEY and EXA_API_KEY to .env in the main folder.'}`, 'yellow');
    sides = example.sides;
    return runCase({ ...example, models: example.models(person ? 900 : 0), feed, askPerson: async () => example.fact, signal: stop.signal });
  }
  const missing = Object.entries({ ANTHROPIC_API_KEY, EXA_API_KEY }).find(([, value]) => !value)?.[0];
  if (missing) { say(`${missing} is missing from .env in the main folder. To see a made-up case instead: npm run example`, 'yellow'); return { outcome: 'failed' }; }

  say('What you write goes to Anthropic, and parts of it can end up in web searches sent to Exa,\nwhich may use searches to train its models. Leave out names and secrets.\n', 'yellow');
  const answerTo = async (value, label) => value ?? (person && !stop.signal.aborted ? ask(label) : '');
  const question = await answerTo(given.question, 'What do you need to decide? ');
  sides = [await answerTo(given.a, 'One answer  (Enter for "Yes"): ') || 'Yes', await answerTo(given.b, 'The other   (Enter for "No"):  ') || 'No'];
  const situation = await answerTo(given.situation, 'Your situation, in a sentence or two: ');
  if (stop.signal.aborted) return { outcome: 'stopped' };
  if (!question) { say('A case needs a question.', 'yellow'); return { outcome: 'failed' }; }

  const started = Date.now();
  const result = await runCase({
    question, sides, situation, feed, signal: stop.signal,
    models: { A: claude, B: claude, judge: claude },
    search: exa({ key: EXA_API_KEY }),
    askPerson: async () => given.fact ?? (person ? ask(`\nAnything they should know? Press Enter to go on, or it goes on by itself in ${WAIT_SECONDS} seconds.\n> `, { seconds: WAIT_SECONDS }) : ''),
  });
  const { usage } = feed.events.at(-1);
  say(`${Math.round((Date.now() - started) / 1000)} seconds, ${count(feed.events, 'started')} searches, ${usage.input} tokens read and ${usage.output} written by the AI.`, 'dim');
  return result;
}

const { outcome } = await openCase();
// A finished case ends the program at once, even if an abandoned request is still on its way.
process.exit(outcome === 'failed' ? 1 : 0);
