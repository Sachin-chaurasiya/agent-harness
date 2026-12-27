const $ = selector => document.querySelector(selector);
// Everything from the web or a model goes in as text, never as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child != null && child !== false));
  return node;
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const post = async (name, body = {}) => {
  const response = await fetch(`/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const answer = await response.json();
  if (!response.ok) throw Error(answer.error);
};

let state, setup, live = false, ticking;
const nameOf = side => state.sides[side === 'A' ? 0 : 1];
const tell = text => { if (live) $('#news').textContent = text; };

function view(name) {
  for (const id of ['start', 'case', 'ruling']) $(`#${id}`).hidden = id !== name;
  scrollTo(0, 0);
}

// ---- A quote, shown inside the text it came from

const pageLink = ({ url, quote }) => {
  // Asks the browser to jump to the quote on the real page, where it knows how.
  const words = quote.split(' '), part = list => encodeURIComponent(list.join(' ')).replaceAll('-', '%2D');
  const text = words.length > 10 ? `${part(words.slice(0, 5))},${part(words.slice(-5))}` : part(words);
  return `${url}${url.includes('#') ? '' : '#'}:~:text=${text}`;
};

function card(side, title, point) {
  const { quote, context, url, title: source, published } = point;
  const at = context.indexOf(quote);
  return el('li', { className: `card ${side.toLowerCase()}` },
    el('h3', {}, el('span', { className: 'hush' }, `${nameOf(side)}: `), el('span', { className: 'id' }, point.id), ' ', title),
    el('blockquote', {}, `“${quote}”`),
    el('details', {},
      el('summary', {}, 'See it on the page'),
      el('p', {}, '... ', context.slice(0, at), el('mark', {}, quote), context.slice(at + quote.length), ' ...'),
      el('p', {}, el('a', { href: pageLink(point), target: '_blank', rel: 'noopener noreferrer' }, source), published && ` (${published})`)));
}

// ---- What happens in the case

const room = side => $(`#case [data-side="${side}"]`);
const doing = (side, text) => { room(side).querySelector('.doing').textContent = text; };
const both = text => { for (const side of 'AB') doing(side, text); };
function addTo(side, list, item) {
  const box = room(side).querySelector(`.${list}`);
  box.hidden = false;
  box.querySelector('ul').append(item);
}

function slideIn(node, side) {
  if (!live || calm.matches) return;
  node.animate([{ transform: `translateX(${side === 'A' ? '-' : ''}100%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500, easing: 'cubic-bezier(.2,.9,.25,1)' });
}

// A refused quote comes as far as the referee, is struck out, and goes back where it came from.
async function sendBack(side, { claim, quote, reason }) {
  if (!live || calm.matches || document.hidden) return;
  const slip = el('li', { className: `card refused ${side.toLowerCase()}`, ariaHidden: 'true' }, el('h3', {}, claim), el('blockquote', {}, `“${quote}”`), el('strong', {}, reason));
  $('#evidence').prepend(slip);
  slideIn(slip, side);
  await new Promise(resolve => setTimeout(resolve, 2600));
  await slip.animate([{ transform: 'none' }, { transform: `translateX(${side === 'A' ? '-' : ''}110%)`, opacity: 0 }], { duration: 400, easing: 'ease-in', fill: 'forwards' }).finished;
  slip.remove();
}

function stopClock() {
  clearInterval(ticking);
  ticking = null;
}

function closeQuestion() {
  stopClock();
  $('#ask').hidden = true;
}

const happen = {
  opened({ question, sides }) {
    state = { question, sides, points: new Map(), fact: '' };
    closeQuestion();
    $('#case h1').textContent = question;
    $('#status').textContent = '';
    $('#evidence').replaceChildren();
    for (const [i, side] of ['A', 'B'].entries()) room(side).replaceChildren(
      el('div', { className: 'head' }, el('h2', { className: sides[i].length > 24 ? 'long' : '' }, sides[i]), el('p', { className: 'doing' })),
      el('div', { className: 'more' }, ...[['answers', 'Answers to the other side'], ['bin', 'Thrown out'], ['searches', 'Searches']].map(([name, title]) => el('div', { className: name, hidden: true }, el('h3', {}, title), el('ul')))));
    $('#stop').hidden = false;
    $('#stop').disabled = false;
    $('#back').hidden = true;
    view('case');
    if (live) $('#case h1').focus();
  },
  round({ round }) {
    closeQuestion();
    $('#status').textContent = `Round ${round} of 2`;
    both(round === 1 ? 'Working out what to look for' : 'Reading the other side’s evidence');
    tell(`Round ${round} of 2.`);
  },
  search({ side, query, status, pages, reason }) {
    if (status === 'started') { doing(side, 'Searching the web'); return; }
    if (status === 'done') doing(side, 'Reading what it found');
    addTo(side, 'searches', el('li', {}, query, el('small', {}, status === 'failed' ? reason : `${pages} ${pages === 1 ? 'page' : 'pages'} found`)));
  },
  accepted(point) {
    state.points.set(point.id, point);
    const node = card(point.side, point.claim, point);
    $('#evidence').prepend(node);
    slideIn(node, point.side);
    tell(`Accepted for ${nameOf(point.side)}: ${point.claim}`);
  },
  'thrown out'({ side, claim, quote, reason }) {
    addTo(side, 'bin', el('li', {}, claim, el('s', {}, `“${quote}”`), reason));
    sendBack(side, { claim, quote, reason });
    tell(`Thrown out for ${nameOf(side)}: ${claim} ${reason}`);
  },
  answer({ side, to, answer }) {
    addTo(side, 'answers', el('li', {}, el('small', {}, to === 'fact' ? 'On what you added' : `On ${to}: ${state.points.get(to)?.claim}`), answer));
  },
  'cut short': ({ side }) => addTo(side, 'searches', el('li', {}, 'It reached its limit and had to stop here.')),
  'round over': ({ side }) => doing(side, 'Finished'),
  asking({ until, prepared }) {
    $('#status').textContent = 'Round 1 of 2 is over';
    both('Waiting for you');
    const tick = () => { $('#clock').textContent = `Goes on by itself in ${Math.max(0, Math.ceil((until - Date.now()) / 1000))} seconds`; };
    ticking = setInterval(tick, 500);
    tick();
    $('#ask label').textContent = prepared ? 'In this example, the person adds:' : 'Anything they should know?';
    $('#fact').value = prepared ?? '';
    $('#fact').readOnly = !!prepared;
    $('#skip').hidden = !!prepared;
    $('#late').textContent = '';
    $('#ask').hidden = false;
    tell('Round 1 is over. You can add something both sides must answer, or let the case go on.');
    if (live && !prepared) $('#fact').focus({ preventScroll: true });
  },
  'clock stopped'() {
    stopClock();
    $('#clock').textContent = 'Take your time. The case waits for you.';
  },
  fact({ fact }) { state.fact = fact; },
  judging() {
    $('#status').textContent = 'The judge is reading the evidence, twice';
    both('Finished');
    tell('Both sides are done. The judge is reading the evidence.');
  },
  ended(event) {
    closeQuestion();
    $('#status').textContent = '';
    $('#stop').hidden = true;
    $('#back').hidden = false;
    both('Finished');
    showRuling(event);
  },
};

// ---- The ruling

const detail = (term, words) => el('div', {}, el('dt', {}, term), el('dd', {}, words));

function details({ readings = [], would_change_it, still_unclear, silent, cut }) {
  const rows = readings.map(({ first, winner, summary }) =>
    detail(`Reading “${nameOf(first)}” first, it ${winner === 'unclear' ? 'found it unclear' : `ruled for “${nameOf(winner)}”`}`, summary));
  if (would_change_it) rows.push(detail('What would change this', would_change_it));
  rows.push(detail('Still unclear', still_unclear));
  if (silent.length) rows.push(detail('Left unanswered', `${silent.map(side => `“${nameOf(side)}”`).join(' and ')} did not answer what you added.`));
  if (cut.length) rows.push(detail('Cut short', `${cut.map(side => `“${nameOf(side)}”`).join(' and ')} reached its limit and had to stop early.`));
  return rows;
}

const NO_RULING = {
  'no evidence': ['Not enough evidence', 'Neither side brought a quote that passed the referee.'],
  'no ruling': ['No ruling', 'The judge could not give a ruling that rests on the accepted evidence.'],
  stopped: ['Stopped', 'You stopped this case. A request that was already sent may still be charged.'],
};

function showRuling({ outcome, ruling, reason }) {
  const winner = ruling?.winner === 'A' || ruling?.winner === 'B' ? ruling.winner : 'none';
  const [title, summary] = !ruling ? NO_RULING[outcome] ?? ['No ruling', reason] : [winner === 'none' ? 'It’s unclear' : nameOf(winner), ruling.summary];
  // Long names wrap, so they are measured by about half their length.
  const wide = Math.max(8, title.length > 16 ? title.length * .62 : title.length) * .66;
  const heading = el('h1', { tabIndex: -1 }, title);
  heading.style.setProperty('--wide', wide);
  const strip = side => winner !== side && el('p', { className: `strip ${side.toLowerCase()}` }, nameOf(side));
  const again = el('button', { type: 'button', className: 'go', onclick: () => showStart(true) }, 'New case');
  const whole = el('button', { type: 'button', className: 'plain', onclick: () => { view('case'); $('#case h1').focus(); } }, 'See the whole case');

  $('#ruling').className = winner;
  $('#ruling').replaceChildren(...[strip('A'), el('div', { className: 'verdict' },
    el('p', { className: 'asked' }, state.question, state.fact && ` You added: ${state.fact}`),
    heading,
    el('div', { className: 'say' }, el('p', {}, summary),
      ruling && el('dl', {}, ...details(ruling)),
      el('div', { className: 'next' }, again, whole),
      ruling && el('p', { className: 'fine' }, 'The referee proves that each quote is on its page. It can’t prove that the page is right.')),
    ruling?.reasons.length > 0 && el('ul', { className: 'why', ariaLabel: 'What it rests on' }, ...ruling.reasons.map(({ point, why }) => card(point[0], why, state.points.get(point))))), strip('B')].filter(Boolean));

  const arrive = () => {
    $('#ruling').classList.remove('arriving');
    view('ruling');
    if (live) heading.focus({ preventScroll: true });
  };
  if (!live || calm.matches || document.hidden || winner === 'none') return arrive();
  // The winner's room takes over the page.
  $('#ruling').classList.add('arriving');
  $('#ruling').hidden = false;
  $('#ruling').animate([{ clipPath: winner === 'A' ? 'inset(0 68% 0 0)' : 'inset(0 0 0 68%)' }, { clipPath: 'inset(0)' }], { duration: 800, easing: 'cubic-bezier(.7,0,.2,1)' }).onfinish = arrive;
}

// ---- Starting

function showStart(focus) {
  const { missing, example } = setup, form = $('#start');
  if (missing.length) {
    // Without keys only the example can run, so the form shows that one.
    form.question.value = example.question;
    [form.a.value, form.b.value] = example.sides;
    form.situation.value = example.situation;
    for (const field of [form.question, form.a, form.b, form.situation]) field.readOnly = true;
    $('#missing').textContent = `To bring your own question, add ${missing.join(' and ')} to the .env file in the main folder, then start the app again.`;
    $('#missing').hidden = false;
    $('#leaves').hidden = $('#situation-help').hidden = $('#start .go').hidden = true;
    $('#example').className = 'go';
  }
  $('#refused').textContent = '';
  view('start');
  if (focus) (missing.length ? $('#example') : form.question).focus();
}

const busy = (form, work) => async event => {
  event.preventDefault();
  const buttons = [...form.querySelectorAll('button')], problem = form.querySelector('[role=alert]');
  for (const button of buttons) button.disabled = true;
  problem.textContent = '';
  try { await work(); } catch (error) { problem.textContent = error instanceof TypeError ? 'The app can’t be reached. Check that it is still running.' : error.message; }
  for (const button of buttons) button.disabled = false;
};
const start = $('#start'), ask = $('#ask');
start.addEventListener('submit', busy(start, () => post('open', Object.fromEntries(new FormData(start)))));
$('#example').addEventListener('click', busy(start, () => post('example')));
ask.addEventListener('submit', busy(ask, () => post('fact', { fact: $('#fact').value })));
$('#skip').addEventListener('click', busy(ask, () => post('fact', { fact: '' })));
$('#fact').addEventListener('input', () => { if (ticking) { happen['clock stopped'](); post('wait').catch(() => {}); } });
$('#stop').addEventListener('click', () => { $('#stop').disabled = true; post('stop').catch(() => { $('#stop').disabled = false; }); });
$('#back').addEventListener('click', () => { view('ruling'); $('#ruling h1').focus(); });
// Enter opens the case instead of adding a line to an answer.
for (const field of [start.a, start.b]) field.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); start.requestSubmit(); } });

const events = new EventSource('/api/events');
events.onmessage = ({ data }) => { const event = JSON.parse(data); happen[event.type]?.(event); };
// Everything before this is the past: shown at once, without motion or announcements.
events.addEventListener('live', ({ data }) => {
  setup = JSON.parse(data);
  if (!setup.key && $('#start').hidden) showStart(false);
  live = true;
});
events.onopen = () => { $('#offline').hidden = true; };
events.onerror = () => { live = false; $('#offline').hidden = false; };
