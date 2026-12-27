// The files of the web page, read once when the server starts.
//
// Only what is in this list can be asked for. The server never turns an address into a file name, so no
// address can lead out of the public folder, for example to the .env file with the keys.

import { readdir, readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const FOLDER = new URL('public/', import.meta.url);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
};

// Returns the files by address, such as "/app.js".
export async function loadPublicFiles() {
  const files = {};
  for (const name of await readdir(FOLDER)) {
    const type = TYPES[extname(name)];
    if (!type) continue;
    const address = name === 'index.html' ? '/' : `/${name}`;
    files[address] = { type, body: await readFile(new URL(name, FOLDER)) };
  }
  return files;
}
