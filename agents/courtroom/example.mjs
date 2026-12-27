// A made-up case that needs no keys. The people, pages and quotes are invented, and the replies are prepared.
// The referee is real: it checks these quotes the same way it checks real ones.
import { setTimeout as delay } from 'node:timers/promises';
import { scripted } from '../../concepts/model.mjs';

const site = (path, title, published, text) => ({ url: `https://example.com/${path}`, title, published, text, passages: [text] });

const PAGES = {
  'A small team describes how splitting its app made releases faster': [
    site('faster-releases', 'How we got back to daily releases', '2025-03-11', `For two years every release waited for the same forty-minute test run. We moved payments and search out into their own services. After the split, each part could be released on its own in under ten minutes. It was not free. We spent most of the first quarter on tooling, and one of our nine engineers now looks after it full time.`),
  ],
  'A team lead explains how one failure no longer takes down the whole product after a split': [
    site('smaller-failures', 'Smaller failures', '2024-10-02', `Before, a memory leak in reports could take the shop down with it. Now a crash in reports leaves the checkout running, and most customers never notice. You do need someone who can tell which of twelve services is the one that is unwell.`),
  ],
  'A small team regrets splitting its app into services and explains what it cost': [
    site('we-went-back', 'Why we went back to one app', '2025-06-20', `We were six people running fourteen services. We spent more time keeping the services talking to each other than building anything customers asked for. Eight months later we merged them again, and nobody misses the old setup.`),
  ],
  'How a team made slow tests fast without splitting the app': [
    site('forty-to-six', 'From forty minutes to six', '2025-01-15', `Everyone told us to break up the app. We looked at the tests first. Running the tests in parallel and only for the code that changed took us from forty minutes to six. It was two weeks of work, and the app is still one app.`),
  ],
  'What a team needs in place before it runs many services': [
    site('before-you-split', 'Before you split', '2024-05-08', `Splitting an app turns function calls into network calls, and network calls fail. A team without experience in running servers should expect to learn it during outages. Start with one service, and stop there if it does not pay off.`),
  ],
};

const search = query => ['search', { query, objective: 'First-hand accounts from small teams, with numbers. Leave out companies selling a tool.' }];
const point = (page, claim, quote) => ['hand_in_point', { claim, page, quote }];
const [faster, failures, regrets, tests, before] = Object.keys(PAGES);

const replies = {
  A: [
    [search(faster), search(failures)],
    [
      point(1, 'Splitting made releases much faster.', 'After the split, each part could be released on its own in under ten minutes.'),
      point(1, 'The gain comes at almost no cost.', 'The move paid for itself within the first month and needed no extra people.'),
    ],
    [point(2, 'One broken part no longer stops the rest.', 'a crash in reports leaves the checkout running, and most customers never notice')],
    'Splitting gives quicker releases and smaller failures.',
    [
      ['answer', { to: 'fact', answer: 'Then start with one small service on a hosted platform, where most of the server work is done for you.' }],
      ['answer', { to: 'B1', answer: 'That team ran fourteen services with six people. Nobody is suggesting that. One or two would do.' }],
      ['answer', { to: 'B2', answer: 'Faster tests help, but every release would still carry the whole app with it.' }],
    ],
    'A careful split, one service at a time, is still the better path.',
  ],
  B: [
    [search(regrets), search(tests)],
    [
      point(1, 'For a small team, the upkeep can outweigh the gain.', 'We spent more time keeping the services talking to each other than building anything customers asked for.'),
      point(2, 'Slow tests can be fixed without a split.', 'Running the tests in parallel and only for the code that changed took us from forty minutes to six.'),
    ],
    'The slow releases have a cheaper cure.',
    [search(before)],
    [
      point(3, 'Without server experience, the team would learn the hard way.', 'A team without experience in running servers should expect to learn it during outages.'),
      ['answer', { to: 'fact', answer: 'This settles it. A split adds exactly the work this team has never done.' }],
      ['answer', { to: 'A1', answer: 'The same page says that one of their nine engineers now looks after the tooling full time. You have five people.' }],
      ['answer', { to: 'A2', answer: 'True, but nothing here says that outages are the problem. Slow releases are.' }],
    ],
    'Fix the tests first, and keep one app.',
  ],
  judge: [[['rule', {
    winner: 'B',
    summary: 'Keep one app and fix the slow tests first. They are the reason your releases are slow, and fixing them needs no skills your team is missing.',
    reasons: [
      { point: 'B2', why: 'It is the same problem you have, solved in two weeks without a split.' },
      { point: 'B3', why: 'You added that nobody has run servers, which is what a split asks of you.' },
      { point: 'A1', why: 'The gain is real, but the page also says it took a quarter of work and one full-time person.' },
    ],
    would_change_it: 'If releases stay slow once the tests are fast, moving out one service is worth a try.',
    still_unclear: 'Each of these is one team telling its own story, and none of them had exactly five people.',
  }]]],
};

// The judge reads the evidence twice, at the same time. Each reading gets the same prepared replies.
export function bothReadings(script) {
  const readings = {};
  const model = request => {
    const task = request.messages[0].content;
    const first = task.indexOf('Side A argues') < task.indexOf('Side B argues') ? 'A' : 'B';
    readings[first] ??= scripted(Array.isArray(script) ? script : script[first]);
    model.requests.push(structuredClone(request));
    return readings[first](request);
  };
  model.requests = [];
  return model;
}

export const example = {
  question: 'Should we split our app into microservices?',
  sides: ['Split it up', 'Keep one app'],
  situation: 'Five people, one product, two years old. Releases are slow because the tests take 40 minutes.',
  fact: 'Nobody on the team has run servers before.',
  search: async ({ query }) => PAGES[query] ?? [],
  // The pause only makes it possible to follow along.
  models: (pause = 0) => Object.fromEntries(Object.entries(replies).map(([who, script]) => {
    const model = who === 'judge' ? bothReadings(script) : scripted(script);
    return [who, async request => { await delay(pause); return model(request); }];
  })),
};
