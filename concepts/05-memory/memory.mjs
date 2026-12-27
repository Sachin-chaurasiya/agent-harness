// Memory is a small file the harness reads before a run and the model may add to during one.
// Without it, every run starts from nothing, because the model itself remembers nothing.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// Every note is sent to the model on every run. A memory that only grows gets slower and vaguer.
const MAX_NOTES = 20;
const MAX_NOTE_LENGTH = 200;

export function createMemory(file) {
  return {
    // These two are for the person, not the model. What is remembered must be easy to see and to
    // remove.
    list: () => loadNotes(file),
    forget: async note => {
      const notes = await loadNotes(file);
      const remaining = notes.filter(other => other !== note);
      await saveNotes(file, remaining);
    },

    // Reading: adds the notes to your instructions. Pass the result to the model as `system`.
    system: async instructions => {
      const notes = await loadNotes(file);
      if (notes.length === 0) return instructions;

      const list = notes.map(note => `- ${note}`).join('\n');
      return `${instructions}\n\nWhat the user told you in earlier runs. Follow it and do not ask again:\n${list}`;
    },

    // Writing: the one thing the model can do with its memory is add a note.
    tool: {
      // The model decides what is worth keeping, and this text is all it has to go by.
      description:
        'Remember one lasting preference of the user, as a short general rule. Only what they said themselves. Never secrets or file contents.',
      input: { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] },
      run: async ({ note }) => addNote(file, note),
    },
  };
}

async function addNote(file, note) {
  const isUsable = typeof note === 'string' && note.trim() !== '' && note.length <= MAX_NOTE_LENGTH;
  if (!isUsable) throw Error(`A note needs 1 to ${MAX_NOTE_LENGTH} characters.`);

  const newNote = note.trim();
  const notes = await loadNotes(file);
  if (notes.includes(newNote)) return 'Already remembered.';
  if (notes.length >= MAX_NOTES) {
    // Only the person may remove a note, so the model can't make room by itself.
    throw Error(`Memory is full at ${MAX_NOTES} notes. The user has to remove one first.`);
  }

  await saveNotes(file, [...notes, newNote]);
  return 'Remembered.';
}

// A damaged file is an error, never an empty memory. Otherwise the next save would replace
// everything the user had taught it, without a word.
async function loadNotes(file) {
  let notes;
  try {
    notes = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    // No file yet only means that nothing has been remembered so far.
    if (error.code === 'ENOENT') return [];
    throw Error(`The memory file could not be read: ${error.message}`);
  }

  // The file can be valid JSON and still not be a memory, for example after editing it by hand.
  const isListOfNotes = Array.isArray(notes) && notes.every(note => typeof note === 'string');
  if (!isListOfNotes) {
    throw Error('The memory file could not be read: it should hold a list of notes.');
  }
  return notes;
}

async function saveNotes(file, notes) {
  await mkdir(dirname(file), { recursive: true });
  // Spread over several lines, so that a person can open the file and read it.
  await writeFile(file, JSON.stringify(notes, null, 2));
}
