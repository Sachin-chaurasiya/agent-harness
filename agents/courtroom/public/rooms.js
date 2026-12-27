// The two rooms, one for each side: its name, what it is doing, and what happened there.

import { element, find } from './page.js';
import { state } from './state.js';

const SIDES = ['A', 'B'];
const LONG_NAME = 24;

// The class of each list, and its title. A list stays hidden until there is something in it.
const LISTS = {
  answers: 'Answers to the other side',
  bin: 'Thrown out',
  searches: 'Searches',
};

const roomOf = side => find(`#case [data-side="${side}"]`);

export function emptyRooms() {
  SIDES.forEach((side, index) => {
    const name = state.case.sides[index];
    const head = element(
      'div',
      { className: 'head' },
      element('h2', { className: name.length > LONG_NAME ? 'long' : '' }, name),
      element('p', { className: 'doing' }),
    );
    const lists = Object.entries(LISTS).map(([className, title]) =>
      element('div', { className, hidden: true }, element('h3', {}, title), element('ul')),
    );
    roomOf(side).replaceChildren(head, element('div', { className: 'more' }, ...lists));
  });
}

export function setDoing(side, text) {
  roomOf(side).querySelector('.doing').textContent = text;
}

export function setDoingForBoth(text) {
  for (const side of SIDES) setDoing(side, text);
}

export function addToRoom(side, listName, item) {
  const list = roomOf(side).querySelector(`.${listName}`);
  list.hidden = false;
  list.querySelector('ul').append(item);
}
