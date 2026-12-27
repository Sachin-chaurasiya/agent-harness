// Two sets of tools for the same job, sorting files into folders. One moves a single file per call,
// the other moves many. run.mjs compares them.

import { lstat, mkdir, readdir, rename } from 'node:fs/promises';
import { basename, join } from 'node:path';

// How a tool tells the model what to fill in. The format is called JSON Schema.
const text = { type: 'string' };
const listOfTexts = { type: 'array', items: text };
const object = properties => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
});

export function fileTools(root) {
  const list_files = {
    description: 'List what is in the folder.',
    input: object({}),
    run: () => readdir(root),
  };

  return {
    small: { list_files, move_file: moveOneTool(root) },
    big: { list_files, move_files: moveManyTool(root) },
  };
}

// One file per call: 12 files need 12 calls, each written out by the model in full.
const moveOneTool = root => ({
  description: 'Move one file into a folder. The folder is made if needed.',
  input: object({ name: text, folder: text }),
  run: async ({ name, folder }) => {
    await moveFile(root, name, folder);
    return 'Moved.';
  },
});

// Many files per call. One bad name does not stop the rest, and the model learns which one it was.
const moveManyTool = root => ({
  description:
    'Move many files into one folder in a single call. The folder is made if needed. Reports any that could not be moved.',
  input: object({ names: listOfTexts, folder: text }),
  run: async ({ names, folder }) => {
    // A single name is text, and a loop over text would go through it letter by letter.
    if (!Array.isArray(names)) throw Error('Give the names as a list.');

    const moved = [];
    const failed = {};
    for (const name of names) {
      try {
        await moveFile(root, name, folder);
        moved.push(name);
      } catch (error) {
        failed[name] = error.message;
      }
    }
    return { moved, failed };
  },
});

async function moveFile(root, name, folder) {
  const target = join(root, plain(folder), plain(name));
  await mkdir(join(root, folder), { recursive: true });

  // Renaming would replace an existing file without a word, so look first.
  if (await isTaken(target)) throw Error(`${folder} already has a file called ${name}.`);
  await rename(join(root, name), target).catch(() => {
    throw Error(`There is no file called ${name}.`);
  });
}

// Never trust a path from a model. Plain names only, so it can't point outside the folder.
export function plain(name) {
  const hasText = typeof name === 'string' && name !== '';
  // basename keeps only the last part of a path, so any path with a folder in it is changed by it.
  // The dot rules out "..", and hidden files such as ".env" along with it.
  if (!hasText || name !== basename(name) || name.startsWith('.')) {
    throw Error(`"${name}" is not a plain name.`);
  }
  return name;
}

// Asks the disk, because on a Mac "Report.txt" and "report.txt" are the same file. Comparing the
// names here would miss that.
async function isTaken(path) {
  const found = await lstat(path).catch(() => null);
  return found !== null;
}
