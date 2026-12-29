# 2. Tools

**Why does the shape of a tool matter as much as the prompt?** The prompt is what you write to the model: `task` and `system` in our code. The shape of a tool is what it is called, what it does and what has to be filled in. It matters because the model has to write out every call in full. A tool that fits the job means less to write, and fewer chances to go wrong.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-tools-dark.png">
  <img alt="The harness drawing with Tools highlighted: the code that really acts." src="../../docs/images/harness-tools-light.png">
</picture>

## Run it

```bash
npm run lesson:2
```

The same model gets the same job twice: sort 12 files into three folders. The first time its tool moves one file. The second time it moves many.

With Claude Sonnet 5.6, four runs of each gave:

| Tool | Tool calls | Model asked | Seconds |
| --- | --- | --- | --- |
| `move_file` | 13 | 3 times | 7.5 |
| `move_files` | 4 | 3 times | 3.9 to 4.4 |

The model was asked equally often both times, because it can put many calls in one reply. The time saved is the time it did not spend writing nine extra calls. Your numbers will differ. With prepared replies the times mean nothing, so use a key for this one.

## How it works

[tools.mjs](tools.mjs) shows four habits worth copying:

- **Describe the tool for a reader who can't see your code.** The description is all the model knows about it.
- **Match the tool to the job.** Sorting a folder means moving many files, so give the model a tool that moves many files.
- **Let part of a batch fail.** One bad name should not stop the others, and the model should hear exactly which one it was.
- **Never trust what the model sends.** It can ask for `../../something`. The check belongs in the tool, not in the prompt. The form in `input` only guides the model: our loop does not check that it was filled in correctly.

You will also hear of **MCP**. It is a common way to borrow tools from another program. To the loop they are tools like any other. But someone else wrote their descriptions and results, so read [lesson 10](../10-strangers/) before you add some.

## Try breaking it

- 🔑 Change the description of `move_files` to just "Move". Does the model still use it well?
- Remove the check in `plain()` and run `npm test`. What could the model now reach?
- Make `move_files` throw on the first bad name, and run `npm test`. What happens to the names after it?

## In a real agent

The [file organizer](../../agents/file-organizer/) took 112 seconds to sort 48 files. Telling the model to "put many calls in one reply" had not helped. With a `move_files` tool it took 67. Those are single runs, not a careful measurement.

Before: [1. The agent loop](../01-agent-loop/). Next: [3. Permission](../03-permission/)
