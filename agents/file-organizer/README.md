# File organizer

**An agent that puts a messy folder in order while you watch.** It reads what is there, makes folders that fit, and puts every file away. It asks before it moves a file with secrets into a Confidential folder, remembers how you like things sorted, and can undo a run.

![Papers fly out of old folders into one pile, then into new, named folders](../../docs/images/desk.gif)

<sub>Recorded with made-up files and a stand-in model. With Claude, 48 files take about a minute.</sub>

## Run it

You need Node.js 22.9 or newer. It is built and tested on a Mac.

```bash
cd agents/file-organizer
npm ci --ignore-scripts
cp .env.example .env
```

This app reads the `.env` file in its own folder, not the one the lessons use. A key that is already set in your shell wins over that file, so remove it there (`unset ANTHROPIC_API_KEY`) if you want a local model. Fill in one provider in it ([see below](#choose-a-model)), then:

```bash
npm start
```

Open http://localhost:4173. **Try it on a copy of a folder first.** Organizing first takes every file out of its subfolder and into the main folder, then sorts from there. You can undo a run, but a copy is safer still.

What leaves your computer: file names, the first 4,000 characters or so of the text files it opens, and your saved answers about how to sort. API keys it recognizes are removed before that. To keep everything on your computer, use a local model.

What stays on your computer: the folder `state/` holds your preferences, the history of runs, and what the model was shown, including text from your files. Delete the folder to remove all of it.

### Choose a model

Fill in one of these in `.env`:

| Provider | What to set | Status |
| --- | --- | --- |
| **Anthropic** | `ANTHROPIC_API_KEY` | Tested. Uses Claude Sonnet 5.6 unless you set `MODEL_ID`. |
| **OpenAI** | `OPENAI_API_KEY` and `MODEL_ID` | Built in, not yet tried with a real key |
| **Ollama** | `MODEL_ID`, with both keys left empty | Built in, not yet tried with a real model |
| **Another server that speaks OpenAI's chat format** | `MODEL_BASE_URL` and `MODEL_ID`, with both keys left empty | Tested only with a stand-in server |

If both keys are filled in, Anthropic is used. The model must be able to call tools. Small local models often struggle with that, so try one on a copy of a folder first. If you try one of the untested rows, please [tell us how it went](https://github.com/Sachin-chaurasiya/agent-harness/issues).

## Harness card

| Part | How this agent does it |
| --- | --- |
| **Built with** | [OpenWorker Harness SDK](https://www.npmjs.com/package/@openworkerai/harness-sdk) `0.1.0-beta.6`, with Anthropic, OpenAI or a local model |
| **Loop** | Files go to the model in rounds of up to 40. If a round is cut off, what is left goes into the next one. Files that a finished round missed go into a folder called "Other". |
| **Tools** | List a folder, read a file, make a folder, remove an empty folder, move one file, move many, move to Confidential |
| **What it sees** | File names and the first 4,000 characters or so of text. Known kinds of API key are cut out first. `.env` files, `.env.local` and the like, and `.key` files can't be read at all. |
| **Permission** | A person must approve every move into Confidential, and nothing else sorts those files. It does not ask before the first step, which takes all files out of their subfolders. So a file you say no to ends up in the main folder, not where it started. |
| **Memory** | How you like things sorted, asked once in one or two questions. You can see it and delete it. The conversations with the model stay in `state/` too, but no later run reads them. |
| **Limits** | 120 model calls per round, one run at a time, only folders inside your home folder |
| **Recovery** | Every move is written down before it is made. Undo puts files back where it can, and lists any it left alone because they were edited, moved or replaced since. A stopped run can continue. A file it can't read or move is left where it is and named at the end. The last 50 runs are kept in the list. |
| **Showing work** | Every tool call appears in the log, and on the desk as a moving paper |
| **Testing** | 47 tests that run in a second or two with no model |

**Known weak spots**

- It recognizes common kinds of keys, not every secret. A password in a sentence will get through, and so will one without a digit.
- It keeps a code project whole if it has a `.git` folder, or a file such as `package.json` next to a subfolder. Other projects are taken apart like any folder.
- Tools run with your own permissions. The folder limits are checks in the code, not a sealed sandbox.
- It relies on a beta SDK, pinned to one version.
- Only tried on macOS, and only previewed, not sorted, with thousands of files.

## What broke, and what it taught

- **A run that hit its limit was reported as completed.** So leftover files were swept into "Other". Read the limit field as well, and give leftovers another round.
- **A tool that moves many files was faster. Asking the model to group its calls was not.** With instructions to group its calls, sorting 48 files took 112 seconds. With a tool that moves many files, it took 67. Each is a single run, so take the direction seriously and the exact numbers less so.
- **A crash could hide a move from undo.** The app moved a file first and wrote it down after. Now the note comes first. We killed the program 687 times at random moments, while sorting, continuing and undoing, and cut 321 notes in half. Undo restored all 300 test folders exactly.
- **300 good results still missed two bugs.** Our test folders never had a file with the name of an old folder, or `invoices` made again as `Invoices`. With those, undo got stuck and could not be tried again. Now everything that is stuck steps aside, and undo tries once more. It brought back 1,500 random folders exactly, also when we cut it off halfway. Random tests only find what they can make up.
- **Stop did not stop everything.** A batch of moves already under way went on after the app said "stopped", with no notes. In a test, undo then found 3 of 40 files. Now the record closes when a run ends, and nothing moves without it.
- **Two apps with the same name cost one of them.** The second became `Tool.app (2)`, which no longer counts as an app, and the next run took it apart. Now it becomes `Tool (2).app`.
- **A link gave away file names.** Reading or moving a file through a link was refused, but listing a folder was not. So a link to another folder let the model see the names in there. When you guard a path, check every tool that takes one.
- **One locked folder stopped the whole run.** The app looked inside it to see if it was a code project, and that check was outside the part that skips awkward files. Now the folder is left alone and named at the end.
- **Saying no to a question ended the run.** The harness accepts only the answers the model offered, so a reply such as "don't ask me" broke it. The app now starts again with questions switched off.
- **The model summed up the wrong thing.** After 48 files it reported "I sorted all eight items", because it only knew its last round. Counts on screen now come from the app, never from the model.
- **Screenshots hid the bugs in the motion.** Papers landed beside their folders, and folders disappeared. Only a frame by frame recording showed it.

## Look inside

| File | What it does |
| --- | --- |
| [files/organize.mjs](files/organize.mjs) | Start here: one run, from a messy folder to a sorted one. Then read [agent/sort-batch.mjs](agent/sort-batch.mjs), where the model comes in. |
| [server.mjs](server.mjs) | Answers the page, and says where everything else is |
| [files/](files/) | What happens to your files, and every safety check. The rules of each tool are in [operations.mjs](files/operations.mjs). |
| [agent/](agent/) | The model, what it is told, what it remembers, and one round of sorting ([sort-batch.mjs](agent/sort-batch.mjs)) |
| [undo/](undo/) | The record behind undo, history and continue ([runs.mjs](undo/runs.mjs)) |
| [web/](web/) | What the page can ask for ([api.mjs](web/api.mjs)), and a run from start to end ([start-run.mjs](web/start-run.mjs)) |
| [public/](public/) | The desk. Start at [app.js](public/app.js). |
| [DESIGN.md](DESIGN.md) | Who it is for, and the rules the interface keeps |

Run the tests with `npm test`.

The loop itself is inside the SDK, a ready-made harness that you install. It does the same job as the loop in lesson 1.

Lessons used here: [tools](../../concepts/02-tools/), [permission](../../concepts/03-permission/), [what the model sees](../../concepts/04-what-it-sees/), [memory](../../concepts/05-memory/), [limits](../../concepts/06-limits/), [recovery](../../concepts/07-recovery/), [showing the work](../../concepts/08-showing-work/) and [testing](../../concepts/09-testing/).
