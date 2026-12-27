// How the tools are described to the model, and how the harness runs them.
//
// What they do, and every check on it, is in files/operations.mjs.

import { realpath } from 'node:fs/promises';
import { explain } from '../files/explain.mjs';
import { operations } from '../files/operations.mjs';

const text = description => ({ type: 'string', description });

const DEFINITIONS = {
  list_directory: define('List one directory. Shows at most 200 entries, directories first.', {
    path: text('Relative path; "." is the main folder.'),
  }),
  read_file: define(
    'Read the first 4,096 characters of a text file, with API keys redacted. Binary files return only their size. .env files and .key files are refused.',
    { path: text('Relative path.') },
  ),
  create_subdirectory: define(
    'Create a subdirectory in the main folder. Safe if it already exists.',
    { name: text('Plain folder name, no slashes.') },
  ),
  remove_empty_subdirectory: define('Remove a subdirectory that has no files in it.', {
    path: text('Relative path.'),
  }),
  move_file: define(
    'Move one file into an existing subdirectory, keeping its name. Never overwrites.',
    {
      path: text('Relative path of the file.'),
      directory: text('Existing subdirectory name.'),
    },
  ),
  move_files: define(
    'Move many files into one existing subdirectory in a single call. Same rules as move_file. Lists any that could not be moved.',
    {
      paths: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        maxItems: 100,
        description: 'Relative paths of the files.',
      },
      directory: text('Existing subdirectory name.'),
    },
  ),
  move_to_confidential: define(
    'Move one confidential file into Confidential, creating it if needed. The user is asked to approve each call.',
    { path: text('Relative path of the file.') },
  ),
};

function define(description, properties) {
  return {
    description,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: Object.keys(properties),
      properties,
    },
  };
}

// In the form the harness wants them. The model sees each name with "files" in front of it.
export const agentTools = {
  namespace: 'files',
  tools: Object.fromEntries(
    Object.entries(DEFINITIONS).map(([name, definition]) => [
      name,
      { ...definition, execute: (args, context) => execute(name, args, context) },
    ]),
  ),
};

async function execute(name, args, { signal, workspace }) {
  signal.throwIfAborted();
  try {
    const root = await realpath(workspace);
    return await operations[name](root, args, signal);
  } catch (error) {
    // The harness hides thrown messages from the model, so return them instead.
    return { error: explain(error) };
  }
}
