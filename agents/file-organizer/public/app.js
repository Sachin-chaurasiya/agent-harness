const $ = id => document.getElementById(id);
// Names and model text are untrusted, so everything goes in as text, never as HTML.
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
  return el;
}
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const base = path => path.slice(path.lastIndexOf('/') + 1);
const top = path => path.includes('/') ? path.slice(0, path.indexOf('/')) : '';
const tidy = path => String(path ?? '').replace(/^(\.\/)+/, '').replace(/\/+$/, '');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

async function api(name, body = {}) {
  let res;
  try {
    res = await fetch(`/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw Error('The app is not answering. Check that it is still running.'); }
  const data = await res.json().catch(() => ({ error: `The app answered with an error (${res.status}).` }));
  if (!res.ok) throw Error(data.error);
  return data;
}

let info = { places: [], runs: [], preferences: null, model: null };
let view = 'home';   // home, look, run, end
let job = null;      // what is on the desk
let live = false;    // false while old events are replayed
let speaking;
function say(text, urgent = false) {
  if (!live) return;
  clearTimeout(speaking);
  speaking = setTimeout(() => { $(urgent ? 'say-now' : 'say').textContent = text; }, 150);
}

/* The desk: every file is one paper. Its zone says where it belongs, draw() moves it there. */
const KINDS = {
  image: /\.(png|jpe?g|gif|webp|heic|svg|tiff?|bmp|raw|psd|ai|sketch|fig)$/i,
  sheet: /\.(csv|xlsx?|numbers|tsv|ods)$/i,
  sound: /\.(mp3|m4a|wav|aac|flac|ogg|aiff?)$/i,
  video: /\.(mp4|mov|mkv|avi|webm|m4v)$/i,
  code: /\.(m?[jt]sx?|py|rb|go|rs|java|c|cpp|h|sh|css|html?|json|ya?ml|toml|sql|xml|php|swift)$/i,
  pack: /\.(zip|tar|gz|tgz|rar|7z|dmg|pkg|iso|xz)$/i,
};
const DRAWN = 260; // more papers than this look like noise; the rest appear as these are put away

let colors = 0;
const tint = name => name === 'Confidential' ? 'lock' : `c${colors++ % 5}`;

function newJob({ root, files, folders, items, counts, kept = [], ...rest }) {
  const papers = new Map(), shelf = new Map();
  for (const folder of folders) if (!folder.includes('/')) shelf.set(folder, kept.includes(folder)
    ? { color: tint(folder), files: new Map() } : { old: true, size: counts?.[folder] ?? 0, files: new Map() });
  for (const { path, secret, whole } of items) {
    const kind = whole ? 'app' : secret ? 'secret' : Object.keys(KINDS).find(name => KINDS[name].test(path)) ?? '';
    papers.set(path, { path, kind, slot: -1 });
    shelf.get(top(path))?.files.set(path, base(path));
  }
  // Only the first files of a huge folder are sent, so the rest are counted, not listed.
  for (const name of kept) if (shelf.has(name)) shelf.get(name).more = (counts?.[name] ?? 0) - shelf.get(name).files.size;
  return { root, files, folderCount: folders.length, papers, shelf, focus: [], log: new Map(), spill: true, ...rest };
}

function relocate(from, to) {
  if (from === to) return;
  const left = job.shelf.get(top(from));
  if (left?.old) left.size--;
  const paper = job.papers.get(from);
  job.shelf.get(top(from))?.files.delete(from);
  if (top(to)) {
    if (!job.shelf.has(top(to))) addFolder(top(to));
    const folder = job.shelf.get(top(to));
    folder.files.set(to, base(to));
    folder.caught = true;
  }
  job.focus = job.focus.filter(path => path !== from);
  if (!paper) return;
  job.papers.delete(from);
  paper.path = to;
  job.papers.set(to, paper);
}
function addFolder(name) {
  if (job.shelf.has(name)) return;
  job.shelf.set(name, { files: new Map(), color: tint(name), fresh: true });
}

function paperElement(paper) {
  const name = base(paper.path).split('\0')[0], ext = /\.([^.]{1,8})$/.exec(name)?.[1] ?? '';
  return h('div', { className: `paper ${paper.kind}` }, h('span', { textContent: name }), h('i'), h('b', { textContent: ext.toUpperCase() }));
}
// Same tilt every time for the same slot, so papers do not jump about on redraw.
const jitter = (n, salt) => ((Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453) % 1);

let queued = false;
function draw() {
  if (queued) return;
  queued = true;
  // A hidden tab gets no animation frames, but must still show the current state when it comes back.
  (document.hidden ? setTimeout : requestAnimationFrame)(() => { queued = false; paint(); });
}

const sizeOf = folder => folder.old ? folder.size : folder.files.size + (folder.more ?? 0);
function paintFolders() {
  const list = $('folders'), seen = new Set();
  for (const [name, folder] of job.shelf) {
    seen.add(folder);
    if (!folder.el) {
      folder.count = h('small');
      folder.el = h('li', {}, h('button', { type: 'button', className: `folder ${folder.old ? 'old' : folder.color} ${folder.fresh ? 'fresh' : ''}`, onclick: () => showFolder(name) },
        h('span', { className: 'in' }), h('span', { className: 'face' }, h('strong', { textContent: name }), folder.count)));
      if (folder.color === 'lock') folder.el.querySelector('.face').append(lockIcon());
      folder.el.folder = folder;
    }
    if (!folder.el.isConnected) list.append(folder.el);
    const size = sizeOf(folder);
    folder.count.textContent = plural(size, 'file');
    folder.el.querySelector('.in').hidden = !size;
    if (folder.caught && live) {
      const button = folder.el.firstChild;
      button.classList.remove('catch');
      void button.offsetWidth;
      button.classList.add('catch');
    }
    folder.caught = false;
  }
  for (const el of [...list.children]) if (!seen.has(el.folder)) el.remove();
}
function lockIcon() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', 'M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z');
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

let shelfTop = 0;
function paint() {
  if (!job || view === 'home') return;
  const pile = $('pile'), layer = $('papers');
  const loose = [...job.papers.values()].filter(paper => !top(paper.path));
  const planned = view === 'run' && !job.card ? Math.min(job.files, DRAWN) : loose.length;
  pile.classList.toggle('none', !loose.length && view !== 'run' && !job.card);
  pile.classList.toggle('few', loose.length > 0 && loose.length < 9 && view !== 'run');
  paintFolders();

  const area = layer.getBoundingClientRect(), width = pile.offsetWidth;
  const height = pile.classList.contains('few') ? 144 : Math.max(272, Math.min(innerHeight * .44, 480));
  const shift = shelfTop && live && !calm.matches ? shelfTop - $('folders').offsetTop : 0;
  if (shift) $('folders').animate([{ translate: `0 ${shift}px` }, { translate: '0 0' }], { duration: 500, easing: 'cubic-bezier(.2, .9, .25, 1)' });
  shelfTop = $('folders').offsetTop;
  const slots = job.slots = Math.max(job.slots ?? 0, Math.min(planned, DRAWN), Math.min(loose.length, DRAWN), 1);
  const count = view === 'run' ? slots : Math.max(1, Math.min(loose.length, DRAWN));
  const columns = Math.max(1, Math.ceil(Math.sqrt(count * width / height * 1.2)));
  const rows = Math.ceil(count / columns), cellW = width / columns, cellH = height / rows;
  const size = Math.round(Math.max(20, Math.min(cellW * .86, cellH * .7, 92)));
  layer.style.setProperty('--w', `${size}px`);
  layer.classList.toggle('small', size < 62);
  layer.classList.toggle('tiny', size < 36);

  const taken = new Set(loose.map(paper => paper.slot).filter(slot => slot >= 0 && slot < count));
  const used = new Set();
  let free = 0;
  for (const paper of loose) {
    if (paper.slot >= count || used.has(paper.slot)) paper.slot = -1;
    if (paper.slot < 0) {
      while (taken.has(free)) free++;
      if (free < count) { paper.slot = free; taken.add(free); }
    }
    used.add(paper.slot);
  }

  const mouth = name => {
    // Offsets ignore transforms, so a folder that is still moving is measured where it will end up.
    const el = job.shelf.get(name)?.el;
    return el && { x: el.offsetLeft + el.offsetWidth / 2 - size / 2, y: $('folders').offsetTop + el.offsetTop + 34 - size * .64, scale: Math.min(1, 56 / size) };
  };
  const spill = { x: width / 2 - size / 2, y: -80, scale: .3 };
  const spawn = (paper, from) => {
    paper.el = paperElement(paper);
    paper.el.style.transform = `translate(${from.x}px, ${from.y}px) scale(${from.scale})`;
    layer.append(paper.el);
  };
  let flights = 0;
  const moves = [];
  for (const paper of job.papers.values()) {
    const folder = top(paper.path);
    if (folder) {
      const spot = mouth(folder);
      const here = job.shelf.get(folder)?.el;
      if (!paper.el && live && spot && paper.last && paper.home && paper.home !== here && flights++ < DRAWN) spawn(paper, paper.last);
      if (paper.el && spot) moves.push({ paper, ...spot, turn: 0, away: true });
      paper.slot = -1;
      paper.last = spot;
      paper.home = here;
      continue;
    }
    const held = job.focus.indexOf(paper.path);
    if (paper.slot < 0 && held < 0) { paper.el?.remove(); paper.el = null; continue; }
    if (!paper.el) {
      spawn(paper, paper.last ?? spill);
      if (paper.last) paper.el.style.opacity = 0;
    }
    paper.home = null;
    const shown = job.card?.path === paper.path && $('card').querySelector('.paper')?.getBoundingClientRect();
    if (shown) {
      // The card draws this file itself. Keep the real one underneath, so it leaves from there.
      moves.push({ paper, held: true, hidden: true, turn: 0, scale: shown.width / size,
        x: shown.left - area.left + shown.width / 2 - size / 2, y: shown.top - area.top + shown.height / 2 - size * .64 });
      continue;
    }
    if (held >= 0) {
      const scale = Math.min(150, height * .55) / size, step = 150 * 1.1;
      moves.push({ paper, held: true, scale, turn: 0,
        x: width / 2 - size / 2 + (held - (job.focus.length - 1) / 2) * Math.min(step, width / job.focus.length), y: height / 2 - size * .64 });
      continue;
    }
    const n = paper.slot;
    moves.push({ paper, scale: 1, turn: jitter(n, 1) * 7,
      x: (n % columns + .5) * cellW - size / 2 + jitter(n, 2) * cellW * .12,
      y: (Math.floor(n / columns) + .5) * cellH - size * .64 + jitter(n, 3) * cellH * .1 });
  }
  if (live) void layer.offsetWidth; // makes new papers start from where they came from
  let order = 0;
  const pace = Math.min(16, 700 / (moves.length || 1));
  for (const { paper, x, y, scale, turn, away, held, hidden } of moves) {
    const { el } = paper, transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turn.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    if (el.goal !== transform) {
      el.goal = transform;
      const delay = live && !calm.matches ? order++ * pace : 0;
      el.style.transitionDelay = away ? `${delay}ms, ${delay + 420}ms` : `${delay}ms`;
      el.style.transform = transform;
      if (away) {
        paper.el = null;
        setTimeout(() => el.remove(), live ? delay + 650 : 0);
      }
    }
    el.classList.toggle('away', Boolean(away));
    el.classList.toggle('held', Boolean(held));
    el.style.zIndex = held ? 3 : away ? 2 : 0;
    el.style.opacity = away || hidden ? 0 : 1;
  }
}
addEventListener('resize', draw);
document.addEventListener('visibilitychange', draw);

/* Words */
const button = (text, onclick, className = 'plain') => {
  const el = h('button', { type: 'button', className, textContent: text });
  // Every action shows that it is working, blocks double clicks and reports its own failure.
  el.onclick = async () => {
    if (el.disabled) return;
    el.disabled = true;
    $('action-error').textContent = '';
    try { await onclick(el); } catch (error) {
      const near = el.closest('dialog, .ask, #home')?.querySelector('.problem') ?? el.closest('dialog, .ask, #home')?.appendChild(h('p', { className: 'field-error problem', role: 'alert' }));
      (near ?? $('action-error')).textContent = error.message;
      el.textContent = text;
    } finally { el.disabled = false; }
  };
  return el;
};
const primary = (text, onclick) => button(text, onclick, 'primary');

function write({ headline, detail = '', actions = [], facts = [], title }) {
  $('where').textContent = job.root;
  if ($('headline').textContent !== headline) $('headline').textContent = headline;
  $('detail').textContent = detail;
  $('actions').replaceChildren(...actions);
  $('facts').replaceChildren(...(facts.length ? [h('ul', { className: 'facts' }, facts.map(([text, className = '']) => h('li', { textContent: text, className })))] : []));
  document.title = title ? `${title}. File organizer` : 'File organizer';
}

function show(next) {
  const changed = view !== next;
  view = next;
  if (next === 'home') document.title = 'File organizer';
  $('home').hidden = next !== 'home';
  $('work').hidden = next === 'home';
  const log = next === 'run' || next === 'end' && job.log.size > 0;
  $('log').hidden = !log;
  $('work').classList.toggle('with-log', log);
  $('progress').hidden = $('left').hidden = next !== 'run';
  $('compare').hidden = true;
  $('work').classList.toggle('finished', next === 'end' && job.log.size > 0);
  if (changed && live) {
    scrollTo({ top: 0 });
    (next === 'home' ? $('directory') : $('headline')).focus({ preventScroll: true });
  }
  draw();
}

function clearDesk() {
  shelfTop = 0;
  $('papers').replaceChildren();
  $('folders').replaceChildren();
  $('card').replaceChildren();
  $('log-list').replaceChildren();
  $('action-error').textContent = '';
  colors = 0;
}

/* Home */
async function refresh() {
  info = await api('home');
  const last = info.runs[0];
  $('places').replaceChildren(...info.places.map(name => button(name, () => { $('directory').value = name; return look(name); }, '')));
  const note = [];
  if (!info.model) note.push(h('div', { className: 'note' }, h('p', {}, 'No AI model is set up yet. Put your key in the ', h('code', { textContent: '.env' }), ' file as ', h('code', { textContent: 'ANTHROPIC_API_KEY' }), ', then restart the app. You can still look inside a folder.')));
  else if (last?.status === 'interrupted' && !info.busy && last.canUndo)
    note.push(h('div', { className: 'note' }, h('p', { textContent: `The last run on ${last.root} was cut off after moving ${plural(last.changed, 'file')}. Nothing was lost.` }),
      h('div', { className: 'actions' }, last.canContinue && info.model && primary('Continue', el => carryOn(el, last.id)), button('Undo it', async el => { el.textContent = 'Undoing'; await undo(last.id, last.root); }))));
  $('home-note').replaceChildren(...note);
}
async function goHome() {
  if (view === 'run') return;
  if (view === 'end') api('dismiss').catch(() => {});
  show('home');
  await refresh();
}
$('go-home').onclick = () => goHome().catch(() => {});

function fieldError(message) {
  $('directory-error').textContent = message;
  $('directory').setAttribute('aria-invalid', String(Boolean(message)));
}
async function look(directory) {
  const go = $('look');
  if (go.disabled) return;
  go.disabled = true;
  go.textContent = 'Looking';
  fieldError('');
  try {
    const found = await api('look', { directory });
    clearDesk();
    job = newJob(found);
    showLook();
  } catch (error) {
    show('home');
    fieldError(error.message);
    $('directory').focus();
  } finally { go.disabled = false; go.textContent = 'Look inside'; }
}
$('pick').onsubmit = event => { event.preventDefault(); look($('directory').value); };
let asking;
$('directory').oninput = () => {
  fieldError('');
  clearTimeout(asking);
  asking = setTimeout(async () => {
    const names = await api('folders', { path: $('directory').value }).catch(() => []);
    $('folder-names').replaceChildren(...names.map(value => h('option', { value })));
  }, 120);
};

const size = bytes => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
function showLook() {
  const { files, folderCount, bytes, secrets, whole, clashes, checked } = job;
  const other = button('Choose another folder', goHome);
  if (!files) {
    write({ headline: 'There are no files in here', detail: folderCount ? `Only ${plural(folderCount, 'empty folder')}. There is nothing to sort, so nothing will change.` : 'There is nothing to sort. Pick a folder that has some files in it.', actions: [other] });
    $('facts').replaceChildren(h('div', { className: 'hollow', ariaHidden: 'true' }, h('i'), h('b')));
  }
  else {
    const facts = [];
    if (info.model) facts.push([`${roughly(files * pace())} for this many files.${files > 150 ? ' You can leave this page or do something else. The run carries on, and you can stop and continue later.' : ''}`]);
    if (folderCount) facts.push([`Your ${plural(folderCount, 'folder')} will be taken apart first. New ones are made from what the files are about.`]);
    if (secrets) facts.push([`${plural(secrets, 'file')} ${secrets === 1 ? 'seems' : 'seem'} to hold passwords or keys. You decide before any of them is moved to Confidential. One you say no to stays in the main folder.`, 'lock']);
    if (!checked) facts.push(['This is a big folder, so only part of it was checked for secrets here. Every file is checked during the run.', 'lock']);
    if (whole) facts.push([`${plural(whole, 'app or code project', 'apps or code projects')} will be moved in one piece.`]);
    if (clashes) facts.push([`${plural(clashes, 'file')} ${clashes === 1 ? 'has' : 'have'} the same name as another one. All are kept, and the later ones get a number.`]);
    for (const { text } of info.preferences ?? []) facts.push([`It will follow what you told it before: ${text}`]);
    if (info.model) facts.push([info.local
      ? `File names and the start of some text files go to your own model, ${info.model}. API keys it finds are removed first.`
      : `File names and the start of some text files are sent to the AI, ${info.model}. API keys it finds are removed first.`]);
    write({ headline: plural(files, 'file') + (folderCount ? ` in ${plural(folderCount, 'folder')}` : ', all loose'), facts,
      detail: `${size(bytes)} in total. Nothing has moved yet, and you can undo the run afterwards.`,
      actions: [...(info.model ? [primary('Organize', async el => { el.textContent = 'Starting'; await api('organize', { directory: job.root }); })] : []), button('List the files', listFiles), other] });
    if (!info.model) $('action-error').textContent = 'To organize this folder, add an AI key to the .env file and restart the app.';
  }
  show('look');
  say(`${$('headline').textContent}. ${$('detail').textContent}`);
}

/* Time: measured from real runs on this computer, without the time spent waiting for an answer */
const pace = () => { try { return Number(localStorage.getItem('pace')) || 1.5; } catch { return 1.5; } };
function roughly(seconds) {
  const minutes = Math.round(seconds / 60), hours = Math.floor(minutes / 60), rest = Math.round(minutes % 60 / 10) * 10;
  if (minutes < 1) return 'Less than a minute';
  if (minutes < 60) return `About ${plural(minutes, 'minute')}`;
  return `About ${plural(hours + (rest === 60), 'hour')}${rest && rest < 60 ? ` ${rest} minutes` : ''}`;
}
function clock(event) {
  if (job.phase === 'sort' && !job.card && job.lastAt) job.worked = (job.worked ?? 0) + (event.at - job.lastAt) / 1000;
  job.lastAt = event.at;
}
const measured = () => { const sorted = inFolders() - (job.already ?? 0); return sorted > 9 ? job.worked / sorted : 0; };

/* Alerts for when this page is in the background */
const canAlert = () => 'Notification' in window && Notification.permission === 'default';
function alertUser(title, body) {
  if (!live || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  const note = new Notification(title, { body, tag: 'file-organizer' });
  note.onclick = () => { focus(); note.close(); };
}

/* A run, driven only by events from the app */
const inFolders = () => { let n = 0; for (const folder of job.shelf.values()) if (!folder.old) n += sizeOf(folder); return n; };
const DOING = {
  list_directory: () => ['Looking around', 'Looked around'],
  read_file: ({ path }) => [`Reading ${base(tidy(path))}`, `Read ${base(tidy(path))}`],
  create_subdirectory: ({ name }) => [`Making a folder called ${name}`, `Made a folder called ${name}`],
  remove_empty_subdirectory: ({ path }) => [`Removing the empty folder ${tidy(path)}`, `Removed the empty folder ${tidy(path)}`],
  move_file: ({ path, directory }) => directory === '.' ? [`Taking out ${tidy(path)}`, `Took out ${tidy(path)}`] : [`Putting ${base(tidy(path))} in ${tidy(directory)}`, `Put ${base(tidy(path))} in ${tidy(directory)}`],
  move_files: ({ paths, directory }) => [`Putting ${plural(paths?.length ?? 0, 'file')} in ${tidy(directory)}`, `Put ${plural(paths?.length ?? 0, 'file')} in ${tidy(directory)}`],
  move_to_confidential: ({ path }) => [`Checking with you about ${base(tidy(path))}`, `Put ${base(tidy(path))} in Confidential`],
  memory_search: () => ['Checking your saved preferences', 'Checked your saved preferences'],
  memory_remember: () => ['Saving your answer', 'Saved your answer for next time'],
  ask_user: () => ['Asking you a question', 'Asked you a question'],
};
const words = (call, done) => (DOING[call.name]?.(call.args ?? {}) ?? [`Using ${call.name}`, `Used ${call.name}`])[done ? 1 : 0];

function logLine(key, className, text, small) {
  const list = $('log-list');
  const pinned = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  let el = job.log.get(key);
  if (!el) { el = h('li'); job.log.set(key, el); list.append(el); }
  el.className = className;
  el.replaceChildren(text, ...(small ? [h('small', { textContent: small })] : []));
  if (pinned) list.scrollTop = list.scrollHeight;
}

function runWords() {
  const stop = job.stopButton ??= button('Stop', async el => { el.textContent = 'Stopping'; job.stopping = true; await api('stop'); });
  if (job.stopping) stop.disabled = true;
  const tell = job.tellButton ??= button('Alert me when it needs me', async () => { await Notification.requestPermission(); job.tellButton.remove(); runWords(); });
  const buttons = canAlert() ? [stop, tell] : [stop];
  const sorted = inFolders(), left = Math.max(0, job.files - sorted);
  $('progress').max = job.files || 1;
  $('progress').value = sorted;
  const headline = job.card ? 'Waiting for you' : !job.phase ? 'Checking the AI is ready' : job.phase === 'flatten' ? 'Emptying the old folders' : left ? `${plural(left, 'file')} left to sort` : 'Finishing up';
  $('left').textContent = job.phase === 'sort' && !job.card && left && measured() ? `${roughly(left * measured())} left` : '';
  const detail = job.card ? 'Nothing moves until you answer.' : !job.phase ? 'Nothing has moved yet.' : job.doing ?? '';
  if (!$('actions').contains(stop) || $('headline').textContent !== headline) write({ headline, detail, actions: buttons, title: job.card ? 'Waiting for you' : left && job.phase === 'sort' ? `${left} left` : 'Working' });
  else $('detail').textContent = detail;
}

function showCard(event) {
  const holder = $('card');
  if (event.status !== 'waiting') { if (job.card?.id === event.id) { job.card = null; holder.replaceChildren(); if (live) $('headline').focus({ preventScroll: true }); } return; }
  job.card = event;
  const answer = value => async () => {
    for (const el of holder.querySelectorAll('button')) el.disabled = true;
    try { await api('answer', { id: event.id, answer: value }); } catch (error) {
      for (const el of holder.querySelectorAll('button')) el.disabled = false;
      throw error;
    }
  };
  let card;
  if (event.type === 'approval') {
    const { path, reason, others = [] } = event, name = base(path);
    job.focus = [path];
    const known = job.papers.get(path) ?? { path, kind: 'secret' };
    card = h('section', { className: 'ask lock', tabIndex: -1 }, h('div', { className: 'exhibit', ariaHidden: 'true' }, paperElement(known)), h('div', {},
      h('h2', { id: 'ask-title', textContent: `Lock ${name} away?` }),
      h('p', { textContent: `${reason}, so the AI has not seen what is secret in it. It would go to the Confidential folder. If you leave it, it stays in the main folder.` }),
      others.length > 0 && h('details', {}, h('summary', { textContent: `${plural(others.length, 'more file')} like this` }), h('ul', {}, others.map(other => h('li', { textContent: other })))),
      h('div', { className: 'actions' }, primary('Move to Confidential', answer(true)), button('Leave it here', answer(false)),
        others.length > 0 && button(`Move all ${others.length + 1}`, answer('all')))));
  } else card = h('section', { className: 'ask', tabIndex: -1 },
    h('h2', { id: 'ask-title', textContent: event.question }),
    h('p', { textContent: 'Your answer is remembered, so you will not be asked again.' }),
    h('div', { className: 'choices' }, event.options.map(option => button(option, answer(option), ''))));
  card.setAttribute('aria-labelledby', 'ask-title');
  holder.replaceChildren(card);
  if (live && !$('drawer').open) card.focus({ preventScroll: true });
  if (live) card.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  say(`Waiting for you. ${card.querySelector('h2').textContent}`, true);
  alertUser('Waiting for you', card.querySelector('h2').textContent);
}

function onEvent(event) {
  if (job && event.type !== 'start') clock(event);
  if (event.type === 'start') {
    // Keeps the papers already on the desk when this is the folder being looked at.
    const before = (view === 'look' || view === 'end' && event.kept.length) && job?.root === event.root ? job : null;
    if (before) { $('log-list').replaceChildren(); showing(before, 'after'); } else clearDesk();
    job = newJob(event);
    for (const [path, paper] of job.papers) Object.assign(paper, before?.papers.get(path) ?? {});
    if (before) for (const [name, folder] of job.shelf) {
      const { el, count } = before.shelf.get(name) ?? {};
      if (el) Object.assign(folder, { el, count, color: before.shelf.get(name).color ?? folder.color }), el.folder = folder;
    }
    job.already = inFolders();
    $('action-error').textContent = '';
    show('run');
    say('Started. Checking the AI is ready.');
  }
  if (!job || view !== 'run' && event.type !== 'end') return;
  switch (event.type) {
    case 'phase':
      job.phase = event.name;
      job.doing = null;
      logLine(`phase-${event.name}`, 'phase', event.name === 'flatten' ? 'Emptying the old folders' : 'Sorting into new folders');
      if (event.name === 'sort') { for (const [name, folder] of job.shelf) if (folder.old) job.shelf.delete(name); say('All files are out. Sorting into new folders.'); }
      break;
    case 'tool': tool(event); break;
    case 'approval':
    case 'question':
      showCard(event);
      if (event.status === 'answered') logLine(event.id, 'said', event.type === 'question' ? `You chose: ${event.answer}` : event.answer === 'all' ? 'You said to move all of these to Confidential' : event.answer ? `You approved ${base(event.path)}` : `You kept ${base(event.path)} where it is`);
      break;
    case 'text': if (event.text) logLine(`text-${job.log.size}`, 'said', event.text.replace(/\*\*|`|^#+ /gm, '').trim()); break;
    case 'done': {
      // Lets the last papers land before the pile closes up.
      const current = job;
      if (!live) return finish(event);
      setTimeout(() => { if (job === current) finish(event); }, 750);
      break;
    }
    case 'stopped': case 'error': return finish(event);
    case 'end': job.ended = true; return settle();
  }
  runWords();
  draw();
}

function tool(event) {
  const { name, args = {}, status, error, note } = event;
  const path = tidy(args.path);
  if (status === 'running') job.doing = words(event, false);
  const denied = name === 'move_to_confidential' && status === 'failed';
  const many = name === 'move_files' && status === 'done';
  const text = many ? DOING.move_files({ ...args, paths: Object.keys(event.moved ?? {}) })[1] : words(event, status === 'done');
  const list = many && [Object.keys(event.moved ?? {}).map(item => base(tidy(item))).join(', '), ...Object.entries(event.skipped ?? {}).map(([item, why]) => `${base(tidy(item))} stayed: ${why}`)].filter(Boolean).join('. ');
  logLine(event.id, denied ? '' : status, denied ? `Left ${base(path)} in the main folder` : text,
    many ? list : status === 'failed' && !denied ? error ?? 'That did not work.' : name === 'memory_search' && note ? `Following: ${note}` : '');
  if (name === 'read_file' && status === 'running' && job.papers.has(path) && !job.focus.includes(path)) job.focus = [...job.focus, path].slice(-3);
  if (name === 'create_subdirectory' && status === 'done') addFolder(String(args.name).trim());
  if (name === 'remove_empty_subdirectory' && status === 'done') job.shelf.delete(path);
  if (typeof event.moved === 'string') relocate(path, event.moved);
  else for (const [from, to] of Object.entries(event.moved ?? {})) relocate(tidy(from), to);
  if (denied) job.focus = job.focus.filter(item => item !== path);
}

function finish(event) {
  job.result = event;
  job.card = null;
  job.focus = [];
  $('card').replaceChildren();
  const left = [...job.papers.keys()].filter(path => !top(path)), sorted = inFolders();
  const folders = [...job.shelf.values()].filter(sizeOf).length;
  for (const [name, folder] of job.shelf) if (!sizeOf(folder)) job.shelf.delete(name);
  if (event.type === 'done') {
    const { declined } = event;
    job.words = { headline: sorted ? `${plural(sorted, 'file')}, ${plural(folders, 'folder')}, all put away` : 'Nothing needed sorting',
      detail: sorted ? 'Open a folder to see what went in it.' : '', title: 'Done',
      facts: declined.length ? [[`You kept ${declined.join(', ')} in the main folder.`, 'lock']] : [] };
    if (declined.length) job.words.headline = `${plural(sorted, 'file')} put away in ${plural(folders, 'folder')}`;
  } else if (event.type === 'stopped') job.words = { headline: event.moved ? 'Stopped' : 'Stopped before anything moved', title: 'Stopped',
    detail: event.moved ? `${plural(sorted, 'file')} put away. ${plural(Math.max(0, job.files - sorted), 'file')} not sorted yet.` : 'Your folder is just as it was.' };
  else job.words = { headline: event.moved ? 'The run stopped early' : 'The run could not start', title: 'Problem', problem: event.message,
    detail: event.moved ? `Your files are safe. ${plural(sorted, 'file')} put away, ${plural(Math.max(0, job.files - sorted), 'file')} not sorted yet.` : 'No files were touched.', left: left.length };
  job.done = event.type === 'done';
  if (job.done && live && measured()) try { localStorage.setItem('pace', measured().toFixed(2)); } catch {}
  [...job.shelf.values()].forEach((folder, i) => folder.el?.style.setProperty('--i', i));
  show('end');
  alertUser(job.words.headline, job.words.problem ?? job.words.detail);
  settle();
  say(`${job.words.headline}. ${job.words.detail}`, true);
}
async function settle() {
  if (view !== 'end' || !job.words) return;
  const current = job, actions = [];
  if (current.ended) {
    info = await api('home').catch(() => info);
    if (job !== current || view !== 'end') return;
    const record = info.runs.find(run => run.id === current.run);
    if (record?.canContinue) actions.push(primary('Continue', el => carryOn(el, current.run)));
    else if (!current.done) actions.push(primary('Try again', async el => { el.textContent = 'Starting'; await api('organize', { directory: job.root }); }));
    if (record) actions.push(button('Open in Finder', () => api('reveal', { id: current.run })));
    if (record?.canUndo) actions.push(button('Undo everything', async el => { el.textContent = 'Undoing'; await undo(current.run, current.root); }));
    actions.push(button('Organize another folder', goHome));
  }
  write({ ...current.words, actions });
  $('action-error').textContent = current.words.problem ?? '';
  if (current.done && current.ended && didMove(current)) await offerCompare(current);
}
async function carryOn(el, id) { el.textContent = 'Starting'; await api('organize', { resume: id }); $('drawer').close(); }

/* Before and after: the same papers, laid out as they were or as they are now */
const didMove = current => info.runs.some(run => run.id === current.run && run.changed > 0);
async function offerCompare(current) {
  const moves = await api('moves', { id: current.run }).catch(() => null);
  if (!moves || job !== current || view !== 'end') return;
  const from = new Map(moves.map(move => [move.to, move.from]));
  const papers = [...current.papers.values()], shelf = new Map();
  for (const paper of papers) {
    paper.after = paper.path;
    paper.before = from.get(paper.path) ?? paper.path;
  }
  for (const [name, folder] of current.shelf) for (const path of folder.files.keys()) {
    const place = top(from.get(path) ?? path);
    if (!place) continue;
    if (!shelf.has(place)) shelf.set(place, { old: true, size: 0, files: new Map() });
    shelf.get(place).size++;
  }
  current.shelves = { before: shelf, after: current.shelf };
  for (const which of ['before', 'after']) $(which).onclick = () => {
    showing(current, which);
    $('detail').textContent = which === 'before' ? 'This is how it looked before. Nothing has moved back.' : current.words.detail;
    draw(); say(which === 'before' ? 'Showing the folder as it was.' : 'Showing the folder as it is now.'); };
  showing(current, 'after');
  $('compare').hidden = false;
}
function showing(which, state) {
  if (!which.shelves) return;
  for (const name of ['before', 'after']) $(name).setAttribute('aria-pressed', String(name === state));
  which.shelf = which.shelves[state];
  which.papers = new Map([...which.papers.values()].map(paper => { paper.path = paper[state] ?? paper.path; return [paper.path, paper]; }));
}

async function undo(id, root) {
  const { restored, skipped } = await api('undo', { id });
  const before = job?.run === id && view === 'end' ? job : null;
  $('drawer').close();
  if (before) showing(before, 'after'); else clearDesk();
  const old = new Set(restored.map(({ to }) => top(to)).filter(Boolean));
  job = newJob({ root, files: restored.length, folders: [...old], items: restored.map(({ to }) => ({ path: to })),
    counts: restored.reduce((all, { to }) => ({ ...all, [top(to)]: (all[top(to)] ?? 0) + 1 }), {}) });
  for (const { from, to } of restored) {
    const { kind, last, home } = before?.papers.get(from) ?? {};
    if (last) Object.assign(job.papers.get(to), { kind, last, home });
  }
  $('log-list').replaceChildren();
  $('papers').replaceChildren();
  view = 'undone';
  show('end');
  job.words = null;
  write({ headline: skipped.length ? `${plural(restored.length, 'file')} put back, ${skipped.length} left alone` : 'Everything is back where it was',
    detail: skipped.length ? 'The files below changed after the run, so they were not touched.' : `${plural(restored.length, 'file')} put back${old.size ? ', and your old folders too' : ''}.`,
    title: 'Undone', facts: skipped.map(({ path, reason }) => [`${path}: ${reason}`]),
    actions: [primary('Organize another folder', goHome)] });
  say(`${$('headline').textContent}. ${$('detail').textContent}`);
  info = await api('home').catch(() => info);
}

/* Drawer: folder contents, preferences, past runs */
function openDrawer(title, ...body) {
  $('drawer-title').textContent = title;
  $('drawer-body').replaceChildren(...body.filter(Boolean));
  if (!$('drawer').open) $('drawer').showModal();
}
$('drawer').onclick = event => { if (event.target === $('drawer')) $('drawer').close(); };

function listFiles() {
  const names = [...job.papers.keys()].sort((a, b) => a.localeCompare(b));
  openDrawer(plural(job.files, 'file'), job.files > names.length && h('p', { textContent: `The first ${names.length.toLocaleString()} are listed.` }),
    h('ul', { className: 'rows' }, names.map(path => h('li', { textContent: path + (job.papers.get(path).kind === 'secret' ? ' (seems to hold a secret)' : '') }))));
}
function showFolder(name) {
  const folder = job.shelf.get(name);
  if (!folder) return;
  const files = folder.old ? [...job.papers.keys()].filter(path => top(path) === name).map(path => path.slice(name.length + 1)) : [...folder.files.values()];
  openDrawer(name, h('p', { textContent: plural(folder.old ? folder.size : files.length, 'file') + (folder.old && folder.size > files.length ? `. The first ${files.length} are listed.` : '') }), h('ul', { className: 'rows' }, files.sort((a, b) => a.localeCompare(b)).map(file => h('li', { textContent: file }))));
}

function showPreferences() {
  const saved = info.preferences ?? [];
  openDrawer('Preferences', ...(saved.length
    ? [h('p', { textContent: 'What you have told the app about how you like files sorted. It follows these in every folder and does not ask again.' }),
      h('ul', { className: 'rows' }, saved.map(({ id, text }) => h('li', {}, h('p', { textContent: text }), h('div', { className: 'actions' }, button('Forget this', async el => {
        el.textContent = 'Forgetting';
        info.preferences = await api('forget', { id });
        if ($('drawer').open) showPreferences();
        say('Forgotten.');
      })))))]
    : [h('p', { textContent: 'Nothing saved yet. When there is more than one good way to sort a folder, the AI asks you once and keeps your answer here.' })]));
}
$('open-prefs').onclick = async () => { info = await api('home').catch(() => info); showPreferences(); };

const ago = time => {
  const seconds = (time - Date.now()) / 1000, format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, length] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(seconds) >= length) return format.format(Math.round(seconds / length), unit);
  return 'just now';
};
const took = seconds => seconds < 90 ? plural(seconds, 'second') : plural(Math.round(seconds / 60), 'minute');
const ENDED = { done: '', stopped: 'You stopped it.', error: 'It stopped early because of a problem.', interrupted: 'It was cut off.' };
$('open-runs').onclick = async () => {
  info = await api('home').catch(() => info);
  const runs = info.runs.filter(run => !(info.busy && run.id === job?.run));
  openDrawer('Past runs', runs.length ? h('ul', { className: 'rows' }, runs.map(run => h('li', {},
    h('h3', { textContent: run.root }),
    h('p', { textContent: `${plural(run.changed, 'file')} moved ${ago(run.started)}${run.seconds ? `, in ${took(run.seconds)}` : ''}. ${run.undone ? run.skipped ? `Undone, except ${plural(run.skipped, 'file')}.` : 'Undone.' : ENDED[run.status]}` }),
    run.folders.length > 0 && !run.undone && h('ul', { className: 'stack' }, run.folders.map(({ name, count }, i) => h('li', { className: name === 'Confidential' ? 'lock' : `c${i % 5}` }, h('strong', { textContent: name }), ` ${count}`))),
    run.changed > 0 && h('details', { ontoggle: async event => {
      const box = event.target;
      if (!box.open || box.loaded) return;
      box.loaded = true;
      const moves = await api('moves', { id: run.id }).catch(() => []);
      box.append(h('ul', {}, moves.map(({ from, to }) => h('li', { textContent: `${from} is now ${to}` }))));
    } }, h('summary', { textContent: 'What moved where' })),
    run.canUndo && !info.busy && h('div', { className: 'actions' }, run.canContinue && info.model && button('Continue', el => carryOn(el, run.id)), button('Undo everything', async el => { el.textContent = 'Undoing'; await undo(run.id, run.root); })),
    run.blocked && h('p', { textContent: 'Undo the newer run on this folder first.' }))))
    : h('p', { textContent: 'No runs yet. Each folder you organize is listed here, and you can undo it from here.' }));
};

/* Connection: the app keeps the run, this page only follows it. A reload picks up where it was. */
let source, lost;
function connect() {
  source = new EventSource('/api/events');
  source.onmessage = message => onEvent(JSON.parse(message.data));
  source.addEventListener('live', async message => {
    clearTimeout(lost);
    $('offline').hidden = true;
    const { run } = JSON.parse(message.data), wasRunning = view === 'run';
    const first = !live;
    if (wasRunning && run !== job.run) view = 'home';
    await refresh().catch(() => {});
    if (view === 'home') show('home');
    else paint();
    if (first) requestAnimationFrame(() => { live = true; });
  });
  source.onerror = () => {
    clearTimeout(lost);
    lost = setTimeout(() => {
      $('offline').textContent = 'The app has stopped running. Start it again with npm start. This page reconnects by itself, and files already moved stay where they are.';
      $('offline').hidden = false;
    }, 1200);
    if (source.readyState === EventSource.CLOSED) setTimeout(connect, 2000);
  };
}
connect();
