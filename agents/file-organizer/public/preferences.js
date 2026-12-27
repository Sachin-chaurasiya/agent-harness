// What the app remembers about how you like files sorted, shown in the drawer. Each one can be
// forgotten.

import { askApp } from './api.js';
import { openDrawer } from './drawer.js';
import { button, byId, element, say } from './page.js';
import { state } from './state.js';

export function showPreferences() {
  const saved = state.info.preferences ?? [];
  if (saved.length === 0) {
    const explanation =
      'Nothing saved yet. When there is more than one good way to sort a folder, the AI asks you once and keeps your answer here.';
    openDrawer('Preferences', element('p', { textContent: explanation }));
    return;
  }

  const explanation =
    'What you have told the app about how you like files sorted. It follows these in every folder and does not ask again.';
  openDrawer(
    'Preferences',
    element('p', { textContent: explanation }),
    element('ul', { className: 'rows' }, saved.map(preferenceRow)),
  );
}

function preferenceRow({ id, text }) {
  const forgetButton = button('Forget this', pressed => forget(pressed, id));
  return element(
    'li',
    {},
    element('p', { textContent: text }),
    element('div', { className: 'actions' }, forgetButton),
  );
}

async function forget(pressed, id) {
  pressed.textContent = 'Forgetting';
  state.info.preferences = await askApp('forget', { id });
  // This takes a moment, because the AI's own memory has to change. The drawer may be closed by
  // now.
  if (byId('drawer').open) showPreferences();
  say('Forgotten.');
}
