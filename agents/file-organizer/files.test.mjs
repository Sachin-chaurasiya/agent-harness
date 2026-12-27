import assert from 'node:assert/strict';
import { appendFile, chmod, link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const home = await realpath(await mkdtemp(join(tmpdir(), 'organizer-test-')));
process.env.HOME = home;
const { redactKeys } = await import('./secrets.mjs');
const { createPreferences } = await import('./preferences.mjs');
const { runStore } = await import('./runs.mjs');
const { agentTools, endRecord, look, operations, organize, recordWith, resolveRoot } = await import('./files.mjs');

async function fixture(name, files) {
  const root = join(home, name);
  await mkdir(root);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}
const run = (root, sortBatch, events = [], ask = () => assert.fail('unexpected approval request')) =>
  organize(root, { emit: event => events.push(event), signal: new AbortController().signal, sortBatch, ask });

test('flattens without losing same-named files, keeps apps and code projects whole, and sorts what the agent missed', async () => {
  const root = await fixture('messy', {
    'a.txt': 'top', 'one/a.txt': 'one', 'one/two/a.txt': 'two', 'one/.DS_Store': 'x',
    'one/Tool.app/Contents/run': 'app', 'repo/.git/HEAD': 'ref', 'repo/src/x.js': 'code',
  });
  await mkdir(join(root, 'empty/deeper'), { recursive: true });
  let seen;
  const events = [];
  await run(root, async names => {
    seen = names;
    await operations.create_subdirectory(root, { name: 'Notes' });
    await operations.move_file(root, { path: 'a.txt', directory: 'Notes' });
    return { status: 'completed' };
  }, events);
  assert.deepEqual(seen, ['Tool.app', 'a (2).txt', 'a (3).txt', 'a.txt', 'repo']);
  assert.deepEqual((await readdir(root)).sort(), ['Notes', 'Other']);
  assert.deepEqual((await readdir(join(root, 'Other'))).sort(), ['Tool.app', 'a (2).txt', 'a (3).txt', 'repo']);
  const texts = await Promise.all(['Notes/a.txt', 'Other/a (2).txt', 'Other/a (3).txt'].map(p => readFile(join(root, p), 'utf8')));
  assert.deepEqual(texts.sort(), ['one', 'top', 'two']);
  assert.equal(await readFile(join(root, 'Other/Tool.app/Contents/run'), 'utf8'), 'app');
  assert.equal(await readFile(join(root, 'Other/repo/src/x.js'), 'utf8'), 'code');
  assert.deepEqual(events.at(-1).folders.map(f => f.count).sort(), [1, 4]);
});

test('a model failure leaves the files in place instead of dumping them in Other', async () => {
  const root = await fixture('failing', { 'x/a.txt': 'a' });
  await assert.rejects(run(root, async () => ({ status: 'failed', reason: 'authentication' })), /authentication/);
  assert.deepEqual(await readdir(root), ['a.txt']);
});

test('files left when a round hits its step limit get another round instead of going to Other', async () => {
  const root = await fixture('limited', { 'a.txt': 'a', 'b.txt': 'b', 'c.txt': 'c' });
  const rounds = [];
  await run(root, async names => {
    rounds.push(names);
    await operations.create_subdirectory(root, { name: 'Notes' });
    for (const path of rounds.length === 1 ? names.slice(0, 1) : names) await operations.move_file(root, { path, directory: 'Notes' });
    return rounds.length === 1 ? { status: 'limited', reason: 'model_call_limit' } : { status: 'completed' };
  });
  assert.deepEqual(rounds, [['a.txt', 'b.txt', 'c.txt'], ['b.txt', 'c.txt']]);
  assert.deepEqual(await readdir(root), ['Notes']);
});

test('tools cannot leave the folder, follow links, read likely secrets or remove full folders', async () => {
  const root = await fixture('scope', { 'in.txt': 'in', 'Docs/b.txt': 'b', '.env': 'KEY=1' });
  await writeFile(join(home, 'outside.txt'), 'private');
  await symlink(join(home, 'outside.txt'), join(root, 'link.txt'));
  await symlink(home, join(root, 'up'));
  for (const path of ['../outside.txt', join(home, 'outside.txt'), 'link.txt', 'up/outside.txt', '.env'])
    await assert.rejects(operations.read_file(root, { path }), undefined, path);
  await assert.rejects(operations.move_file(root, { path: 'in.txt', directory: 'up' }));
  await assert.rejects(operations.move_file(root, { path: 'in.txt', directory: '..' }));
  await assert.rejects(operations.remove_empty_subdirectory(root, { path: 'Docs' }), /not empty/);
  await assert.rejects(operations.remove_empty_subdirectory(root, { path: '.' }));
  assert.equal(await readFile(join(root, 'in.txt'), 'utf8'), 'in');
});

test('refuses folders that are unsafe to flatten', async () => {
  await fixture('Downloads', { 'a.txt': 'a' });
  await fixture('project', { '.git/HEAD': 'ref', 'src/a.js': 'a' });
  await mkdir(join(home, 'Library/Mail'), { recursive: true });
  assert.equal(await resolveRoot('Downloads/'), join(home, 'Downloads'));
  assert.equal(await resolveRoot('~/Downloads'), join(home, 'Downloads'));
  for (const bad of ['', '~', '/', '/etc', '..', 'Library/Mail', 'project/src', 'missing'])
    await assert.rejects(resolveRoot(bad), undefined, bad);
});

// Built at run time so that secret scanners do not flag this file.
const fill = (prefix, length) => prefix + 'a1B2c3D4e5F6g7H8i9J0'.repeat(5).slice(0, length);
const keys = {
  anthropic: fill('sk-' + 'ant-api03-', 60), openai: fill('sk-' + 'proj-', 40), stripe: fill('sk_' + 'live_', 24),
  aws: 'AKIA' + 'ABCDEFGHIJ234567', github: fill('gh' + 'p_', 36), google: fill('AI' + 'za', 35),
  slack: 'xox' + 'b-123456789012-abcdef', jwt: ['ey' + 'JhbGciOiJI', 'ey' + 'JzdWIiOiIx', 'c2lnbmF0dXJl'].join('.'),
};

test('a file full of half-written secrets is checked quickly', () => {
  const started = Date.now();
  redactKeys('secret='.repeat(30_000));
  assert.ok(Date.now() - started < 1000, `took ${Date.now() - started} ms`);
});

test('redacts every known key and assigned secrets, and leaves ordinary text alone', () => {
  for (const [name, key] of Object.entries(keys)) {
    const { text, count } = redactKeys(`before ${key} middle ${key} after`);
    assert.equal(count, 2, name);
    assert.equal(text, 'before [REDACTED] middle [REDACTED] after', name);
  }
  const value = 'zZ9' + 'x7'.repeat(12);
  for (const line of [`API_KEY=${value}`, `"apiKey": "${value}"`, `my api key is ${value}`, `AWS_SECRET_ACCESS_KEY = ${value}`, `Authorization: Bearer ${value}`]) {
    const { text, count } = redactKeys(line);
    assert.equal(count, 1, line);
    assert.ok(!text.includes(value), line);
  }
  const pem = '-----BEGIN RSA ' + 'PRIVATE KEY-----\nabc\n';
  assert.equal(redactKeys(pem + '-----END RSA ' + 'PRIVATE KEY-----').text, '[REDACTED]');
  assert.equal(redactKeys(pem).text, '[REDACTED]');
  for (const line of ['risk-management-framework-for-2026-planning', 'apiKey: process.env.ANTHROPIC_API_KEY', 'API_KEY=your-api-key-goes-here', 'The secret is to whisk the eggs well', 'Flight XX117, ref TEST01'])
    assert.deepEqual(redactKeys(line), { text: line, count: 0 });
});

test('read_file refuses .env and .key files, and never returns any part of a key', async () => {
  const edge = 'x'.repeat(4080) + ' ' + keys.anthropic;
  const root = await fixture('reading', { '.env': 'A=1', 'server.key': 'k', 'SERVER.KEY.txt': 'plain', 'edge.txt': edge, 'late.txt': 'y'.repeat(9000) + ' ' + keys.github });
  await writeFile(join(root, 'wide.txt'), Buffer.from(`key ${keys.aws}`, 'utf16le'));
  for (const path of ['.env', 'server.key']) await assert.rejects(operations.read_file(root, { path }), /not allowed/);
  assert.equal((await operations.read_file(root, { path: 'SERVER.KEY.txt' })).text, 'plain');
  for (const path of ['edge.txt', 'late.txt', 'wide.txt']) {
    const result = await operations.read_file(root, { path });
    assert.equal(result.confidential, true, path);
    assert.ok(!JSON.stringify(result).includes('sk-ant'), path);
  }
});

test('move_file cannot be used to get around the approval step', async () => {
  const root = await fixture('bypass', { 'keys.txt': keys.stripe, 'plain.txt': 'hello', 'Docs/x.txt': 'x', 'Confidential/old.txt': 'x' });
  await assert.rejects(operations.move_file(root, { path: 'keys.txt', directory: 'Docs' }), /confidential/);
  for (const directory of ['Confidential', 'confidential', './Confidential/'])
    for (const path of ['keys.txt', 'plain.txt'])
      await assert.rejects(operations.move_file(root, { path, directory }), undefined, `${path} ${directory}`);
  await assert.rejects(operations.move_to_confidential(root, { path: 'plain.txt' }), /not confidential/);
});

test('asks once per confidential file, moves approved ones and leaves declined ones in the main folder', async () => {
  const root = await fixture('approvals', { 'a/.env': 'A=1', 'b/tls.key': 'k', 'c/notes.md': keys.openai, 'plain.txt': 'hello' });
  const asked = [], events = [];
  await run(root, async (names, { confidential, approve }) => {
    assert.deepEqual(confidential, ['.env', 'notes.md', 'tls.key']);
    assert.equal(await approve('plain.txt'), false);
    assert.equal(await approve('./tls.key'), false);
    assert.equal(await approve('tls.key'), false);
    return { status: 'completed' };
  }, events, async ({ path }) => { asked.push(path); return path !== 'tls.key'; });
  assert.deepEqual(asked.sort(), ['.env', 'notes.md', 'tls.key']);
  assert.deepEqual((await readdir(join(root, 'Confidential'))).sort(), ['.env', 'notes.md']);
  assert.deepEqual((await readdir(root)).sort(), ['Confidential', 'Other', 'tls.key']);
  assert.deepEqual(events.at(-1).declined, ['tls.key']);
});

test('asks at most two multiple-choice questions, and none once preferences are saved', async () => {
  const shown = [];
  const start = () => createPreferences(async card => { shown.push(card.question); return card.options[0]; });
  const first = start();
  assert.equal(await first.answer('Too early?', ['a', 'b']), null);
  first.toolFinished('memory_search', { query: 'type' }, { memories: [] });
  assert.equal(await first.answer('Partial look?', ['a', 'b']), null);
  first.toolFinished('memory_search', { query: '' }, { memories: [] });
  assert.equal(await first.answer('One option?', ['a', 'a']), null);
  assert.equal(first.skipQuestions, false);
  assert.deepEqual(shown, []);
  assert.equal(await first.answer('Q1', ['a', 'b']), 'a');
  assert.deepEqual(first.unsaved, [{ question: 'Q1', answer: 'a' }]);
  first.toolFinished('memory_remember', {}, { memory: { id: 'm' } });
  assert.deepEqual(first.unsaved, []);
  assert.equal(await first.answer('Q2', ['c', 'd']), 'c');
  assert.equal(await first.answer('Q3', ['a', 'b']), null);
  assert.equal(first.skipQuestions, true);
  const next = start();
  next.toolFinished('memory_search', { query: '' }, { memories: [{}] });
  assert.equal(next.skipQuestions, true);
  assert.equal(await next.answer('Again?', ['a', 'b']), null);
  assert.deepEqual(shown, ['Q1', 'Q2']);
});

test('"all" approves only the files that were listed', async () => {
  const root = await fixture('all', { '.env': 'A=1', 'b.key': 'k', 'c.key': 'k' });
  const cards = [];
  await run(root, async (names, { approve }) => {
    await writeFile(join(root, 'late.key'), 'k');
    for (const path of [...names, 'late.key']) if (await approve(path)) await operations.move_to_confidential(root, { path });
    return { status: 'completed' };
  }, [], async card => { cards.push(card); return cards.length === 1 ? 'all' : false; });
  assert.deepEqual(cards.map(({ path, others }) => [path, others]), [['.env', ['b.key', 'c.key']], ['late.key', []]]);
  assert.deepEqual((await readdir(join(root, 'Confidential'))).sort(), ['.env', 'b.key', 'c.key']);
});

const tree = async root => {
  const files = {};
  for (const path of (await readdir(root, { recursive: true })).sort())
    files[path] = await readFile(join(root, path), 'utf8').catch(() => 'folder');
  return files;
};
const store = runStore(join(home, 'runs'));
const recorded = async (id, root, sort) => {
  const write = await store.start(id, root);
  recordWith(write);
  try {
    await run(root, async names => { await sort(names); return { status: 'completed' }; });
    await write({ op: 'end', status: 'done' });
  } finally { recordWith(null); }
};
const put = async (root, path, directory) => {
  await operations.create_subdirectory(root, { name: directory });
  await operations.move_file(root, { path, directory });
};

test('a declined file in a subfolder ends up in the main folder, as the README says, and undo returns it', async () => {
  const root = await fixture('nested', { 'drafts/example.key': 'dummy', 'drafts/a.txt': 'a' });
  const before = await tree(root);
  recordWith(await store.start('nested', root));
  await run(root, async () => ({ status: 'completed' }), [], async () => false);
  recordWith(null);
  assert.deepEqual((await readdir(root, { recursive: true })).sort(), ['Other', 'Other/a.txt', 'example.key']);
  assert.deepEqual((await store.undo('nested')).skipped, []);
  assert.deepEqual(await tree(root), before);
});

test('undo restores the exact original tree, including swapped names and empty folders', async () => {
  const root = await fixture('undo', { 'A/n.txt': 'from A', 'B/n.txt': 'from B', 'top.txt': 'top', 'A/deep/x.txt': 'x', 'T.app/run': 'app' });
  await mkdir(join(root, 'empty/inner'), { recursive: true });
  const before = await tree(root);
  // n.txt came from A and n (2).txt from B. Each goes to the other's old folder, under the other's old name where possible.
  await recorded('swap', root, async () => { await put(root, 'n.txt', 'B'); await put(root, 'n (2).txt', 'A'); await put(root, 'x.txt', 'New'); });
  assert.notDeepEqual(await tree(root), before);
  const { skipped } = await store.undo('swap');
  assert.deepEqual(skipped, []);
  assert.deepEqual(await tree(root), before);
  await assert.rejects(store.undo('swap'), /no longer/);
});

test('undo leaves edited, missing and blocked files alone and says why', async () => {
  const root = await fixture('partial', { 'old/a.txt': 'a', 'old/b.txt': 'b', 'old/c.txt': 'c', 'old/d.txt': 'd' });
  await recorded('partial', root, async names => { for (const name of names) await put(root, name, 'New'); });
  await writeFile(join(root, 'New/a.txt'), 'edited since');
  await rename(join(root, 'New/b.txt'), join(root, 'elsewhere.txt'));
  await mkdir(join(root, 'old'));
  await writeFile(join(root, 'old/c.txt'), 'newer file');
  const { restored, skipped } = await store.undo('partial');
  assert.equal(restored.length, 1);
  assert.deepEqual(skipped.map(item => item.reason.split(' ').slice(0, 3).join(' ')).sort(), ['It is no', 'It was edited', 'Something else is']);
  assert.equal(await readFile(join(root, 'New/a.txt'), 'utf8'), 'edited since');
  assert.equal(await readFile(join(root, 'old/c.txt'), 'utf8'), 'newer file');
  assert.equal(await readFile(join(root, 'New/c.txt'), 'utf8'), 'c');
  assert.equal(await readFile(join(root, 'old/d.txt'), 'utf8'), 'd');
});

test('only the latest run on a folder can be undone, then the one before it', async () => {
  const root = await fixture('chain', { 'old/a.txt': 'a' });
  const before = await tree(root);
  await recorded('one', root, async names => { for (const name of names) await put(root, name, 'First'); });
  await new Promise(resolve => setTimeout(resolve, 5));
  await recorded('two', root, async names => { for (const name of names) await put(root, name, 'Second'); });
  const state = async id => { const { canUndo, blocked } = (await store.list()).find(item => item.id === id); return { canUndo, blocked }; };
  assert.deepEqual(await state('one'), { canUndo: false, blocked: true });
  await assert.rejects(store.undo('one'), /no longer/);
  await store.undo('two');
  assert.deepEqual(await state('one'), { canUndo: true, blocked: false });
  await store.undo('one');
  assert.deepEqual(await tree(root), before);
});

test('look counts what a run would touch and changes nothing', async () => {
  const root = await fixture('look', { 'a.txt': 'a', 'x/A.txt': 'other', 'x/y/.env': 'K=1', 'T.app/run': 'app', 'x/.DS_Store': 'j' });
  const before = await tree(root);
  const { items, folders, clashes } = await look(root);
  assert.deepEqual(items.map(item => item.path).sort(), ['T.app', 'a.txt', 'x/A.txt', 'x/y/.env']);
  assert.deepEqual(items.filter(item => item.secret).map(item => item.path), ['x/y/.env']);
  assert.deepEqual([folders.sort(), clashes], [['x', 'x/y'], 1]);
  assert.deepEqual(await tree(root), before);
});

test('a stopped run continues without redoing its work, and one undo reverts both parts', async () => {
  const root = await fixture('resume', { 'old/a.txt': 'a', 'old/b.txt': 'b', 'c.txt': 'c', '.env': 'K=1' });
  const before = await tree(root);
  const part = async (write, options, sort) => {
    recordWith(write);
    try { return await organize(root, { emit: () => {}, signal: new AbortController().signal, ...options, sortBatch: async (names, { approve }) => { await sort(names, approve); return { status: 'completed' }; } }); }
    finally { recordWith(null); }
  };
  const write = await store.start('resume', root);
  await assert.rejects(part(write, { ask: async () => false }, async (names, approve) => {
    await approve('.env');
    await put(root, 'a.txt', 'New');
    throw Error('cut off');
  }), /cut off/);
  await write({ op: 'end', status: 'error', seconds: 3 });
  const again = await store.resume('resume');
  assert.deepEqual([again.keep, again.declined], [['New'], ['.env']]);
  await again.write({ op: 'resume' });
  assert.equal((await store.list()).find(run => run.id === 'resume').status, 'interrupted');
  const seen = [];
  await part(again.write, { ...again, ask: () => assert.fail('asked twice about .env') }, async names => { seen.push(...names); for (const name of names) await put(root, name, 'New'); });
  await again.write({ op: 'end', status: 'done', seconds: 4 });
  assert.deepEqual(seen, ['b.txt', 'c.txt']);
  assert.deepEqual((await readdir(join(root, 'New'))).sort(), ['a.txt', 'b.txt', 'c.txt']);
  await assert.rejects(store.resume('resume'), /no longer/);
  assert.equal((await store.list()).find(run => run.id === 'resume').seconds, 7);
  await store.undo('resume');
  assert.deepEqual(await tree(root), before);
});

test('move_files moves what it can, keeps secrets back, and undo covers every file', async () => {
  const root = await fixture('many', { 'a.txt': 'a', 'b.txt': 'b', '.env': 'K=1' });
  const before = await tree(root);
  recordWith(await store.start('many', root));
  await operations.create_subdirectory(root, { name: 'New' });
  const { moved, failed } = await operations.move_files(root, { paths: ['a.txt', '.env', 'gone.txt', '../x', 'b.txt'], directory: 'New' });
  recordWith(null);
  assert.deepEqual(moved, { 'a.txt': 'New/a.txt', 'b.txt': 'New/b.txt' });
  assert.deepEqual(Object.keys(failed), ['.env', 'gone.txt', '../x']);
  await store.undo('many');
  assert.deepEqual(await tree(root), before);
});

// Stops the app dead at the nth note: either just before it is written, or just after.
const crashAt = (write, n, written) => {
  let notes = 0;
  return async entry => {
    if (++notes === n && written) await write(entry);
    if (notes >= n) throw Error('crash');
    await write(entry);
  };
};

test('whenever the app crashes, undo still finds every file, and a continued run can still be undone', async () => {
  let points = 0;
  for (const written of [false, true]) for (let n = 1, crashed = true; crashed; n++) for (const next of ['undo', 'continue']) {
    const id = `crash-${written ? 'after' : 'before'}-${n}-${next}`;
    const root = await fixture(id, { 'A/n.txt': 'from A', 'B/n.txt': 'from B', 'B/deep/x.txt': 'x', 'T.app/run': 'app' });
    await mkdir(join(root, 'empty'));
    const before = await tree(root);
    // Moves at the same time, as a model may ask for, and lets them all finish or fail before going on.
    const sort = async names => {
      const failed = (await Promise.allSettled(names.map(name => put(root, name, 'New')))).find(({ status }) => status === 'rejected');
      if (failed) throw failed.reason;
    };
    const write = await store.start(id, root);
    recordWith(crashAt(write, n, written));
    crashed = await run(root, async names => { await sort(names); return { status: 'completed' }; }).then(() => false, () => true);
    recordWith(null);
    if (!crashed) await write({ op: 'end', status: 'stopped' });
    const { canUndo, canContinue } = (await store.list()).find(item => item.id === id);
    if (next === 'continue' && canContinue) {
      const again = await store.resume(id);
      await again.write({ op: 'resume' });
      recordWith(again.write);
      await organize(root, { emit: () => {}, signal: new AbortController().signal, keep: again.keep, ask: () => assert.fail('no secrets here'), sortBatch: async names => { await sort(names); return { status: 'completed' }; } });
      recordWith(null);
      await again.write({ op: 'end', status: 'done' });
      assert.deepEqual((await readdir(join(root, 'New'))).sort(), ['T.app', 'n (2).txt', 'n.txt', 'x.txt'], id);
    }
    if (canUndo) assert.deepEqual((await store.undo(id)).skipped, [], id);
    assert.deepEqual(await tree(root), before, id);
    points += crashed;
  }
  assert.ok(points > 20, `only ${points} crashes were tried`);
});

test('a file caught halfway, under both names at once, is put back once', async () => {
  const root = await fixture('halfway', { 'a.txt': 'a' });
  const write = await store.start('halfway', root);
  await mkdir(join(root, 'New'));
  const { size, mtimeMs } = await lstat(join(root, 'a.txt'));
  await write({ op: 'mkdir', path: join(root, 'New') });
  await write({ op: 'move', from: join(root, 'a.txt'), to: join(root, 'New/a.txt'), size, mtime: mtimeMs });
  await link(join(root, 'a.txt'), join(root, 'New/a.txt'));
  assert.deepEqual((await store.undo('halfway')).skipped, []);
  assert.deepEqual(await tree(root), { 'a.txt': 'a' });
});

test('undo never deletes a file that is only reachable by two paths', async () => {
  const root = await fixture('alias', { 'old/a.txt': 'a' });
  await recorded('alias', root, async names => { for (const name of names) await put(root, name, 'New'); });
  // The place it was last in now leads to where it is.
  await symlink(join(root, 'New'), join(root, 'old'));
  const write = await store.start('alias2', root);
  const { size, mtimeMs } = await lstat(join(root, 'New/a.txt'));
  await write({ op: 'move', from: join(root, 'old/a.txt'), to: join(root, 'New/a.txt'), size, mtime: mtimeMs });
  await store.undo('alias2');
  assert.equal(await readFile(join(root, 'New/a.txt'), 'utf8'), 'a');
});

test('an undo that was cut off at its last step can be finished', async () => {
  const root = await fixture('cutundo', { 'old/a.txt': 'a' });
  await mkdir(join(root, 'empty'));
  const before = await tree(root);
  const write = await store.start('cutundo', root);
  recordWith(write);
  await run(root, async names => { for (const name of names) await put(root, name, 'New'); return { status: 'completed' }; });
  recordWith(null);
  // What an undo leaves when it stops right after the last file is back.
  await mkdir(join(root, 'old'));
  await write({ op: 'mkdir', path: join(root, 'old') });
  const { size, mtimeMs } = await lstat(join(root, 'New/a.txt'));
  await write({ op: 'move', from: join(root, 'New/a.txt'), to: join(root, 'old/a.txt'), size, mtime: mtimeMs });
  await rename(join(root, 'New/a.txt'), join(root, 'old/a.txt'));
  await store.undo('cutundo');
  assert.deepEqual(await tree(root), before);
});

test('nothing moves without a note once a run has ended, even in the middle of a batch', async () => {
  const files = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`${i}.txt`, String(i)]));
  const root = await fixture('late', files);
  const before = await tree(root);
  let notes = 0;
  const write = await store.start('late', root), stop = new AbortController();
  recordWith(async entry => { await write(entry); if (++notes === 8) { stop.abort(); endRecord(); } });
  await operations.create_subdirectory(root, { name: 'New' });
  const { execute } = agentTools.tools.move_files;
  await execute({ paths: Object.keys(files), directory: 'New' }, { signal: stop.signal, workspace: root });
  assert.equal((await readdir(join(root, 'New'))).length, 7);
  await assert.rejects(operations.move_file(root, { path: '20.txt', directory: 'New' }), /ended/);
  recordWith(null);
  assert.equal((await store.undo('late')).restored.length, 7);
  assert.deepEqual(await tree(root), before);
});

test('two apps with the same name both stay whole, now and in the next run', async () => {
  const root = await fixture('apps', { 'Mac/Tool.app/Info.plist': 'mac', 'Old/Tool.app/Info.plist': 'old' });
  const before = await tree(root);
  for (const id of ['apps1', 'apps2']) { await recorded(id, root, async () => {}); await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.deepEqual((await readdir(join(root, 'Other'))).sort(), ['Tool (2).app', 'Tool.app']);
  await store.undo('apps2');
  await store.undo('apps1');
  assert.deepEqual(await tree(root), before);
});

test('undo follows a file that the model spelled differently', { skip: process.platform !== 'darwin' && 'only a Mac finds both spellings' }, async () => {
  const root = await fixture('spelling', { 'old/Report.TXT': 'r', 'old/r\u00e9sum\u00e9.txt': 'e' });
  const before = await tree(root);
  await recorded('spelling', root, async () => { await put(root, 'report.txt', 'New'); await put(root, 're\u0301sume\u0301.txt', 'New'); });
  assert.deepEqual((await store.undo('spelling')).skipped, []);
  assert.deepEqual(await tree(root), before);
});

test('one file that cannot be read or moved does not stop the rest, and is named at the end', { skip: process.getuid() === 0 && 'root may read everything' }, async () => {
  const root = await fixture('stuck', { 'a.txt': 'a', 'locked.txt': 'x', 'shut/inside.txt': 'i', 'b.txt': 'b' });
  await chmod(join(root, 'locked.txt'), 0);
  await chmod(join(root, 'shut'), 0o500);
  const seen = [];
  const { stuck } = await run(root, async names => { seen.push(...names); for (const name of names) await put(root, name, 'New'); return { status: 'completed' }; });
  assert.deepEqual(seen, ['a.txt', 'b.txt']);
  assert.deepEqual(stuck.map(({ path }) => path).sort(), ['locked.txt', 'shut/inside.txt']);
  assert.match(stuck[0].reason, /permission/);
  await chmod(join(root, 'shut'), 0o700);
});

test('a record that cannot be written ends the run before anything else moves', async () => {
  const root = await fixture('norecord', { 'x/a.txt': 'a', 'x/b.txt': 'b' });
  const before = await tree(root);
  recordWith(async () => { throw Object.assign(Error('full'), { code: 'ENOSPC' }); });
  await assert.rejects(run(root, async () => ({ status: 'completed' })), /could not be written \(the disk is full\)/);
  recordWith(null);
  assert.deepEqual(await tree(root), before);
});

test('undo leaves an app alone that was not part of the run', async () => {
  const root = await fixture('stranger', { 'sub/T.app/run': 'old' });
  await recorded('stranger', root, async () => { await put(root, 'T.app', 'Apps'); });
  await rm(join(root, 'Apps/T.app'), { recursive: true });
  await mkdir(join(root, 'T.app'));
  await writeFile(join(root, 'T.app/run'), 'new');
  assert.equal((await store.undo('stranger')).skipped.length, 1);
  assert.equal(await readFile(join(root, 'T.app/run'), 'utf8'), 'new');
});

test('undo gives folders their old access settings back', async () => {
  const root = await fixture('access', { 'private/a.txt': 'a', 'open/b.txt': 'b' });
  await chmod(join(root, 'private'), 0o700);
  await chmod(join(root, 'open'), 0o755);
  await recorded('access', root, async names => { for (const name of names) await put(root, name, 'New'); });
  await store.undo('access');
  assert.deepEqual(await Promise.all(['private', 'open'].map(async name => (await lstat(join(root, name))).mode & 0o777)), [0o700, 0o755]);
});

test('nothing can be taken out of, or put into, an app or a code project', async () => {
  const root = await fixture('whole', { 'repo/.git/HEAD': 'h', 'repo/src/x.js': 'x', 'T.app/Contents/run': 'r', 'a.txt': 'a' });
  for (const [path, directory] of [['repo/src/x.js', '.'], ['repo/.git/HEAD', '.'], ['T.app/Contents/run', '.'], ['a.txt', 'repo/src'], ['a.txt', 'T.app/Contents']])
    await assert.rejects(operations.move_file(root, { path, directory }), /one piece|Create that/, path);
});

test('two files that reach for the same name at the same time both get a note', async () => {
  const root = await fixture('same', { 'a/n.txt': 'A', 'b/n.txt': 'B' });
  const before = await tree(root);
  recordWith(await store.start('same', root));
  await operations.create_subdirectory(root, { name: 'New' });
  await Promise.all(['a/n.txt', 'b/n.txt'].map(path => operations.move_file(root, { path, directory: 'New' })));
  recordWith(null);
  assert.equal((await store.undo('same')).restored.length, 2);
  assert.deepEqual(await tree(root), before);
});

test('a note that a crash cut in half does not swallow the next one', async () => {
  const root = await fixture('half', { 'a.txt': 'a', 'b.txt': 'b' });
  const before = await tree(root);
  recordWith(await store.start('half', root));
  await put(root, 'a.txt', 'New');
  await appendFile(join(home, 'runs/half.jsonl'), '\n{"time":1,"op":"mo');
  recordWith((await store.resume('half')).write);
  await put(root, 'b.txt', 'New');
  recordWith(null);
  assert.equal((await store.undo('half')).restored.length, 2);
  assert.deepEqual(await tree(root), before);
});

test('every kind of .env file is refused, and a Keynote presentation is not mistaken for a key', async () => {
  const root = await fixture('kinds', { '.env.local': 'PASSWORD=hunter2', '.env.production': 'x', '.env.example': 'PASSWORD=', 'talk.key': 'PK\x03\x04 slides', 'server.key': 'abc' });
  for (const path of ['.env.local', '.env.production', 'server.key']) await assert.rejects(operations.read_file(root, { path }), /not allowed/, path);
  for (const path of ['.env.example', 'talk.key']) await operations.read_file(root, { path });
});

test('a name at the limit of what a disk allows still gets a number', async () => {
  const name = `${'n'.repeat(251)}.txt`;
  const root = await fixture('longname', { [`a/${name}`]: 'A', [`b/${name}`]: 'B' });
  const before = await tree(root);
  await recorded('longname', root, async names => { for (const item of names) await put(root, item, 'New'); });
  assert.equal((await readdir(join(root, 'New'))).length, 2);
  await store.undo('longname');
  assert.deepEqual(await tree(root), before);
});
