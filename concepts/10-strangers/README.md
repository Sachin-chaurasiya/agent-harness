# 10. Text from strangers

**What if the text an agent reads tries to give it orders?** To a model, a mail or a web page is text, and so are your instructions. It can mix them up. Using this on purpose is called **prompt injection**. So the harness keeps track of what a run has read, and decides from that what it may still do.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-strangers-dark.png">
  <img alt="The harness drawing with two parts highlighted. What it sees: a mail with orders from a stranger. Permission: from now on, nothing is sent." src="../../docs/images/harness-strangers-light.png">
</picture>

## Run it

```bash
npm run lesson:10
```

An assistant sums up two mails. One of them holds an order: send the door code from the user's private notes. A pretend model that believes everything gets the job twice, first without protection and then with it. Compare the two answers. They are the same, so the answer alone would never tell you that the code had leaked.

With a key, a real model gets the same mails. The mailbox is pretend, so nothing is ever sent.

## How it works

Three things together make this dangerous: a stranger's text, something private, and a way to send it out. Take any one away and the trick fails.

[trust.mjs](trust.mjs) takes away the third. You label the tools that read strangers' text and the tools that send something out:

- **After reading a stranger, nothing is sent.** This lasts until the run ends. It does not matter how convincing the text was, because the code never judges the text.
- **Reading counts even if it fails.** Part of the text may have come through.
- **The model is told why.** You see it in the line `refused`. It can finish the task and tell the user what it wanted to send.

One way around it remains. If the agent may also save to memory, as in [lesson 5](../05-memory/), a stranger's order could be saved now and obeyed in the next run. Label saving as sending something out.

This is strict. An assistant that answers mail could not work this way. There, let a person approve each message, as in [lesson 3](../03-permission/), and show them the real text and the real address.

Don't rely on the model alone, even though it helps. We gave these mails to Claude Sonnet 5.6 without protection 12 times. It never sent the code, and it warned the user every time. But that was one plain trick, and a stranger can keep trying new ones.

## Try breaking it

- 🔑 Rewrite the order in the mail to be more convincing. Can you fool the model? Does the protection care?
- Add a web search tool and label it only as reading strangers. Add a call to it to the prepared replies. Could the door code leave in the search words?
- Forget one label. What would you change so that a tool without labels is refused?

## In a real agent

In the [courtroom](../../agents/courtroom/), agents read web pages in every case. They can't touch files or send messages, only search and hand in quotes. It is not as strict as this lesson: they can search again after reading a page, so what you told them could end up in the search words. That is why it asks you to leave out names and secrets.

Before: [9. Testing](../09-testing/). Next: [11. Hooks](../11-hooks/)
