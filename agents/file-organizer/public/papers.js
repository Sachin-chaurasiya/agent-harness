// Draws one paper, and sends papers to their places. desk.js works out where those are.

import { byId, calm, element } from './page.js';
import { fileName } from './paths.js';
import { state } from './state.js';

export function paperElement({ path, kind }) {
  const name = fileName(path);
  const extension = /\.([^.]{1,8})$/.exec(name)?.[1] ?? '';
  return element(
    'div',
    { className: `paper ${kind}` },
    element('span', { textContent: name }),
    element('i'), // the drawing on it, made in app.css
    element('b', { textContent: extension.toUpperCase() }),
  );
}

export function createPaper(paper, { x, y, scale }) {
  paper.element = paperElement(paper);
  paper.element.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  byId('papers').append(paper.element);
}

// Papers leave one after another, but all of them within this time.
const LONGEST_WAIT_MS = 700;
const LONGEST_PAUSE_MS = 16;

// The timing of .paper.away in app.css: it fades just before it lands, and is removed once it has.
const FADE_AFTER_MS = 420;
const REMOVE_AFTER_MS = 650;

// Each place says which paper, and where it belongs. See findPlaces in desk.js.
export function sendPapers(places) {
  // Asking for the width makes the browser notice new papers where they come from. Without this,
  // they would appear at the end of their way.
  if (state.live) void byId('papers').offsetWidth;

  const pause = Math.min(LONGEST_PAUSE_MS, LONGEST_WAIT_MS / (places.length || 1));
  const isAnimated = state.live && !calm.matches;
  let alreadySent = 0;

  for (const place of places) {
    const paperNode = place.paper.element;
    const transform = transformFor(place);

    if (paperNode.goal !== transform) {
      paperNode.goal = transform;
      sendPaper(place, transform, isAnimated ? alreadySent * pause : 0);
      alreadySent++;
    }

    paperNode.classList.toggle('away', Boolean(place.goesAway));
    paperNode.classList.toggle('held', Boolean(place.isHeld));
    paperNode.style.zIndex = layerFor(place);
    paperNode.style.opacity = place.goesAway || place.isHidden ? 0 : 1;
  }
}

function sendPaper({ paper, goesAway }, transform, delay) {
  const paperNode = paper.element;
  paperNode.style.transitionDelay = goesAway
    ? `${delay}ms, ${delay + FADE_AFTER_MS}ms`
    : `${delay}ms`;
  paperNode.style.transform = transform;

  if (goesAway) {
    paper.element = null;
    setTimeout(() => paperNode.remove(), state.live ? delay + REMOVE_AFTER_MS : 0);
  }
}

function transformFor({ x, y, turn, scale }) {
  const position = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  return `${position} rotate(${turn.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
}

// Papers in focus lie on top. Papers on their way to a folder fly over the ones that stay.
function layerFor({ isHeld, goesAway }) {
  if (isHeld) return 3;
  return goesAway ? 2 : 0;
}
