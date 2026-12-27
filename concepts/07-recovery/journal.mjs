import { appendFile, mkdir, readFile, rename, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

const exists = path => stat(path).then(() => true, () => false);

// Writes down every move, so that all of them can be taken back later, even after a crash.
export function createJournal(file) {
  return {
    async move(from, to) {
      if (!await exists(from)) throw Error('That file is not there.');
      if (await exists(to)) throw Error('That name is taken.');
      await mkdir(dirname(to), { recursive: true });
      // Note first, then act. A crash in between leaves a note about nothing, which undo can tell. The reverse leaves a move no one knows about.
      // The line break comes first, so that a line a crash cut short can't swallow this one.
      await appendFile(file, `\n${JSON.stringify({ from, to })}`);
      await rename(from, to);
    },
    async undo() {
      const lines = (await readFile(file, 'utf8').catch(() => '')).split('\n').filter(Boolean);
      const moves = [];
      for (const line of lines) {
        // A crash can cut a line short. That move never happened, so there is nothing to undo.
        try { moves.push(JSON.parse(line)); } catch {}
      }
      const restored = [], skipped = [];
      // Backwards, because a later move may depend on an earlier one.
      for (const { from, to } of moves.reverse()) {
        if (!await exists(to)) {
          if (!await exists(from)) skipped.push({ file: to, why: 'It is no longer there.' });
          continue;
        }
        if (await exists(from)) { skipped.push({ file: to, why: 'Something else is in its old place.' }); continue; }
        await mkdir(dirname(from), { recursive: true });
        await rename(to, from);
        restored.push(from);
      }
      return { restored, skipped };
    },
  };
}
