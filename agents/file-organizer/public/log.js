// The list beside the desk that says, in words, everything the papers show.

import { byId, element } from './page.js';
import { cleanPath, fileName } from './paths.js';
import { state } from './state.js';
import { plural } from './words.js';

// Someone this close to the end is following along, even if they are not at the very last line.
const NEAR_THE_END = 60;

// Writes a line, or changes it if the key is already in the log. That is how "Reading a.txt"
// becomes "Read a.txt".
export function writeLog(key, { text, detail, look = '' }) {
  const list = byId('log-list');
  // Asked before the list grows. Someone who scrolled up to read is left where they are.
  const isFollowing = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_THE_END;

  let line = state.job.log.get(key);
  if (!line) {
    line = element('li');
    state.job.log.set(key, line);
    list.append(line);
  }
  line.className = look;
  line.replaceChildren(text, ...(detail ? [element('small', { textContent: detail })] : []));

  if (isFollowing) list.scrollTop = list.scrollHeight;
}

// ---- The AI's tools, in words: what it is doing, and what it did

const TOOLS = {
  list_directory: () => ({ doing: 'Looking around', did: 'Looked around' }),
  read_file: ({ path }) => pair('Reading', 'Read', fileName(cleanPath(path))),
  create_subdirectory: ({ name }) => pair('Making', 'Made', `a folder called ${name}`),
  remove_empty_subdirectory: ({ path }) =>
    pair('Removing', 'Removed', `the empty folder ${cleanPath(path)}`),
  move_file: ({ path, directory }) =>
    directory === '.'
      ? pair('Taking out', 'Took out', cleanPath(path))
      : pair('Putting', 'Put', `${fileName(cleanPath(path))} in ${cleanPath(directory)}`),
  move_files: ({ paths, directory }) =>
    pair('Putting', 'Put', `${plural(paths?.length ?? 0, 'file')} in ${cleanPath(directory)}`),
  move_to_confidential: ({ path }) => ({
    doing: `Checking with you about ${fileName(cleanPath(path))}`,
    did: `Put ${fileName(cleanPath(path))} in Confidential`,
  }),
  memory_search: () => pair('Checking', 'Checked', 'your saved preferences'),
  memory_remember: () => ({ doing: 'Saving your answer', did: 'Saved your answer for next time' }),
  ask_user: () => pair('Asking', 'Asked', 'you a question'),
};

function pair(doing, did, rest) {
  return { doing: `${doing} ${rest}`, did: `${did} ${rest}` };
}

export function describeTool(name, input) {
  const describe = TOOLS[name];
  return describe ? describe(input ?? {}) : pair('Using', 'Used', name);
}
