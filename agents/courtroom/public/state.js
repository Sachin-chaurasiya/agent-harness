// What the page knows right now. Everything that more than one file needs is kept here.

export const state = {
  // From the app: which keys are missing, and the question of the made-up case.
  setup: null,

  // The case on the page: its question, the names of the two sides, the accepted points by id, and
  // what the person added between the rounds.
  case: null,

  // False while the page catches up on what already happened. Until then nothing moves, and nothing
  // is read out.
  live: false,
};

export function nameOf(side) {
  const [nameA, nameB] = state.case.sides;
  return side === 'A' ? nameA : nameB;
}
