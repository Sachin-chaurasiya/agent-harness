// What the page knows right now. Everything that more than one file needs is kept here.

export const state = {
  // False while the page catches up on what already happened. Until then nothing moves or waits.
  live: false,

  // True for the made-up chat. Then nobody has to type, and the page leaves time to read.
  isExample: false,

  // Every item of Ada by its id, such as "1001-1": { name, price }.
  items: new Map(),
};

export const dollars = cents => `$${(cents / 100).toFixed(2)}`;
