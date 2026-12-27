// Everything that moves. Nothing does while the page catches up on the past, or when the person has
// asked their computer for less motion.

import { element, find } from './page.js';
import { state } from './state.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canMove = () => state.live && !calm.matches;

// Side A has the room on the left, side B the one on the right.
const towardsRoom = (side, distance) => `translateX(${side === 'A' ? '-' : ''}${distance})`;

// An accepted quote comes from the room of its side.
export function slideIn(node, side) {
  if (!canMove()) return;
  node.animate(
    [
      { transform: towardsRoom(side, '100%'), opacity: 0 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 500, easing: 'cubic-bezier(.2,.9,.25,1)' },
  );
}

// Long enough to read why it was refused.
const SHOW_REFUSED_MS = 2600;

// A refused quote comes as far as the referee, is struck out, and goes back where it came from. The
// room of its side keeps a note of it, so nothing is lost when this is not shown.
export async function sendBack(side, { claim, quote, reason }) {
  if (!canMove() || document.hidden) return;

  const slip = element(
    'li',
    // Hidden from screen readers, because the same words are announced.
    { className: `card refused ${side.toLowerCase()}`, ariaHidden: 'true' },
    element('h3', {}, claim),
    element('blockquote', {}, `“${quote}”`),
    element('strong', {}, reason),
  );
  find('#evidence').prepend(slip);
  slideIn(slip, side);
  await new Promise(resolve => setTimeout(resolve, SHOW_REFUSED_MS));

  const leaving = slip.animate(
    [{ transform: 'none' }, { transform: towardsRoom(side, '110%'), opacity: 0 }],
    { duration: 400, easing: 'ease-in', fill: 'forwards' },
  );
  await leaving.finished;
  slip.remove();
}

// The winner's room takes over the page. Calls `onArrival` at the end, or at once without motion.
export function floodPage(ruling, winner, onArrival) {
  const hasWinner = winner === 'A' || winner === 'B';
  if (!hasWinner || !canMove() || document.hidden) {
    onArrival();
    return;
  }

  // The class lays the ruling over the case, which stays visible until it is covered.
  ruling.classList.add('arriving');
  ruling.hidden = false;
  // It starts about as wide as the winner's room.
  const winnersRoom = winner === 'A' ? 'inset(0 68% 0 0)' : 'inset(0 0 0 68%)';
  const flood = ruling.animate([{ clipPath: winnersRoom }, { clipPath: 'inset(0)' }], {
    duration: 800,
    easing: 'cubic-bezier(.7,0,.2,1)',
  });
  flood.onfinish = () => {
    ruling.classList.remove('arriving');
    onArrival();
  };
}
