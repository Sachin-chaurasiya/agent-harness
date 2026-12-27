// Works out where loose papers lie in the pile: an uneven grid that fits the space, whether there
// are 3 papers or 260. Only sums here. desk.js does the drawing.

// More papers than this look like noise. The rest appear as these are put away.
export const MOST_PAPERS = 260;

// A paper is 1.28 times as high as it is wide, as .paper in app.css says. This is half of that.
const HALF_HEIGHT = 0.64;

const LARGEST_PAPER = 92;
const SMALLEST_PAPER = 20;
// How much of its cell a paper fills. The rest is the space between papers.
const SHARE_OF_CELL_WIDTH = 0.86;
const SHARE_OF_CELL_HEIGHT = 0.7;
// Papers are taller than wide, so a few more columns than rows use the space better.
const EXTRA_COLUMNS = 1.2;

// How far a paper may lie from the middle of its cell, and how far it may be turned.
const LOOSE_WIDTH = 0.12;
const LOOSE_HEIGHT = 0.1;
const LARGEST_TURN = 7;

export function createGrid({ slotCount, width, height }) {
  const wantedColumns = Math.sqrt(((slotCount * width) / height) * EXTRA_COLUMNS);
  const columns = Math.max(1, Math.ceil(wantedColumns));
  const rows = Math.ceil(slotCount / columns);
  const cellWidth = width / columns;
  const cellHeight = height / rows;

  const widthThatFits = Math.min(
    cellWidth * SHARE_OF_CELL_WIDTH,
    cellHeight * SHARE_OF_CELL_HEIGHT,
    LARGEST_PAPER,
  );
  const paperWidth = Math.round(Math.max(SMALLEST_PAPER, widthThatFits));
  return { slotCount, width, height, columns, cellWidth, cellHeight, paperWidth };
}

export function placeInPile(grid, slot) {
  const column = slot % grid.columns;
  const row = Math.floor(slot / grid.columns);
  const middle = {
    x: (column + 0.5) * grid.cellWidth,
    y: (row + 0.5) * grid.cellHeight,
  };
  const corner = cornerFor(middle, grid.paperWidth);

  return {
    x: corner.x + unevenness(slot, 2) * grid.cellWidth * LOOSE_WIDTH,
    y: corner.y + unevenness(slot, 3) * grid.cellHeight * LOOSE_HEIGHT,
    turn: unevenness(slot, 1) * LARGEST_TURN,
    scale: 1,
  };
}

// Papers are placed by their top left corner. This gives the corner for a paper around a point.
export function cornerFor(middle, paperWidth) {
  return { x: middle.x - paperWidth / 2, y: middle.y - paperWidth * HALF_HEIGHT };
}

// Between -1 and 1, and looks random. But it is the same every time for the same slot, so papers do
// not jump about when the desk is drawn again. The large numbers only serve to scatter the result.
function unevenness(slot, which) {
  return (Math.sin(slot * 12.9898 + which * 78.233) * 43758.5453) % 1;
}

// Gives every loose paper a slot of its own. A paper keeps the slot it has, so it stays in place.
// When the pile is full, the papers that are left keep -1, which means "not drawn".
export function giveSlots(papers, slotCount) {
  const isInGrid = slot => slot >= 0 && slot < slotCount;
  const taken = new Set(papers.map(paper => paper.slot).filter(isInGrid));
  const alreadyGiven = new Set();
  let nextFree = 0;

  for (const paper of papers) {
    // The grid can shrink, and two papers can end up asking for the same slot.
    if (paper.slot >= slotCount || alreadyGiven.has(paper.slot)) paper.slot = -1;

    if (paper.slot < 0) {
      while (taken.has(nextFree)) nextFree++;
      if (nextFree < slotCount) {
        paper.slot = nextFree;
        taken.add(nextFree);
      }
    }
    alreadyGiven.add(paper.slot);
  }
}
