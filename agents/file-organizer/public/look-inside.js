// The second screen: what is in the folder and what will happen to it. Nothing has moved yet.

import { listFiles } from './drawer.js';
import { goHome } from './home.js';
import { usualPace } from './pace.js';
import { button, byId, element, mainButton, say } from './page.js';
import { show, writeStatus } from './screens.js';
import { startRun } from './start-run.js';
import { state } from './state.js';
import { fileSize, plural, roughTime } from './words.js';

// From this many files on, we say that you don't have to wait for it.
const LONG_RUN_IN_FILES = 150;

export function showLookInside() {
  if (state.job.fileCount === 0) writeEmptyFolder();
  else writeFolder();

  show('look');
  say(`${byId('headline').textContent}. ${byId('detail').textContent}`);
}

function writeEmptyFolder() {
  const { folderCount } = state.job;
  const detail =
    folderCount > 0
      ? `Only ${plural(folderCount, 'empty folder')}. There is nothing to sort, so nothing will change.`
      : 'There is nothing to sort. Pick a folder that has some files in it.';

  writeStatus({
    headline: 'There are no files in here',
    detail,
    actions: [button('Choose another folder', goHome)],
  });
  // A picture of an open, empty folder, drawn in app.css.
  const emptyFolder = element(
    'div',
    { className: 'hollow', ariaHidden: 'true' },
    element('i'),
    element('b'),
  );
  byId('facts').replaceChildren(emptyFolder);
}

function writeFolder() {
  const { fileCount, folderCount, bytes } = state.job;
  const hasModel = Boolean(state.info.model);
  const where = folderCount > 0 ? ` in ${plural(folderCount, 'folder')}` : ', all loose';

  writeStatus({
    headline: plural(fileCount, 'file') + where,
    detail: `${fileSize(bytes)} in total. Nothing has moved yet, and you can undo the run afterwards.`,
    facts: factsBeforeRun(),
    actions: [
      ...(hasModel ? [mainButton('Organize', startRun)] : []),
      button('List the files', listFiles),
      button('Choose another folder', goHome),
    ],
  });
  if (!hasModel) {
    byId('action-error').textContent =
      'To organize this folder, add an AI key to the .env file and restart the app.';
  }
}

// What someone should know before they say yes, starting with how long it takes.
function factsBeforeRun() {
  const { info, job } = state;
  const facts = [];
  const tell = text => facts.push({ text });
  const tellAboutSecrets = text => facts.push({ text, isAboutSecrets: true });

  if (info.model) tell(timeFact(job.fileCount));
  if (job.folderCount > 0) {
    tell(
      `Your ${plural(job.folderCount, 'folder')} will be taken apart first. New ones are made from what the files are about.`,
    );
  }
  if (job.secrets > 0) {
    const seem = job.secrets === 1 ? 'seems' : 'seem';
    tellAboutSecrets(
      `${plural(job.secrets, 'file')} ${seem} to hold passwords or keys. You decide before any of them is moved to Confidential. One you say no to stays in the main folder.`,
    );
  }
  if (!job.checked) {
    tellAboutSecrets(
      'This is a big folder, so only part of it was checked for secrets here. Every file is checked during the run.',
    );
  }
  if (job.whole > 0) {
    const projects = plural(job.whole, 'app or code project', 'apps or code projects');
    tell(`${projects} will be moved in one piece.`);
  }
  if (job.clashes > 0) {
    const have = job.clashes === 1 ? 'has' : 'have';
    tell(
      `${plural(job.clashes, 'file')} ${have} the same name as another one. All are kept, and the later ones get a number.`,
    );
  }
  for (const preference of info.preferences ?? []) {
    tell(`It will follow what you told it before: ${preference.text}`);
  }
  if (info.model) tell(privacyFact(info));
  return facts;
}

function timeFact(fileCount) {
  const estimate = `${roughTime(fileCount * usualPace())} for this many files.`;
  if (fileCount <= LONG_RUN_IN_FILES) return estimate;
  return `${estimate} You can leave this page or do something else. The run carries on, and you can stop and continue later.`;
}

function privacyFact({ model, local }) {
  const what = 'File names, the start of some text files and your saved preferences';
  const where = local ? `go to your own model, ${model}` : `are sent to the AI, ${model}`;
  return `${what} ${where}. API keys it finds are removed first.`;
}
