# 3. Permission

**How do you stop an agent before it does something you can't take back?** Put a person between the request and the action, in code. A sentence in the prompt is a wish. A check around the tool is a rule.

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

## Try breaking it

- Move the rule into the task: "ask me before deleting". Remove the wrapper. How sure are you now?
- Change the refusal to just "Error". What does a real model try next?
- Add a second tool that empties a file, without the wrapper. Has the model found a way around you?

## In a real agent

The [file organizer](../../agents/file-organizer/) asks before moving any file that holds a secret. That last experiment is why its ordinary move tools also refuse such files: a guard on one door is no use if another is open.

Before: [2. Tools](../02-tools/). Next: [4. What the model sees](../04-what-it-sees/)
