// Draws the folders on the shelf below the pile.

import { showFolder } from './drawer.js';
import { folderSize } from './job.js';
import { byId, element } from './page.js';
import { state } from './state.js';
import { plural } from './words.js';

export function paintFolders() {
  const list = byId('folders');
  const onShelf = new Set(state.job.shelf.values());

  for (const [name, folder] of state.job.shelf) {
    if (!folder.element) createFolderElement(name, folder);
    if (!folder.element.isConnected) list.append(folder.element);
    updateFolder(folder);
  }

  for (const item of [...list.children]) {
    if (!onShelf.has(item.folder)) item.remove();
  }
}

function createFolderElement(name, folder) {
  const look = folder.isOld ? 'old' : folder.color;
  folder.countElement = element('small');

  const face = element(
    'span',
    { className: 'face' },
    element('strong', { textContent: name }),
    folder.countElement,
  );
  if (folder.color === 'lock') face.append(lockIcon());

  const folderButton = element(
    'button',
    {
      type: 'button',
      className: `folder ${look} ${folder.isFresh ? 'fresh' : ''}`,
      onclick: () => showFolder(name),
    },
    element('span', { className: 'in' }),
    face,
  );
  folder.element = element('li', {}, folderButton);
  // The way back from the element to the folder, to find elements whose folder is gone.
  folder.element.folder = folder;
}

function updateFolder(folder) {
  const size = folderSize(folder);
  folder.countElement.textContent = plural(size, 'file');
  folder.element.querySelector('.in').hidden = size === 0;

  if (folder.justCaughtOne && state.live) openForAMoment(folder.element.firstChild);
  folder.justCaughtOne = false;
}

function openForAMoment(folderButton) {
  folderButton.classList.remove('catch');
  // Asking for the width makes the browser notice that the class is gone. Without this, the
  // animation would not play again for the next paper.
  void folderButton.offsetWidth;
  folderButton.classList.add('catch');
}

function lockIcon() {
  const namespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(namespace, 'svg');
  icon.setAttribute('viewBox', '0 0 16 16');
  icon.setAttribute('aria-hidden', 'true');

  const shape = document.createElementNS(namespace, 'path');
  shape.setAttribute('d', 'M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z');
  shape.setAttribute('fill', 'currentColor');
  icon.append(shape);
  return icon;
}
