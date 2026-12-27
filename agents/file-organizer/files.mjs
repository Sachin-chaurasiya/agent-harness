import { link, lstat, mkdir, open, readdir, realpath, rename, rmdir, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { redactKeys } from './secrets.mjs';

const APP_DIR = import.meta.dirname;
const BATCH = 40;
const READ_BYTES = 4096;
const FALLBACK = 'Other';
const CONFIDENTIAL = 'Confidential';
const SCAN_BYTES = 10 * 1024 * 1024; // ponytail: a key past the first 10 MB is missed; stream the scan if that matters
// Finder metadata, not user files.
const JUNK = new Set(['.DS_Store', '.localized']);
// macOS shows these folders as single files; splitting one destroys it.
const PACKAGE = /\.(app|appex|bundle|framework|plugin|kext|pkg|mpkg|photoslibrary|musiclibrary|tvlibrary|imovielibrary|fcpbundle|logicx|band|rtfd|pages|numbers|key|xcodeproj|xcworkspace|playground|sparsebundle|download|scptd|workflow|scriv|pvm|utm|vmwarevm|xcarchive|xcdatamodeld|lrdata|dvdmedia|garageband|theater|oo3|graffle)$/i;
const UNREADABLE = /^\.env(?:\.(?!(?:example|sample|template)$).+)?$|\.key$/i;

export const inside = (parent, child) => {
  const rel = relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
};
export const stat = path => lstat(path).catch(error => {
  if (error.code === 'ENOENT') return null;
  throw error;
});
const isWhole = async path => PACKAGE.test(path) || Boolean(await stat(join(path, '.git')));

const REASONS = { EACCES: 'you have no permission to read or move it', EPERM: 'it is locked', ENAMETOOLONG: 'its name is too long', ENOSPC: 'the disk is full' };
const explain = error => error.code ? REASONS[error.code] ?? `file system error ${error.code}` : error.message;

// Every change is handed to the current run's journal, which is what makes undo possible. Runs never overlap.
let record = async () => {};
export const recordWith = write => {
  record = write ? entry => write(entry).catch(error => { throw Object.assign(Error(`The record that makes undo possible could not be written (${explain(error)}).`), { fatal: true }); }) : async () => {};
};
// Refuses every change from now on, so that work still going on after a stop can't move a file without a note.
export const endRecord = () => recordWith(async () => { throw Error('this run has ended'); });

export async function resolveRoot(input) {
  if (typeof input !== 'string' || !input.trim() || input.includes('\0')) throw Error('Enter a folder name.');
  const home = await realpath(homedir());
  const text = input.trim().replace(/^~(?=\/|$)/, home);
  const root = await realpath(resolve(home, text)).catch(() => { throw Error(`Folder not found: ${input}`); });
  if (!(await lstat(root)).isDirectory()) throw Error('That is a file, not a folder.');
  if (root === home || !inside(home, root)) throw Error('Choose a folder inside your home folder.');
  if (/^(Library|\..*)$/.test(relative(home, root).split(sep)[0])) throw Error('System and hidden folders cannot be organized.');
  if (inside(root, APP_DIR) || inside(APP_DIR, root)) throw Error('That folder contains this app. Choose another one.');
  for (let dir = root; dir !== home; dir = dirname(dir))
    if (await isWhole(dir)) throw Error(`${basename(dir)} is an app or a code project. Organizing it would break it.`);
  return root;
}

async function scoped(root, value) {
  if (typeof value !== 'string' || !value || value.includes('\0') || isAbsolute(value)) throw Error('Use a relative path inside the folder.');
  const parts = value.split('/').filter(part => part && part !== '.');
  if (parts.includes('..')) throw Error('Use a relative path inside the folder.');
  let current = root;
  for (const [i, part] of parts.entries()) {
    current = join(current, part);
    const info = await stat(current);
    if (i < parts.length - 1 && !info?.isDirectory()) throw Error('Parent folder not found.');
    // A Mac finds "report.txt" under "Report.TXT" too. Notes need the one name that is really on disk.
    if (info && !info.isSymbolicLink()) current = await realpath(current);
  }
  return current;
}

async function readStart(file, size) {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(Math.min(size, SCAN_BYTES)), 0, Math.min(size, SCAN_BYTES), 0);
    return buffer.subarray(0, bytesRead);
  } finally { await handle.close(); }
}

// NUL bytes are dropped so that keys in UTF-16 text are found too.
const scan = data => redactKeys(data.toString('utf8').replaceAll('\0', ''));

// Keynote presentations end in .key as well. Those are zip files.
const isSecretsFile = async (path, info) => UNREADABLE.test(basename(path))
  && !(/\.key$/i.test(path) && info.isFile() && (await readStart(path, 4)).toString('latin1') === 'PK\x03\x04');

async function confidentialReason(path) {
  const info = await lstat(path);
  if (await isSecretsFile(path, info)) return 'Its name marks it as a secrets file';
  if (!info.isFile()) return null;
  const { count } = scan(await readStart(path, info.size));
  return count ? `It contains ${count === 1 ? 'an API key' : `${count} API keys`}` : null;
}

// Compared by identity, because "confidential" and "Confidential" are the same folder on a Mac.
async function isConfidentialFolder(root, target) {
  const folder = await stat(join(root, CONFIDENTIAL));
  const top = relative(root, target).split(sep)[0];
  const info = top && await stat(join(root, top));
  return Boolean(folder && info && folder.ino === info.ino && folder.dev === info.dev);
}

// Fails with EEXIST rather than overwrite.
export async function moveExact(source, target) {
  if (await stat(target)) throw Object.assign(Error('That name is taken.'), { code: 'EEXIST' });
  if ((await lstat(source)).isFile()) {
    try {
      await link(source, target);
      try { return await unlink(source); } catch (error) {
        if (!await stat(source)) return; // already gone, so the new name is the only one left
        await unlink(target);
        throw error;
      }
    } catch (error) {
      if (!['ENOTSUP', 'EPERM', 'EOPNOTSUPP', 'EMLINK'].includes(error.code) || await stat(target)) throw error;
    }
  }
  await rename(source, target); // ponytail: relative symlinks are not rewritten and may dangle
}

// Notes every move before making it, so a crash can't leave a move that nobody knows about.
export async function noteThenMove(source, target, write) {
  const { size, mtimeMs: mtime, ino, birthtimeMs: born } = await lstat(source);
  await write({ op: 'move', from: source, to: target, size, mtime, ino, born });
  try { await moveExact(source, target); } catch (error) {
    // It didn't happen. A note in the other direction cancels the first one.
    await write({ op: 'move', from: target, to: source, size, mtime, ino, born });
    throw error;
  }
}

// One move at a time, so two files never reach for the same free name.
let moving = Promise.resolve();
function moveInto(source, directory) {
  const result = moving.then(() => moveToFreeName(source, directory));
  moving = result.catch(() => {});
  return result;
}

// A taken name becomes "name (2).ext". An app keeps its ending, or it would no longer count as one.
async function moveToFreeName(source, directory) {
  const info = await lstat(source);
  const ext = info.isDirectory() && !PACKAGE.test(source) ? '' : extname(source);
  const stem = basename(source, ext);
  for (let n = 1; ; n++) {
    const target = join(directory, n === 1 ? stem + ext : shorten(stem, ` (${n})${ext}`));
    if (await stat(target)) continue;
    try { await noteThenMove(source, target, record); } catch (error) {
      if (error.code === 'EEXIST') continue;
      throw error;
    }
    return target;
  }
}

// Disks allow 255 bytes for a name.
function shorten(stem, end) {
  const letters = [...stem];
  while (Buffer.byteLength(letters.join('') + end) > 255) letters.pop();
  return letters.join('') + end;
}

// Returns false when the folder is missing or still holds something.
export async function removeEmpty(path, note = async () => {}) {
  const info = await stat(path);
  if (!info?.isDirectory()) return false;
  const names = await readdir(path);
  if (names.some(name => !JUNK.has(name))) return false;
  await note({ op: 'rmdir', path, mode: info.mode & 0o777 });
  for (const name of names) await unlink(join(path, name));
  await rmdir(path);
  return true;
}

// What a run would touch. Reads files on this computer only; nothing is sent to a model.
export async function look(root) {
  const items = [], folders = [], deadline = Date.now() + 4000;
  let bytes = 0, checked = true;
  const walk = async dir => {
    for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
      if (JUNK.has(entry.name)) continue;
      const path = join(dir, entry.name), full = join(root, path);
      if (entry.isDirectory() && !await isWhole(full)) {
        folders.push(path);
        await walk(path);
        continue;
      }
      const item = { path };
      if (entry.isDirectory()) item.whole = PACKAGE.test(entry.name) ? 'app' : 'project';
      else if (entry.isFile()) bytes += (await lstat(full)).size;
      // Large folders get a partial check here. The run itself checks every file.
      if (Date.now() < deadline) item.secret = await confidentialReason(full).catch(() => null) ?? undefined;
      else checked = false;
      items.push(item);
    }
  };
  await walk('');
  const names = items.map(item => basename(item.path).toLowerCase());
  return { items, folders, bytes, checked, clashes: names.length - new Set(names).size };
}

// An app or a code project only works in one piece.
async function refuseInsideWhole(root, folder) {
  for (let dir = folder; dir !== root && inside(root, dir); dir = dirname(dir))
    if (await isWhole(dir)) throw Error(`This is inside ${basename(dir)}, which has to stay in one piece.`);
}

export const operations = {
  async list_directory(root, { path }) {
    const entries = (await readdir(await scoped(root, path), { withFileTypes: true })).filter(e => !JUNK.has(e.name));
    entries.sort((a, b) => b.isDirectory() - a.isDirectory() || a.name.localeCompare(b.name));
    return {
      entries: entries.slice(0, 200).map(e => ({ name: e.name, type: e.isDirectory() ? 'directory' : e.isSymbolicLink() ? 'link' : 'file' })),
      total: entries.length,
    };
  },
  async read_file(root, { path }) {
    const file = await scoped(root, path);
    const info = await lstat(file);
    if (!info.isFile()) throw Error('Not a regular file.');
    if (await isSecretsFile(file, info)) throw Error('Reading this file is not allowed. It is confidential: use move_to_confidential.');
    const data = await readStart(file, info.size);
    const { text, count } = scan(data);
    const flag = count ? { confidential: true, note: 'Contains API keys, redacted here. Use move_to_confidential.' } : {};
    const start = data.subarray(0, READ_BYTES);
    if (start.includes(0) || start.subarray(0, 5).toString() === '%PDF-') return { size: info.size, binary: true, ...flag };
    // Redaction runs before the cut, so a key that crosses it cannot leak in part.
    return { size: info.size, truncated: text.length > READ_BYTES || info.size > SCAN_BYTES, ...flag, text: text.slice(0, READ_BYTES) };
  },
  async create_subdirectory(root, { name }) {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean || clean.length > 80 || /[/\\:\0]/.test(clean) || clean.startsWith('.') || PACKAGE.test(clean)) throw Error('Use a plain folder name.');
    const target = await scoped(root, clean);
    const existing = await stat(target);
    if (existing && !existing.isDirectory()) throw Error('A file already has that name.');
    if (!existing) {
      await record({ op: 'mkdir', path: target });
      await mkdir(target, { recursive: true }); // another call may have just made it
    }
    return { directory: clean, existed: Boolean(existing) };
  },
  async remove_empty_subdirectory(root, { path }) {
    const target = await scoped(root, path);
    if (target === root) throw Error('The main folder cannot be removed.');
    await refuseInsideWhole(root, target);
    if (!(await lstat(target)).isDirectory()) throw Error('Not a folder.');
    if (!await removeEmpty(target, record)) throw Error('That folder is not empty.');
    return { removed: path };
  },
  async move_file(root, { path, directory }) {
    const source = await scoped(root, path);
    const target = await scoped(root, directory);
    await refuseInsideWhole(root, dirname(source));
    await refuseInsideWhole(root, target);
    const info = await lstat(source);
    if (info.isDirectory() && (source === root || !await isWhole(source))) throw Error('Only files can be moved.');
    if (!(await stat(target))?.isDirectory() || await isWhole(target)) throw Error('Create that subdirectory first.');
    if (dirname(source) === target) throw Error('The file is already there.');
    if (target !== root) {
      if (await isConfidentialFolder(root, target)) throw Error('Use move_to_confidential for that folder.');
      if (await confidentialReason(source)) throw Error('This file is confidential. Use move_to_confidential.');
    }
    return { moved: relative(root, await moveInto(source, target)) };
  },
  // Same rules as move_file for each one. A file that cannot move does not hold up the others.
  async move_files(root, { paths, directory }, signal) {
    if (!Array.isArray(paths) || !paths.length || paths.length > 100) throw Error('Give 1 to 100 paths.');
    const moved = {}, failed = {};
    for (const path of paths) {
      signal?.throwIfAborted();
      try { moved[path] = (await operations.move_file(root, { path, directory })).moved; } catch (error) {
        if (error.fatal) throw error;
        failed[String(path)] = explain(error);
      }
    }
    return { moved, ...(Object.keys(failed).length && { failed }) };
  },
  // Callers must have the user's approval: the harness asks for the agent, organize() asks for the app.
  async move_to_confidential(root, { path }) {
    const source = await scoped(root, path);
    await refuseInsideWhole(root, dirname(source));
    if (!await confidentialReason(source)) throw Error('This file is not confidential. Use move_file.');
    const target = join(root, CONFIDENTIAL);
    if (!await stat(target)) {
      await record({ op: 'mkdir', path: target });
      await mkdir(target, { recursive: true }); // another call may have just made it
    }
    if (!(await lstat(target)).isDirectory()) throw Error('A file named Confidential is in the way.');
    if (dirname(source) === target) throw Error('The file is already there.');
    return { moved: relative(root, await moveInto(source, target)) };
  },
};

const definition = (description, properties) => ({
  description,
  inputSchema: {
    type: 'object', additionalProperties: false, required: Object.keys(properties),
    properties: Object.fromEntries(Object.entries(properties).map(([key, text]) => [key, typeof text === 'string' ? { type: 'string', description: text } : text])),
  },
});
const definitions = {
  list_directory: definition('List one directory. Shows at most 200 entries, directories first.', { path: 'Relative path; "." is the main folder.' }),
  read_file: definition('Read the first 4,096 characters of a text file, with API keys redacted. Binary files return only their size. .env files and .key files are refused.', { path: 'Relative path.' }),
  create_subdirectory: definition('Create a subdirectory in the main folder. Safe if it already exists.', { name: 'Plain folder name, no slashes.' }),
  remove_empty_subdirectory: definition('Remove a subdirectory that has no files in it.', { path: 'Relative path.' }),
  move_file: definition('Move one file into an existing subdirectory, keeping its name. Never overwrites.', { path: 'Relative path of the file.', directory: 'Existing subdirectory name.' }),
  move_files: definition('Move many files into one existing subdirectory in a single call. Same rules as move_file. Lists any that could not be moved.', {
    paths: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 100, description: 'Relative paths of the files.' }, directory: 'Existing subdirectory name.' }),
  move_to_confidential: definition('Move one confidential file into Confidential, creating it if needed. The user is asked to approve each call.', { path: 'Relative path of the file.' }),
};

export const agentTools = {
  namespace: 'files',
  tools: Object.fromEntries(Object.entries(definitions).map(([name, tool]) => [name, {
    ...tool,
    async execute(args, context) {
      context.signal.throwIfAborted();
      // The harness hides thrown messages from the model, so return them instead.
      try {
        const root = await realpath(context.workspace);
        return await operations[name](root, args, context.signal);
      } catch (error) { return { error: explain(error) }; }
    },
  }])),
};

const unsorted = async root => {
  const found = [];
  for (const entry of await readdir(root, { withFileTypes: true }))
    if (!JUNK.has(entry.name) && (!entry.isDirectory() || await isWhole(join(root, entry.name)))) found.push(entry.name);
  return found.sort();
};

// To continue an earlier run, pass the folders it made (keep) and the files the user kept out (declined).
export async function organize(root, { emit, signal, sortBatch, ask, keep = [], declined: before = [] }) {
  let id = 0;
  const declined = new Set(before);
  const allowed = new Set();
  const secrets = [];
  const stuck = new Map(); // files that could not be read or moved, and why
  let queue = Promise.resolve();
  const decide = async path => {
    try {
      const file = await scoped(root, path);
      const name = relative(root, file);
      const reason = await confidentialReason(file);
      if (!reason || declined.has(name)) return false;
      if (allowed.has(name)) return true;
      const others = [];
      for (const other of secrets) if (other !== name && !declined.has(other) && await stat(join(root, other))) others.push(other);
      const answer = await ask({ path: name, reason, others });
      if (!answer) {
        declined.add(name);
        await record({ op: 'keep', path: file });
      }
      // "all" covers exactly the names the user was shown, not files found later.
      if (answer === 'all') for (const other of others) allowed.add(other);
      return Boolean(answer);
    } catch (error) {
      if (signal.aborted) throw error;
      return false;
    }
  };
  const approve = path => {
    const result = queue.then(() => decide(path));
    queue = result.catch(() => {});
    return result;
  };
  const pending = async () => (await unsorted(root)).filter(name => !declined.has(name) && !stuck.has(name));
  // One awkward file must not hold up the rest. Only a stop, or a record that can't be written, ends the run.
  const orLeave = async (path, work) => {
    try { return await work(); } catch (error) {
      if (signal.aborted || error.fatal) throw error;
      if (await stat(join(root, path)).catch(() => true)) stuck.set(path, explain(error));
    }
  };
  const reasonFor = name => orLeave(name, () => confidentialReason(join(root, name)));
  const act = async (name, args) => {
    signal.throwIfAborted();
    const call = { type: 'tool', id: `app-${id++}`, name, args };
    emit({ ...call, status: 'running' });
    try {
      const { moved } = await operations[name](root, args, signal);
      emit({ ...call, status: 'done', ...(moved && { moved }) });
    } catch (error) {
      emit({ ...call, status: 'failed', error: error.message });
      throw error;
    }
  };

  emit({ type: 'phase', name: 'flatten' });
  const flatten = async dir => {
    for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (JUNK.has(entry.name) || (!dir && keep.includes(entry.name))) continue;
      if (entry.isDirectory() && !await isWhole(join(root, path))) {
        await orLeave(path, () => flatten(path));
        const kept = [...stuck.keys()].some(item => inside(path, item));
        if (!kept) await orLeave(path, () => act('remove_empty_subdirectory', { path }));
      } else if (dir) await orLeave(path, () => act('move_file', { path, directory: '.' }));
    }
  };
  await flatten('');

  emit({ type: 'phase', name: 'sort' });
  for (const name of await unsorted(root)) if (await reasonFor(name)) secrets.push(name);
  for (let left = await pending(); left.length; left = await pending()) {
    signal.throwIfAborted();
    const batch = left.slice(0, BATCH);
    const confidential = [];
    for (const name of batch) if (await reasonFor(name)) confidential.push(name);
    const readable = batch.filter(name => !stuck.has(name));
    if (!readable.length) continue;
    const result = await sortBatch(readable, { confidential, approve });
    signal.throwIfAborted();
    const after = new Set(await pending());
    const missed = readable.filter(name => after.has(name));
    if (result.status !== 'completed') {
      if (missed.length === readable.length) throw Error(`${result.reason} Your files are safe in the main folder.`);
      continue;
    }
    for (const path of missed) {
      await orLeave(path, async () => {
        if (await confidentialReason(join(root, path))) {
          if (await approve(path)) await act('move_to_confidential', { path });
          return;
        }
        await act('create_subdirectory', { name: FALLBACK });
        await act('move_file', { path, directory: FALLBACK });
      });
    }
  }

  const folders = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    await orLeave(entry.name, async () => {
      const count = (await readdir(join(root, entry.name))).filter(name => !JUNK.has(name)).length;
      if (count) folders.push({ name: entry.name, count });
      else await act('remove_empty_subdirectory', { path: entry.name });
    });
  }
  const present = new Set(await unsorted(root));
  const result = { folders, declined: [...declined].filter(name => present.has(name)), stuck: [...stuck].map(([path, reason]) => ({ path, reason })) };
  emit({ type: 'done', ...result });
  return result;
}
