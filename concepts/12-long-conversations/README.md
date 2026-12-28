# 12. Long conversations

**What should the model see when a chat gets long?** It remembers nothing, so every request has to bring along what it needs. You can send everything again each time, or choose. Choosing what goes in is called context engineering.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-long-dark.png">
  <img alt="The harness drawing with What it sees highlighted, and two signs on it: facts, and latest messages." src="../../docs/images/harness-long-light.png">
</picture>

## Run it

```bash
npm run lesson:12
```

Ada chats with a lamp shop. In her first message she mentions that she is only home after 6 pm. Eight messages later she asks which delivery time suits her. The same chat is held in two ways at once. Compare how much the model has to read, and what it can still see at the end.

With a key, a real model takes part in both chats. That costs a few cents.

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

We held this chat 10 times each way with Claude Sonnet 5.6 (December 2026, list prices):

| Average for one chat | Everything | Facts and latest |
| --- | --- | --- |
| Text the model read | 35,500 tokens | 19,100 tokens |
| Last answer right | 10 of 10 | 10 of 10 |
| Cost | 8.7 cents | 5.8 cents |
| Cost with prompt caching | 2.8 cents | 4.7 cents |
| Cost with prompt caching, if each message comes more than 5 minutes after the last | 6.7 cents | 4.8 cents |

A token is a piece of a word. [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) is a discount: if a request begins exactly like an earlier one, that part costs a twentieth of the normal price. In return, text that is new costs a quarter more the first time. By default the discount lasts five minutes. This lesson's own code doesn't use it, so you pay what the row "Cost" says. The last row is worked out from five of the chats each way.

We expected the shorter way to win. It didn't always:

- **Reading less can cost more.** Sending everything keeps the beginning the same, so nearly all of it gets the discount. Facts and latest messages change every time.
- **It depends on your customers.** If they take their time, the discount is gone, and the shorter way is cheaper again.
- **Eight messages are not a problem for this model.** It found the right answer either way. The gain here is control: you know what it sees, and old facts are gone.

So measure before you make things clever. Sending everything is a good start.

### What can go wrong

- **Whatever is neither saved nor recent is lost.** Claude wrote down "only home after 6 pm" in all 10 chats, but nothing forces it to.
- **A saved fact can be out of date.** Before you act on one, look it up again.
- **Facts pile up too.** This lesson sets no limit on them. A chat about a hundred orders would need one.

## Try breaking it

- Take away the after hook: `{ after: [] }` in `run.mjs`. What can the model no longer see at the end?
- Save each order under a new name, such as `order 1001, second look`. Which status does the model see now?
- With a key, set `MAX_RECENT_CHARACTERS` to 0. When we did, every answer still made sense, because the saved order says what "it" is. Which question could you add to Ada's chat that would trip it up?

## In a real agent

The [support desk](../../agents/support-desk/) uses these notes for every conversation. Money is the exception: which refunds were paid comes fresh from the shop's records each time, because a saved copy could be out of date.

The [courtroom](../../agents/courtroom/) does something like it between its two rounds. Round 2 doesn't get the whole of round 1, only the accepted points of both sides. The searches and the thrown-out quotes stay behind.

Before: [11. Hooks](../11-hooks/). That was the last lesson. Now see them at work in the [file organizer](../../agents/file-organizer/), the [courtroom](../../agents/courtroom/) and the [support desk](../../agents/support-desk/).
