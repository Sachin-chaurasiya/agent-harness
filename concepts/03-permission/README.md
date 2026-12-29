# 3. Permission

**How do you stop an agent before it does something you can't take back?** Put a person between the request and the action, in code. The model can ignore a sentence in the prompt. It can't get past a check around the tool.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-permission-dark.png">
  <img alt="The harness drawing with Permission highlighted, between the model and its tools." src="../../docs/images/harness-permission-light.png">
</picture>

## Run it

```bash
npm run lesson:3
```

The model is told to delete two files from a pretend folder. Say yes to one and no to the other, then compare what the model claims with what is really left.

## How it works

[permission.mjs](permission.mjs) is a few lines that wrap any tool. The loop from lesson 1 does not change, and the tool does not know it is being guarded.

- **Only a clear yes counts.** Pressing Return, closing the terminal or an unexpected answer all mean no.
- **A no is an answer, not an error to work around.** The model is told so plainly, and carries on with the rest.
- **The person sees the real request.** The question is built from what the tool will receive, not from the model's own description of it.

**Be most careful with a tool that runs commands.** One command can do anything that you can do on your computer. A list of forbidden words does not help, because there is always another way to write the same thing. Ask before every command, and run it in a sandbox: a closed-off place without your files, your keys or the internet. No agent here has such a tool.

## Try breaking it

- 🔑 Move the rule into the task: "ask me before deleting". Remove the wrapper. How sure are you now?
- 🔑 Change the refusal to just "Error". What does the model try next?
- Add a second tool that empties a file, without the wrapper. Has the model found a way around you?

## In a real agent

The [file organizer](../../agents/file-organizer/) asks before it moves a file with secrets into its Confidential folder. That last experiment is why its ordinary tools refuse to sort such files: a guard on one door is no use if another is open.

It is also a lesson in saying exactly what a permission covers. We once wrote that it asks "before touching" such files. In fact it first takes every file out of its subfolder without asking, so a file you say no to is no longer where it started.

Before: [2. Tools](../02-tools/). Next: [4. What the model sees](../04-what-it-sees/)
