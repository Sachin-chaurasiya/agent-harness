// Draws the desk. Every file is one paper, and its path says where it belongs: loose in the pile,
// or in a folder. paint() works out the right place for every paper, and papers.js sends it there.
// The movement itself is a transition in app.css.
//
// So nothing here says "fly from A to B". Other files change the job, call draw(), and papers whose
// place has changed start to move.

import { paintFolders } from './folders.js';
import { MOST_PAPERS, cornerFor, createGrid, giveSlots, placeInPile } from './grid.js';
import { byId, calm } from './page.js';
import { createPaper, sendPapers } from './papers.js';
import { topFolder } from './paths.js';
import { state } from './state.js';

// The same heights as .pile in app.css. Its height changes with a class, so it is worked out here.
const PILE_HEIGHT = { few: 144, least: 272, most: 480, shareOfWindow: 0.44 };
const FEWER_THAN_A_PILE = 9;

// Below these widths, .small and .tiny in app.css leave out what can't be read anymore.
const SMALL_PAPER = 62;
const TINY_PAPER = 36;

let isDrawingSoon = false;

// Many events can arrive at once. They are drawn together, in the next frame.
export function draw() {
  if (isDrawingSoon) return;
  isDrawingSoon = true;

  // A hidden tab gets no animation frames, but must still show the current state when it comes
  // back.
  const soon = document.hidden ? setTimeout : requestAnimationFrame;
  soon(() => {
    isDrawingSoon = false;
    paint();
  });
}

export function paint() {
  if (!state.job || state.view === 'home') return;
  const loosePapers = [...state.job.papers.values()].filter(paper => !topFolder(paper.path));

  sizePile(loosePapers.length);
  paintFolders();
  slideFolders();

  const grid = createGrid({
    slotCount: countSlots(loosePapers.length),
    width: byId('pile').offsetWidth,
    height: pileHeight(),
  });
  sizePapers(grid);
  giveSlots(loosePapers, grid.slotCount);
  sendPapers(findPlaces(grid));
}

// Empties the desk for another folder.
export function clearPapers() {
  lastShelfTop = 0;
  byId('papers').replaceChildren();
  byId('folders').replaceChildren();
}

// ---- The size of things

function sizePile(looseCount) {
  const isRunning = state.view === 'run';
  const { classList } = byId('pile');
  classList.toggle('none', looseCount === 0 && !isRunning && !state.job.card);
  classList.toggle('few', looseCount > 0 && looseCount < FEWER_THAN_A_PILE && !isRunning);
}

function pileHeight() {
  if (byId('pile').classList.contains('few')) return PILE_HEIGHT.few;
  const wanted = Math.min(innerHeight * PILE_HEIGHT.shareOfWindow, PILE_HEIGHT.most);
  return Math.max(PILE_HEIGHT.least, wanted);
}

function countSlots(looseCount) {
  const { job, view } = state;
  const drawable = Math.max(1, Math.min(looseCount, MOST_PAPERS));

  // During a run, files are still coming out of old folders, so there is room for all of them from
  // the start. The room never shrinks either, or the pile would shuffle with every paper that
  // leaves.
  const expected = view === 'run' && !job.card ? Math.min(job.fileCount, MOST_PAPERS) : 0;
  job.mostSlots = Math.max(job.mostSlots ?? 0, drawable, expected);
  return view === 'run' ? job.mostSlots : drawable;
}

function sizePapers({ paperWidth }) {
  const layer = byId('papers');
  layer.style.setProperty('--paper-width', `${paperWidth}px`);
  layer.classList.toggle('small', paperWidth < SMALL_PAPER);
  layer.classList.toggle('tiny', paperWidth < TINY_PAPER);
}

let lastShelfTop = 0;

// When the pile gets higher or lower, the folders below it would jump. They slide instead.
function slideFolders() {
  const folders = byId('folders');
  const top = folders.offsetTop;
  const distance = lastShelfTop - top;

  if (lastShelfTop && distance !== 0 && state.live && !calm.matches) {
    folders.animate([{ translate: `0 ${distance}px` }, { translate: '0 0' }], {
      duration: 500,
      easing: 'cubic-bezier(.2, .9, .25, 1)',
    });
  }
  lastShelfTop = top;
}

// ---- Where each paper goes

// A paper as wide as this looks right going in and out of a folder.
const WIDTH_IN_FOLDER = 56;
// How far below the top of a folder its papers go in.
const FOLDER_OPENING = 34;

const HELD_PAPER = { width: 150, shareOfPile: 0.55, distance: 165 };

// Returns every paper that is on the screen, with the place it belongs in. Papers that should
// appear are created here, at the place they come from.
function findPlaces(grid) {
  const places = [];
  let appearedFromFolders = 0;

  for (const paper of state.job.papers.values()) {
    const folderName = topFolder(paper.path);
    if (!folderName) {
      const place = placeOnDesk(paper, grid);
      if (place) places.push({ paper, ...place });
      continue;
    }

    const folderElement = state.job.shelf.get(folderName)?.element;
    const opening = folderElement && openingOf(folderElement, grid);

    // Before and After move papers from one folder to another, so they come out to be seen.
    const changesFolder = paper.lastFolder && paper.lastFolder !== folderElement;
    if (!paper.element && state.live && opening && paper.lastOpening && changesFolder) {
      if (appearedFromFolders < MOST_PAPERS) createPaper(paper, paper.lastOpening);
      appearedFromFolders++;
    }

    if (paper.element && opening) places.push({ paper, ...opening, turn: 0, goesAway: true });
    paper.slot = -1;
    paper.lastOpening = opening;
    paper.lastFolder = folderElement;
  }
  return places;
}

// The place of a paper that is in no folder, or nothing if there is no room to draw it.
function placeOnDesk(paper, grid) {
  const isHeld = state.job.focus.includes(paper.path);
  if (paper.slot < 0 && !isHeld) {
    paper.element?.remove();
    paper.element = null;
    return null;
  }

  if (!paper.element) {
    const aboveTheDesk = { x: grid.width / 2 - grid.paperWidth / 2, y: -80, scale: 0.3 };
    createPaper(paper, paper.lastOpening ?? aboveTheDesk);
    // It comes out of a folder, so it fades in on the way.
    if (paper.lastOpening) paper.element.style.opacity = 0;
  }
  paper.lastFolder = null;

  const cardPaper = paper.path === state.job.card?.path && byId('card').querySelector('.paper');
  if (cardPaper) return placeUnderCard(cardPaper, grid);
  if (isHeld) return placeInFocus(paper, grid);
  return placeInPile(grid, paper.slot);
}

// The card draws this file itself. Keep the real one underneath, so it leaves from there.
function placeUnderCard(cardPaper, grid) {
  const desk = byId('papers').getBoundingClientRect();
  const shown = cardPaper.getBoundingClientRect();
  const middle = {
    x: shown.left - desk.left + shown.width / 2,
    y: shown.top - desk.top + shown.height / 2,
  };
  return {
    ...cornerFor(middle, grid.paperWidth),
    scale: shown.width / grid.paperWidth,
    turn: 0,
    isHeld: true,
    isHidden: true,
  };
}

// The files the AI is looking at lie large and side by side in the middle of the pile.
function placeInFocus(paper, grid) {
  const { focus } = state.job;
  const fromCenter = focus.indexOf(paper.path) - (focus.length - 1) / 2;
  const distance = Math.min(HELD_PAPER.distance, grid.width / focus.length);
  const middle = { x: grid.width / 2 + fromCenter * distance, y: grid.height / 2 };
  const width = Math.min(HELD_PAPER.width, grid.height * HELD_PAPER.shareOfPile);
  return {
    ...cornerFor(middle, grid.paperWidth),
    scale: width / grid.paperWidth,
    turn: 0,
    isHeld: true,
  };
}

function openingOf(folderElement, grid) {
  // Offsets ignore transforms, so a folder that is still moving is measured where it will end up.
  const middle = {
    x: folderElement.offsetLeft + folderElement.offsetWidth / 2,
    y: byId('folders').offsetTop + folderElement.offsetTop + FOLDER_OPENING,
  };
  return {
    ...cornerFor(middle, grid.paperWidth),
    scale: Math.min(1, WIDTH_IN_FOLDER / grid.paperWidth),
  };
}
