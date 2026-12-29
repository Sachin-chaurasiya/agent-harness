# 12. Long conversations

**What should the model see when a chat gets long?** It remembers nothing, so every request has to bring along what it needs. You can send everything again each time, or choose. Choosing what goes in is called context engineering.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-long-dark.png">
  <img alt="The harness drawing with What it sees highlighted: only what it needs to know now. Two signs on it say facts, and latest messages." src="../../docs/images/harness-long-light.png">
</picture>

## Run it

```bash
npm run lesson:12
```

Ada chats with a lamp shop. In her first message she mentions that she is only home after 6 pm. In her eighth message she asks which delivery time suits her. The same chat is held in two ways at once. Compare how much the model has to read, and what it can still see at the end.

With a key, a real model takes part in both chats. That costs about 15 cents.

## How it works

[notes.mjs](notes.mjs) has both ways. Neither changes the loop from lesson 1.

```
Everything                          Facts and latest

message 1                           what is known so far:
all it looked up for message 1        - order 1001: $40, shipped
answer 1                              - only home after 6 pm
message 2                           the latest messages
all it looked up for message 2      the new message
...and so on
the new message
```

The second way sorts what has happened into three kinds:

- **Facts are saved.** An after hook from [lesson 11](../11-hooks/) saves every order that is looked up, so the model can't forget to. What the customer mentions in passing is harder for code to spot, so the model gets a tool to write it down.
- **The latest messages are kept, up to a limit.** Without them, the model has to guess what "it" is in "And if I do not like it?". It is also told when older messages are missing.
- **The rest is dropped.** The shop's pages are long, and the model can open one again.

A new fact replaces the old one. When the lamp ships, "packed" is gone. If you send everything, the model sees both and has to work out which is still true.

### Which one is better?

**Start by sending everything.** It is simple, and in our chats it was just as accurate. Change it when the chats get so long that the cost or old facts become a problem.

We held this chat 10 times each way with Claude Sonnet 5.6 (December 2026, list prices):

| Average for one chat | Everything | Facts and latest |
| --- | --- | --- |
| Text the model read | 35,500 tokens | 19,100 tokens |
| Last answer right | 10 of 10 | 10 of 10 |
| Cost | 8.7 cents | 5.8 cents |

A token is a piece of a word. Eight messages are not a problem for this model, so it found the right answer either way. What you gain here is control: you know what it sees, and old facts are gone.

### Why reading less can cost more

Many model providers give a discount called [prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching). If a request begins exactly like an earlier one, you pay much less for that part: with this model, a twentieth of the normal price. Text that is new costs a quarter more. The discount lasts five minutes unless you ask for longer.

This lesson's own code doesn't use it. With it, the same chats would cost:

| Average for one chat | Everything | Facts and latest |
| --- | --- | --- |
| The customer answers quickly | 2.8 cents | 4.7 cents |
| More than 5 minutes between messages | 6.7 cents | 4.8 cents |

We expected the shorter way to win both times. But if you send everything, the beginning stays the same, so nearly all of it gets the discount. Facts and latest messages change every time. The second row is worked out from five of the chats each way.

So measure before you make things clever.

### What can go wrong

- **Whatever is neither saved nor recent is lost.** Claude wrote down "only home after 6 pm" in all 10 chats, but nothing forces it to.
- **A saved fact can be out of date.** Before you act on one, look it up again.
- **Facts pile up too.** This lesson sets no limit on them. A chat about a hundred orders would need one.
- **One long task still grows.** This shortens a chat between two messages. While the agent works on one message, the loop still sends every step again. Split such a task into rounds, as in [lesson 6](../06-limits/), or replace the old steps with a summary.

A third way is a **subagent**: another run of the same loop, with a conversation of its own, that hands back only its result. The two sides in the [courtroom](../../agents/courtroom/) work like this.

## Try breaking it

- Take away the after hook: `{ after: [] }` in `run.mjs`. What can the model no longer see at the end?
- Save each order under a new name, such as `order 1001, second look`. Which status does the model see now?
- With a key, set `MAX_RECENT_CHARACTERS` to 0. When we did, every answer still made sense, because the saved order says what "it" is. Which question could you add to Ada's chat that would trip it up?

## In a real agent

The [support desk](../../agents/support-desk/) uses these notes for every conversation. Money is the exception: which refunds were paid comes fresh from the shop's records each time, because a saved copy could be out of date.

The [courtroom](../../agents/courtroom/) does something like it between its two rounds. Round 2 doesn't get the whole of round 1, only the accepted points of both sides. The searches and the thrown-out quotes stay behind.

Before: [11. Hooks](../11-hooks/). That was the last lesson. Now see them at work in the [file organizer](../../agents/file-organizer/), the [courtroom](../../agents/courtroom/) and the [support desk](../../agents/support-desk/).
