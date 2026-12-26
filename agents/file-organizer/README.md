# File organizer

**An agent that puts a messy folder in order while you watch.** It reads what is there, makes folders that fit, and puts every file away. It asks before touching files with secrets in them, remembers how you like things sorted, and can undo a whole run.

![Papers fly out of old folders into one pile, then into new, named folders](../../docs/images/desk.gif)

<sub>Recorded with made-up files and a stand-in model. With Claude, 48 files take about a minute.</sub>

## Run it

You need Node.js 22 or newer. It is built and tested on a Mac.

```bash
cd agents/file-organizer
npm ci --ignore-scripts
cp .env.example .env
```

Add an [Anthropic API key](https://platform.claude.com/) to `.env`, then:

```bash
npm start
```

Open http://localhost:4173. **Try it on a copy of a folder first.** Organizing takes the existing subfolders apart before making new ones. You can undo that, but a copy is safer still.

What leaves your computer: file names, and the first 4 KB of the text files it opens. API keys it recognizes are removed before that. To keep everything on your computer, use a local model instead: `.env.example` shows how.

## Harness card

| Part | How this agent does it |
| --- | --- |
| **Built with** | [OpenWorker Harness SDK](https://www.npmjs.com/package/@openworkerai/harness-sdk) `0.1.0-beta.6`, Claude Sonnet 5.6 by default |
| **Loop** | Files go to the model in rounds of up to 40. What a round leaves behind goes into the next one. |
| **Tools** | List a folder, read a file, make a folder, remove an empty folder, move one file, move many, move to Confidential |
| **What it sees** | File names and the first 4 KB of text. Known kinds of API key are cut out first. `.env` and `.key` files can't be read at all. |
| **Permission** | A person must approve every move into Confidential. Ordinary move tools refuse those files. |
| **Memory** | How you like things sorted, asked once in one or two questions. You can see it and delete it. |
| **Limits** | 120 model calls per round, one run at a time, only folders inside your home folder |
| **Recovery** | Every move is written down. Undo puts it all back, and a stopped run can continue. |
| **Showing work** | Every tool call appears in the log, and on the desk as a moving paper |
| **Testing** | 17 tests that run in under a second with no model |

**Known weak spots**

- It recognizes common kinds of keys, not every secret. A password in a sentence will get through.
- Tools run with your own permissions. The folder limits are checks in the code, not a sealed sandbox.
- It relies on a beta SDK, pinned to one version.
- Only tried on macOS, and only previewed, not sorted, with thousands of files.

## What broke, and what it taught

- **"Completed" did not mean complete.** A run that hit its step limit still reported the status `completed`, so leftover files were swept into "Other". Read the limit field as well, and give leftovers another round.
- **Asking the model to be faster did nothing. A better tool did.** Instructions to group its calls left a run at 112 seconds. A tool that moves many files took it to 67.
- **Saying no to a question ended the run.** The harness accepts only the answers the model offered, so a reply such as "don't ask me" broke it. The app now starts again with questions switched off.
- **The model summed up the wrong thing.** After 48 files it reported "I sorted all eight items", because it only knew its last round. Counts on screen now come from the app, never from the model.
- **Screenshots hid the bugs in the motion.** Papers landed beside their folders, and folders disappeared. Only a frame by frame recording showed it.

## Look inside

| File | What it does |
| --- | --- |
| [server.mjs](server.mjs) | The model, its instructions, and the link to the page |
| [files.mjs](files.mjs) | The tools and every safety check |
| [secrets.mjs](secrets.mjs) | Finds and removes keys |
| [preferences.mjs](preferences.mjs) | Decides when a question may be asked |
| [runs.mjs](runs.mjs) | The record behind undo, history and continue |
| [public/](public/) | The desk |
| [DESIGN.md](DESIGN.md) | Who it is for, and the rules the interface keeps |

Run the tests with `npm test`.
