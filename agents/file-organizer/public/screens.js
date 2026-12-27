// Switches between the screens, and writes the words at the top of the desk.

import { restartColors } from './job.js';
import { clearPapers, draw } from './desk.js';
import { byId, element } from './page.js';
import { state } from './state.js';

// The home screen is one section of index.html. All other screens share the second one, the desk.
export function show(view) {
  const isNewScreen = state.view !== view;
  state.view = view;

  const isHome = view === 'home';
  const isRunning = view === 'run';
  const isFinished = view === 'end' && state.job.log.size > 0;
  if (isHome) document.title = 'File organizer';

  byId('home').hidden = !isHome;
  byId('work').hidden = isHome;
  byId('log').hidden = !isRunning && !isFinished;
  byId('work').classList.toggle('with-log', isRunning || isFinished);
  byId('work').classList.toggle('finished', isFinished);
  byId('progress').hidden = !isRunning;
  byId('left').hidden = !isRunning;
  byId('compare').hidden = true;

  if (isNewScreen && state.live) {
    scrollTo({ top: 0 });
    // Takes someone with a keyboard or a screen reader along to the new screen.
    byId(isHome ? 'directory' : 'headline').focus({ preventScroll: true });
  }
  draw();
}

// Each fact is { text, isAboutSecrets }.
export function writeStatus({ headline, detail = '', actions = [], facts = [], title }) {
  byId('where').textContent = state.job.root;
  // Left alone if it says the same.
  if (byId('headline').textContent !== headline) byId('headline').textContent = headline;
  byId('detail').textContent = detail;
  byId('actions').replaceChildren(...actions);
  byId('facts').replaceChildren(...(facts.length > 0 ? [factList(facts)] : []));
  document.title = title ? `${title}. File organizer` : 'File organizer';
}

function factList(facts) {
  const items = facts.map(({ text, isAboutSecrets }) =>
    element('li', { textContent: text, className: isAboutSecrets ? 'lock' : '' }),
  );
  return element('ul', { className: 'facts' }, items);
}

// Makes room for another folder.
export function clearDesk() {
  clearPapers();
  restartColors();
  byId('card').replaceChildren();
  byId('log-list').replaceChildren();
  byId('action-error').textContent = '';
}
