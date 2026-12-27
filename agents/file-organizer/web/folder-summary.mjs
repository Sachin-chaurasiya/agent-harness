// What the page is told about a folder before anything is moved.

import { realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { look } from '../files/look.mjs';

// The page draws at most this many. The run itself covers everything.
const MAX_DRAWN = 1500;

export const home = await realpath(homedir());

// "/Users/ada/Downloads" becomes "~/Downloads".
export const withTilde = path => path.replace(home, '~');

export async function summarizeFolder(root) {
  const { items, folders, ...rest } = await look(root);

  return {
    root: withTilde(root),
    files: items.length,
    folders,
    counts: countPerTopFolder(items),
    ...rest,
    secrets: items.filter(item => item.secret).length,
    whole: items.filter(item => item.whole).length,
    items: items.slice(0, MAX_DRAWN),
  };
}

function countPerTopFolder(items) {
  const counts = {};
  for (const { path } of items) {
    if (!path.includes('/')) continue;
    const [topFolder] = path.split('/');
    counts[topFolder] = (counts[topFolder] ?? 0) + 1;
  }
  return counts;
}
