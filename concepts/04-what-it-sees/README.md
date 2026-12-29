# 4. What the model sees

**What should a model never get to read?** Every word a tool returns is sent to the model, and often to another company's computers. So the harness decides what goes in: no secrets, and no more than is useful.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-see-dark.png">
  <img alt="The harness drawing with What it sees highlighted, just before the model: no secrets, and not too much." src="../../docs/images/harness-see-light.png">
</picture>

## Run it

```bash
npm run lesson:4
```

The agent reads a settings file that holds a key, a password and 200 lines of clutter. The lesson then prints what the file held next to what the model really saw. All the secrets are made up.

## How it works

[view.mjs](view.mjs) wraps a tool and changes what comes out of it:

- **Hide secrets.** Text that looks like a key or a password is replaced by `[hidden]`.
- **Cut what is too long.** Everything the model reads costs time and money, on every later step too.
- **Say so.** The model is told that something was hidden or cut. Otherwise it may treat half a file as the whole truth.
- **Hide secrets in errors too.** The model reads those as well, and an error can quote the line that holds the password.
- **Hide first, cut second.** Half a key at the cut no longer looks like a key, and would slip through.

Patterns only catch what they know. They lower the risk; they do not remove it. If a file should never be read, refuse to read it.

## Try breaking it

- Swap the two steps, so it cuts before it hides, and run `npm test`. At which length does the key start to leak?
- 🔑 Remove the `cut` message. Does the model still mention that it saw only part of the file?
- Write the password as "my password is correct-horse", or give it a space in the middle. Is all of it caught?

## In a real agent

The [file organizer](../../agents/file-organizer/) checks up to 10 MB of a file for keys, but shows the model only the first 4 KB. Files named `.env` or ending in `.key` are never read at all.

Before: [3. Permission](../03-permission/). Next: [5. Memory](../05-memory/)
