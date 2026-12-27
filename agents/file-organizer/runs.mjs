import { appendFile, mkdir, readFile, readdir, unlink } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { inside, noteThenMove, removeEmpty, stat } from './files.mjs';

// One file per run: a header, then every change in order, each noted before it is made, then how it ended. Undo replays it backwards.
export function runStore(directory) {
  const file = id => join(directory, `${id}.jsonl`);
  const append = (id, entry) => appendFile(file(id), JSON.stringify({ time: Date.now(), ...entry }) + '\n');

  async function read(id) {
    if (!/^[\w-]+$/.test(id)) throw Error('Unknown run.');
    const text = await readFile(file(id), 'utf8').catch(() => { throw Error('Unknown run.'); });
    // A crash can cut the last line short.
    const entries = text.split('\n').flatMap(line => { try { return line ? [JSON.parse(line)] : []; } catch { return []; } });
    const [header, ...ops] = entries;
    // A continued run has several ends. Only one after the last start counts.
    const ends = ops.filter(op => op.op === 'end');
    const end = ops.findLastIndex(op => op.op === 'end') > ops.findLastIndex(op => op.op === 'resume') ? ends.at(-1) : undefined;
    const undone = ops.findLast(op => op.op === 'undone');
    // Where each file is now, and where it was before the run.
    const moved = new Map();
    for (const { op, from, to, size, mtime } of ops) {
      if (op !== 'move') continue;
      const first = moved.get(from)?.from ?? from;
      moved.delete(from);
      moved.set(to, { from: first, last: from, size, mtime });
    }
    const existed = new Map();
    for (const { op, path } of ops) if ((op === 'mkdir' || op === 'rmdir') && !existed.has(path)) existed.set(path, op === 'rmdir');
    const made = new Set();
    for (const { op, path } of ops) if (op === 'mkdir') made.add(path); else if (op === 'rmdir') made.delete(path);
    return { id, seconds: ends.reduce((sum, op) => sum + (op.seconds ?? 0), 0), keep: [...made].map(path => relative(header.root, path)),
      declined: ops.filter(op => op.op === 'keep').map(op => relative(header.root, op.path)), root: header.root, started: header.time, end, undone, moved, existed };
  }

  async function list() {
    const names = await readdir(directory).catch(() => []);
    const runs = await Promise.all(names.filter(name => name.endsWith('.jsonl')).map(name => read(name.slice(0, -6)).catch(() => null)));
    const sorted = runs.filter(run => run?.root).sort((a, b) => b.started - a.started).slice(0, 50);
    return sorted.map((run, index) => {
      const changed = [...run.moved].filter(([to, { from }]) => to !== from).length;
      const later = sorted.slice(0, index).some(other => !other.undone && other.moved.size && (inside(run.root, other.root) || inside(other.root, run.root)));
      // Not "changed > 0": an undo cut off at its last step has every file back, but folders still to tidy.
      const undoable = !run.undone && run.moved.size > 0, canUndo = undoable && !later;
      return { id: run.id, root: run.root, started: run.started, status: run.end?.status ?? 'interrupted', seconds: run.seconds,
        folders: run.end?.folders ?? [], changed, undone: Boolean(run.undone), skipped: run.undone?.skipped?.length ?? 0,
        canUndo, canContinue: canUndo && run.end?.status !== 'done', blocked: undoable && later };
    });
  }

  // After a crash, a note may tell of a move that never happened, or only half did. This makes the notes true again.
  async function settle(id) {
    for (const [at, { last, size, mtime }] of (await read(id)).moved) {
      const [here, there] = await Promise.all([stat(at), stat(last)]);
      if (!here && there) await append(id, { op: 'move', from: at, to: last, size, mtime });
      // The same file under two names: only its old name is still to be removed.
      else if (here?.isFile() && here.nlink > 1 && here.ino === there?.ino && here.dev === there.dev) await unlink(last);
    }
  }

  async function undo(id) {
    if (!(await list()).find(item => item.id === id)?.canUndo) throw Error('This run can no longer be undone.');
    await settle(id);
    const run = await read(id);
    const skipped = [], restored = [];
    let pending = [];
    const skip = (item, reason) => skipped.push({ path: item.at, reason });
    for (const [at, { from, size, mtime }] of run.moved) {
      if (at === from) continue;
      const item = { at, start: at, from };
      const info = await stat(at);
      if (!info) skip(item, 'It is no longer where the run left it.');
      else if (info.isFile() && (info.size !== size || info.mtimeMs !== mtime)) skip(item, 'It was edited after the run.');
      else pending.push(item);
    }
    const move = async (item, to) => {
      await noteThenMove(item.at, to, entry => append(id, entry));
      item.at = to;
    };
    const makeFolder = async path => {
      if (await stat(path)) return;
      await append(id, { op: 'mkdir', path });
      await mkdir(path, { recursive: true });
    };
    while (pending.length) {
      const waiting = [];
      for (const item of pending) {
        try {
          if (await stat(item.from)) { waiting.push(item); continue; }
          await makeFolder(dirname(item.from));
          await move(item, item.from);
          restored.push({ from: item.start, to: item.from });
        } catch (error) { item.error = error.code; waiting.push(item); }
      }
      if (waiting.length === pending.length) {
        // Files can sit in each other's old places. Step one aside to free the rest.
        const taken = new Set(waiting.map(item => item.from));
        const blocker = waiting.find(item => taken.has(item.at) && !item.aside);
        if (!blocker) { for (const item of waiting) skip(item, item.error ? `It could not be moved (${item.error}).` : 'Something else is in its old place.'); break; }
        blocker.aside = true;
        await move(blocker, `${blocker.at}.undo-${id.slice(0, 8)}`);
      }
      pending = waiting;
    }
    for (const [path, before] of run.existed) if (before) await makeFolder(path).catch(() => {});
    for (const [path, before] of [...run.existed].reverse())
      if (!before) await removeEmpty(path, entry => append(id, entry)).catch(() => {});
    await append(id, { op: 'undone', restored: restored.length, skipped });
    return { root: run.root, restored, skipped };
  }

  return {
    list, undo,
    async start(id, root) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await append(id, { root });
      return entry => append(id, entry);
    },
    async resume(id) {
      if (!(await list()).find(item => item.id === id)?.canContinue) throw Error('This run can no longer be continued.');
      await settle(id);
      const { keep, declined } = await read(id);
      return { keep, declined, write: entry => append(id, entry) };
    },
    async moves(id) {
      const { root, moved } = await read(id);
      return [...moved].filter(([to, { from }]) => to !== from).map(([to, { from }]) => ({ from: from.slice(root.length + 1), to: to.slice(root.length + 1) }));
    },
    root: async id => (await read(id)).root,
  };
}
