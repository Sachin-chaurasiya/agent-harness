// Writes down every move, so that all of them can be taken back later, even after a crash.
// The journal is a plain text file with one move per line: {"from":"...","to":"..."}

import { appendFile, lstat, mkdir, readFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';

export function createJournal(file) {
  return {
    async move(from, to) {
      if (!(await exists(from))) throw Error('That file is not there.');
      if (await exists(to)) throw Error('That name is taken.');
      await mkdir(dirname(to), { recursive: true });

      // Note first, then act. A crash in between leaves a note about nothing, which undo can tell.
      // The reverse leaves a move no one knows about.
      await writeNote(file, { from, to });
      await rename(from, to);
    },

    // Puts back what it can, and says what it left alone and why.
    async undo() {
      const moves = await readNotes(file);
      const restored = [];
      const skipped = [];

      // Backwards, because a later move may depend on an earlier one.
      for (const { from, to } of moves.reverse()) {
        // The world may have changed since the move, so look at both places before every step.
        const isStillThere = await exists(to);
        const isOldPlaceTaken = await exists(from);

        // The file is where it started: a crash came before the move, or it was put back already.
        if (!isStillThere && isOldPlaceTaken) continue;

        if (!isStillThere) {
          skipped.push({ file: to, why: 'It is no longer there.' });
          continue;
        }
        // Whatever is in the old place now is newer. Moving the file back would destroy it.
        if (isOldPlaceTaken) {
          skipped.push({ file: to, why: 'Something else is in its old place.' });
          continue;
        }

        await mkdir(dirname(from), { recursive: true });
        await rename(to, from);
        restored.push(from);
      }
      return { restored, skipped };
    },
  };
}

async function writeNote(file, move) {
  // The line break comes first, so that a line a crash cut short can't swallow this one.
  // `flush` waits until the note is really on the disk. Without it, a power cut could keep the move
  // and lose the note.
  await appendFile(file, `\n${JSON.stringify(move)}`, { flush: true });
}

async function readNotes(file) {
  // The journal is made by the first move, so without a file there is nothing to undo.
  const content = await readFile(file, 'utf8').catch(() => '');
  const lines = content.split('\n').filter(line => line !== '');

  const moves = [];
  for (const line of lines) {
    try {
      moves.push(JSON.parse(line));
    } catch {
      // A crash can cut a line short. That move never happened, so there is nothing to undo.
    }
  }
  return moves;
}

// `lstat` looks at a link itself. `stat` would follow it, find nothing behind a broken link, and the
// link would be overwritten.
async function exists(path) {
  return lstat(path).then(
    () => true,
    () => false,
  );
}
