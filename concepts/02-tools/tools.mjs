import { lstat, mkdir, readdir, rename } from 'node:fs/promises';
import { basename, join } from 'node:path';

const text = { type: 'string' };
const object = properties => ({ type: 'object', properties, required: Object.keys(properties) });

// Never trust a path from a model. Plain names only, so it can't point outside the folder.
export const plain = name => {
  if (typeof name !== 'string' || !name || name !== basename(name) || name.startsWith('.')) throw Error(`"${name}" is not a plain name.`);
  return name;
};

export function fileTools(root) {
  const move = async (name, folder) => {
    const target = join(root, plain(folder), plain(name));
    await mkdir(join(root, folder), { recursive: true });
    // Asks the disk, because on a Mac "Report.txt" and "report.txt" are the same file.
    if (await lstat(target).catch(() => null)) throw Error(`${folder} already has a file called ${name}.`);
    await rename(join(root, name), target).catch(() => { throw Error(`There is no file called ${name}.`); });
  };

  const list_files = { description: 'List what is in the folder.', input: object({}), run: () => readdir(root) };

  return {
    // One file per call: 12 files need 12 calls, each written out by the model in full.
    small: {
      list_files,
      move_file: {
        description: 'Move one file into a folder. The folder is made if needed.',
        input: object({ name: text, folder: text }),
        run: async ({ name, folder }) => { await move(name, folder); return 'Moved.'; },
      },
    },
    // Many files per call. One bad name does not stop the rest, and the model learns which one it was.
    big: {
      list_files,
      move_files: {
        description: 'Move many files into one folder in a single call. The folder is made if needed. Reports any that could not be moved.',
        input: object({ names: { type: 'array', items: text }, folder: text }),
        run: async ({ names, folder }) => {
          if (!Array.isArray(names)) throw Error('Give the names as a list.');
          const moved = [], failed = {};
          for (const name of names) await move(name, folder).then(() => moved.push(name), error => { failed[name] = error.message; });
          return { moved, failed };
        },
      },
    },
  };
}
