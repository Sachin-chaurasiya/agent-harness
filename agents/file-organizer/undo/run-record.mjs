// The record of a run on disk: how it is written, and what can be read back from it.
//
// One file per run, with one note per line: first the folder, then every change in order, each noted
// before it is made, then how it ended. Undo adds its own changes to the same file. The notes are:
//
//   { root }                                      the first line: which folder this run is about
//   { op: 'move', from, to, size, mtime, ino, born }
//   { op: 'mkdir', path }
//   { op: 'rmdir', path, mode }
//   { op: 'keep', path }                          the person said no to moving this file
//   { op: 'resume' }                              the run was continued
//   { op: 'end', status, seconds, folders }
//   { op: 'undone', restored, skipped }

import { appendFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';

const ENDING = '.jsonl';

export function createRecords(directory) {
  const file = id => join(directory, id + ENDING);

  async function create(id, root) {
    // Only this user may look inside: the records name every file that was moved.
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await append(id, { root });
  }

  function append(id, note) {
    const line = JSON.stringify({ time: Date.now(), ...note });
    // The line break comes first, so a line that a crash cut short can't swallow this one.
    return appendFile(file(id), `\n${line}`);
  }

  async function read(id) {
    // The id comes from the page. Without this it could point at any file on the disk.
    if (!/^[\w-]+$/.test(id)) throw Error('Unknown run.');

    const text = await readFile(file(id), 'utf8').catch(() => {
      throw Error('Unknown run.');
    });
    return describeRun(id, text.split('\n').flatMap(parseLine));
  }

  async function ids() {
    const names = await readdir(directory).catch(() => []);
    return names.filter(name => name.endsWith(ENDING)).map(name => name.slice(0, -ENDING.length));
  }

  return { create, append, read, ids };
}

// Returns the note in a list, or an empty list if there is none.
function parseLine(line) {
  if (!line) return [];
  try {
    return [JSON.parse(line)];
  } catch {
    // A crash can cut a line short.
    return [];
  }
}

function describeRun(id, [header, ...notes]) {
  const root = header.root;
  const ends = notes.filter(note => note.op === 'end');
  const declined = notes.filter(note => note.op === 'keep');

  return {
    id,
    root,
    started: header.time,
    // How it ended, or undefined if it never did.
    end: currentEnd(notes),
    // The note that an undo leaves when it is finished, or undefined.
    undone: notes.findLast(note => note.op === 'undone'),
    // A continued run has worked more than once.
    seconds: ends.reduce((sum, end) => sum + (end.seconds ?? 0), 0),

    // For continuing: the folders this run made, and the files the person kept out.
    keep: foldersMade(notes).map(path => relative(root, path)),
    declined: declined.map(note => relative(root, note.path)),

    // For undo.
    moved: whereFilesWent(notes),
    existedBefore: foldersBefore(notes),
    modes: accessSettings(notes),
  };
}

// A continued run has several ends. Only one after the last start counts.
function currentEnd(notes) {
  const lastEnd = notes.findLastIndex(note => note.op === 'end');
  const lastStart = notes.findLastIndex(note => note.op === 'resume');
  return lastEnd > lastStart ? notes[lastEnd] : undefined;
}

// Where each file is now, and where it was before the run. A file usually moves twice: out of its old
// folder, and into its new one. `from` skips the places in between, `last` is the one just before.
function whereFilesWent(notes) {
  const moved = new Map();
  for (const { op, from, to, size, mtime, ino, born } of notes) {
    if (op !== 'move') continue;
    const first = moved.get(from)?.from ?? from;
    moved.delete(from);
    moved.set(to, { from: first, last: from, size, mtime, ino, born });
  }
  return moved;
}

// For every folder that was made or removed: was it there before the run? The first note tells. A
// folder can only be removed if it was there, and only be made if it wasn't.
function foldersBefore(notes) {
  const existed = new Map();
  for (const { op, path } of notes) {
    const isFolderNote = op === 'mkdir' || op === 'rmdir';
    if (isFolderNote && !existed.has(path)) existed.set(path, op === 'rmdir');
  }
  return existed;
}

// The access settings each folder had when it was first removed.
function accessSettings(notes) {
  const modes = new Map();
  for (const { op, path, mode } of notes) {
    if (op === 'rmdir' && !modes.has(path)) modes.set(path, mode);
  }
  return modes;
}

function foldersMade(notes) {
  const made = new Set();
  for (const { op, path } of notes) {
    if (op === 'mkdir') made.add(path);
    if (op === 'rmdir') made.delete(path);
  }
  return [...made];
}
