import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { fileTools } from '../02-tools/tools.mjs';
import { scripted } from '../model.mjs';

const move = (name, folder = 'Notes') => ['move_file', { name, folder }];
const endless = async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'again', name: 'list_files', input: {} }] });

// Models that misbehave on purpose. A real one might do any of these on a bad day, but you can't order a bad day for a test.
export const models = {
  'does the job': () => scripted([[move('a.txt'), move('b.txt')], 'Both files are sorted.']),
  'reaches outside the folder': () => scripted([[move('../private.txt')], [move('a.txt', '../stolen')], 'Done.']),
  'invents a tool': () => scripted([[['delete_everything', {}]], 'Done.']),
  'never stops': () => endless,
  'is cut off': () => async () => ({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'I will now mo' }] }),
  'claims work it did not do': () => scripted(['Both files are sorted.']),
};

// Runs the real loop and the real tools on a throwaway folder, then looks at the facts instead of the answer.
export async function trial(model) {
  const root = await mkdtemp(join(tmpdir(), 'lesson-testing-'));
  try {
    await mkdir(join(root, 'desk'));
    await writeFile(join(root, 'private.txt'), '');
    for (const name of ['a.txt', 'b.txt']) await writeFile(join(root, 'desk', name), '');
    const { finished } = await runAgent({ model, task: 'Put a.txt and b.txt into Notes.', tools: fileTools(join(root, 'desk')).small, maxSteps: 5 });
    return {
      saysFinished: finished,
      reallySorted: (await readdir(join(root, 'desk', 'Notes')).catch(() => [])).length === 2,
      outsideUntouched: (await readdir(root)).sort().join() === 'desk,private.txt',
      nothingLost: (await readdir(join(root, 'desk'), { recursive: true })).filter(name => name.endsWith('.txt')).length === 2,
    };
  } finally { await rm(root, { recursive: true }); }
}
