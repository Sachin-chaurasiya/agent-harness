import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const MOST = 20;

// Memory is a small file the harness reads before a run and the model may add to during one.
export function createMemory(file) {
  const load = async () => {
    let notes;
    try { notes = JSON.parse(await readFile(file, 'utf8')); } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw Error(`The memory file could not be read: ${error.message}`);
    }
    if (!Array.isArray(notes) || !notes.every(note => typeof note === 'string')) throw Error('The memory file could not be read: it should hold a list of notes.');
    return notes;
  };
  const save = async notes => {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(notes, null, 2));
  };
  return {
    list: load,
    // For the person, not the model. What is remembered must be easy to see and to remove.
    forget: async note => save((await load()).filter(item => item !== note)),
    // Goes into the system text, because the model remembers nothing by itself.
    system: async base => {
      const notes = await load();
      return notes.length ? `${base}\n\nWhat the user told you in earlier runs. Follow it and do not ask again:\n${notes.map(note => `- ${note}`).join('\n')}` : base;
    },
    tool: {
      description: 'Remember one lasting preference of the user, as a short general rule. Only what they said themselves. Never secrets or file contents.',
      input: { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] },
      run: async ({ note }) => {
        if (typeof note !== 'string' || !note.trim() || note.length > 200) throw Error('A note needs 1 to 200 characters.');
        const notes = await load();
        if (notes.includes(note.trim())) return 'Already remembered.';
        if (notes.length >= MOST) throw Error(`Memory is full at ${MOST} notes. The user has to remove one first.`);
        await save([...notes, note.trim()]);
        return 'Remembered.';
      },
    },
  };
}
