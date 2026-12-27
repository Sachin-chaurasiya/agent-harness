// Decides whether a file is confidential, by its name or by the keys inside it.
//
// The app does this itself, on this computer. The model never decides it, and never sees the keys.

import { lstat, open } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { statOrNull } from './paths.mjs';
import { redactKeys } from './secrets.mjs';

export const CONFIDENTIAL_FOLDER = 'Confidential';

// Known limit: a key past the first 10 MB is missed; stream the scan if that matters.
export const SCAN_BYTES = 10 * 1024 * 1024;

// ".env", ".env.local" and the like, but not ".env.example", which is made to be shared.
const ENV_FILE = /^\.env(?:\.(?!(?:example|sample|template)$).+)?$/i;
const KEY_FILE = /\.key$/i;
// Every zip file starts with these four characters.
const ZIP_START = 'PK\x03\x04';

// Says why a file is confidential, or returns null if it is not.
export async function confidentialReason(path) {
  const info = await lstat(path);
  if (await isSecretsFile(path, info)) return 'Its name marks it as a secrets file';
  if (!info.isFile()) return null;

  const { count } = cutOutKeys(await readStart(path, info.size));
  if (count === 0) return null;
  return `It contains ${count === 1 ? 'an API key' : `${count} API keys`}`;
}

// A file that is confidential whatever it says, so it is never even opened for the model.
export async function isSecretsFile(path, info) {
  if (ENV_FILE.test(basename(path))) return true;
  if (!KEY_FILE.test(path)) return false;
  return !(await isKeynote(path, info));
}

// Keynote presentations end in .key as well. Those are zip files.
async function isKeynote(path, info) {
  if (!info.isFile()) return false;
  const start = await readStart(path, ZIP_START.length);
  return start.toString('latin1') === ZIP_START;
}

// Reads a file from the start, but never more than SCAN_BYTES.
export async function readStart(path, size) {
  const length = Math.min(size, SCAN_BYTES);
  const handle = await open(path);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(length), 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

// Returns the text without its keys, and how many there were.
export function cutOutKeys(data) {
  // UTF-16 text has an empty byte between the letters. With those removed, keys in it are
  // found too.
  const text = data.toString('utf8').replaceAll('\0', '');
  return redactKeys(text);
}

// Compared by identity, because "confidential" and "Confidential" are the same folder on a Mac.
export async function isConfidentialFolder(root, target) {
  const [topFolder] = relative(root, target).split(sep);
  if (!topFolder) return false;

  const confidential = await statOrNull(join(root, CONFIDENTIAL_FOLDER));
  const chosen = await statOrNull(join(root, topFolder));
  if (!confidential || !chosen) return false;
  return confidential.ino === chosen.ino && confidential.dev === chosen.dev;
}
