# Agent Harness

**Learn how AI agents really work by building the part around the model.**

An AI model reads text and writes text back. That is all it does. It can't open a file, send a mail or remember yesterday. An assistant seems to do these things because ordinary code around the model does them. That code is called the *harness*.

When the model writes "please read notes.txt", the harness decides whether that is allowed, reads the file, and shows the model what it says. It also remembers, stops in time and helps to recover when things go wrong. This repository teaches it one small idea at a time, then shows the ideas working together in complete agents.

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/harness-phone-dark.png">
  <source media="(max-width: 600px)" srcset="docs/images/harness-phone-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/harness-dark.png">
  <img alt="Your task goes into the harness. The harness shows the model what has happened, the model picks the next step, permission is checked, a tool acts, and the result goes back around until no more tools are needed. Memory, limits, recovery, showing work and testing support the loop." src="docs/images/harness-light.png">
</picture>

## Start in two minutes

You need [Node.js](https://nodejs.org) 22.9 or newer (`node -v` shows yours). There is nothing to install and no key is required.

```bash
git clone https://github.com/Sachin-chaurasiya/agent-harness.git
cd agent-harness
npm run lesson:1
```

Without a key, prepared replies stand in for the model, so you can run every lesson for free. They don't react to what you change, though, so the exercises marked 🔑 need a key. If `ANTHROPIC_API_KEY` is already set in your shell, the lessons use it, and say so.

## Use the model you like

The ideas here are not tied to one company. Every model needs a loop, tools, permission and limits around it. What you can plug in today:

| | Anthropic | OpenAI | Local models, such as Ollama |
| --- | --- | --- | --- |
| **Lessons** | Yes | Not yet | Not yet |
| **File organizer** | Yes, and tested with Claude | Built in, not yet tried with a real key | Built in, not yet tried with a real model |
| **Courtroom** | Yes, and tested with Claude | Not yet | Not yet |
| **Support desk** | Yes, and tested with Claude | Not yet | Not yet |

For the lessons, copy `.env.example` to `.env` in this folder and add an [Anthropic API key](https://platform.claude.com/). They make only a handful of small requests. The [file organizer's page](agents/file-organizer/README.md#choose-a-model) shows how to choose a model there. It has its own `.env` file.

Want another provider in the lessons, the courtroom and the support desk? Each one has its own message format, and [concepts/model.mjs](concepts/model.mjs) is the one place that calls the model. Translate to and from that format there, and the loop does not have to change. A few other files only look whether there is a key: search for `ANTHROPIC_API_KEY` to find them.

## Learn one idea at a time

Each lesson is a short read and a few small files. They call the model directly, with no framework, so nothing is hidden.

| Lesson | The question it answers |
| --- | --- |
| [1. The agent loop](concepts/01-agent-loop/) | What makes a model an agent? |
| [2. Tools](concepts/02-tools/) | Why does the shape of a tool matter as much as the prompt? |
| [3. Permission](concepts/03-permission/) | How do you stop an agent before it does something you can't take back? |
| [4. What the model sees](concepts/04-what-it-sees/) | What should a model never get to read? |
| [5. Memory](concepts/05-memory/) | How does an agent know what you told it last week? |
| [6. Limits](concepts/06-limits/) | When should it stop, and what about the work that is left? |
| [7. Recovery](concepts/07-recovery/) | What if it did the wrong thing, or stopped halfway? |
| [8. Showing the work](concepts/08-showing-work/) | How do you let people trust something they can't see? |
| [9. Testing](concepts/09-testing/) | How do you test something that answers differently every time? |
| [10. Text from strangers](concepts/10-strangers/) | What if the text it reads tries to give it orders? |
| [11. Hooks](concepts/11-hooks/) | How do you make a rule hold every time? |
| [12. Long conversations](concepts/12-long-conversations/) | What should the model see when a chat gets long? |

## See the ideas in real agents

### [File organizer](agents/file-organizer/)

It sorts a messy folder while you watch, asks before it puts a file with secrets into a Confidential folder, and can undo a run.

[![Papers fly out of old folders into one pile, then into new, named folders](docs/images/desk.gif)](agents/file-organizer/)

<sub>Recorded with made-up files and a stand-in model. With Claude, 48 files take about a minute.</sub>

This one needs a key or a local model, and one install step. [Its page](agents/file-organizer/#run-it) shows how.

### [Courtroom](agents/courtroom/)

Bring a hard choice. Two agents argue opposite sides with evidence from the web, and a judge rules. The referee is plain code: a quote counts only if it really is on the page. It is built on the loop from lesson 1, with nothing to install.

[![Two agents search in their own rooms. Accepted quotes slide into the middle, an invented one is struck out and sent back, and the winning side's color fills the page](docs/images/court.gif)](agents/courtroom/)

<sub>A made-up case with prepared replies. A real one takes about 40 seconds.</sub>

Watch it yourself, no key needed. Run this and open http://localhost:4174:

```bash
npm --prefix agents/courtroom start
```

### [Support desk](agents/support-desk/)

A support agent for a made-up lamp shop. The AI talks to the customer, and plain code decides about the money: small refunds go through, large ones wait for a colleague, and a convincing story changes nothing. It is built on lessons 11 and 12, with nothing to install.

[![Four lamps hang over a chat. A refund passes under them, and each lamp lights up for a yes. A large one stops at the fourth lamp and waits for a colleague](docs/images/lamps.gif)](agents/support-desk/)

<sub>A made-up chat with prepared replies. The checks and receipts are real.</sub>

Watch it yourself, no key needed. Run this and open http://localhost:4175:

```bash
npm --prefix agents/support-desk start
```

Every agent here has a **harness card**, a table of its loop, tools, permissions, memory and limits, and a **what broke** section on the mistakes made while building it.

## Find your way around

```
concepts/     one idea per folder: read it, run it, break it
agents/       complete agents, each runs on its own
docs/         pictures and their sources
```

## Take part

Questions, corrections and new lessons are welcome: [open an issue](https://github.com/Sachin-chaurasiya/agent-harness/issues). It is built on a Mac and tested automatically on Linux. We have not tried Windows, so tell us how it goes. [CONTRIBUTING.md](CONTRIBUTING.md) explains what makes a good lesson or agent, and [AGENTS.md](AGENTS.md) how the code should read.

[MIT licensed](LICENSE).
