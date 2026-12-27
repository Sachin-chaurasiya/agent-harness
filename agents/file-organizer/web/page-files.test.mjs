// What the browser may load, and that nothing outside the public folder can be reached.

import assert from 'node:assert/strict';
import { symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createFolder, home } from '../testing.mjs';
import { loadPageFiles } from './page-files.mjs';

test('the page gets its own files, and nothing from a subfolder, a link or another kind of file', async () => {
  const folder = await createFolder('page', {
    'index.html': '<p>hi</p>',
    'app.js': 'run()',
    'app.css': 'p {}',
    'notes.txt': 'not for the page',
    'parts/more.js': 'deeper()',
  });
  await writeFile(join(home, 'private.js'), 'private');
  await symlink(join(home, 'private.js'), join(folder, 'link.js'));

  const files = await loadPageFiles(folder);

  assert.deepEqual([...files.keys()].sort(), ['/', '/app.css', '/app.js', '/archivo.woff2']);
  assert.equal(files.get('/app.js').body.toString(), 'run()');
  assert.match(files.get('/').type, /text\/html/);
});
