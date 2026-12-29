# Contributing

Thank you for helping. Small fixes can go straight to a pull request. For a new lesson or agent, open an issue first so we can agree on the idea.

Found a security problem, such as a way to leak a key or lose someone's files? Please [report it privately](SECURITY.md), not in a public issue.

**Before you write code, read [AGENTS.md](AGENTS.md).** It is the coding standard here, for people and for AI agents. The short version: people come to learn by reading the code, so easy to follow beats short.

## A good lesson

- Teaches **one** idea, and opens with the question it answers.
- Calls the model directly. No framework.
- Runs with one command, and still runs without a key by using prepared replies.
- Those replies behave like a real model. Run it with one, and only write down numbers you measured.
- Has tests for what it promises, not for how it is written.
- Ends with "Try breaking it" and a link to a real agent that uses the idea. Mark an exercise with 🔑 if it needs a real model.

## A good agent

- Lives in its own folder under `agents/` and starts with its own command. It may reuse code from `concepts/`. Any harness or SDK is welcome.
- Has a README with a **harness card**, known weak spots, and **what broke, and what it taught**. End it with the lessons it uses. Copy the layout of the [file organizer](agents/file-organizer/README.md).
- Says plainly what it can change, and what it sends to a model.
- Has tests that need no key.

## House rules

- Never commit keys, `.env` files or real personal files. Use made-up examples.
- Share code only when two folders truly need the same thing.
- Write for someone reading it for the first time. Explain a term where it first appears.

Run the lesson tests with `npm test`, and an agent's tests from its own folder.

The harness drawing is made from [docs/visuals/harness.html](docs/visuals/harness.html).
