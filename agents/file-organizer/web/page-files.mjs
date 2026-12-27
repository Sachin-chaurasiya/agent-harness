// The files that make up the page.
//
// They are read once, when the app starts, and kept in a list. A request can only get what is on that
// list, so no address, however strange, can reach another file on the disk.

import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { APP_DIR } from '../settings.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

const FONT = 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2';

/**
 * @param {string} [directory]
 * @returns {Promise<Map<string, { body: Buffer, type: string }>>} Each file by its address.
 */
export async function loadPageFiles(directory = join(APP_DIR, 'public')) {
  const files = new Map();

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const type = TYPES[extname(entry.name)];
    // Links and subfolders are left out, because they could lead outside this folder.
    if (!type || !entry.isFile()) continue;

    const address = entry.name === 'index.html' ? '/' : `/${entry.name}`;
    files.set(address, { body: await readFile(join(directory, entry.name)), type });
  }

  files.set('/archivo.woff2', { body: await readFile(join(APP_DIR, FONT)), type: 'font/woff2' });
  return files;
}
