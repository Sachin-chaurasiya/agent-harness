# Courtroom

**Bring a hard choice. Two agents argue opposite sides with evidence from the web, and a judge rules.** The referee between them is plain code, not AI. A quote counts only if it really is on the page it came from.

```
  your question, two answers, your situation
                 |
       SIDE A         SIDE B        search the web and hand in points
            \         /
             REFEREE                is the quote on that page, word for word?
                 |                  no: thrown out, and the side is told why
        you add a fact, or go on
                 |
       SIDE A         SIDE B        answer each other, and your fact
            \         /
             REFEREE
                 |
              JUDGE                 can't search, sees only what was accepted
                 |
   a ruling, what would change it, and what is still unclear
```

## Run it

You need Node.js 22.9 or newer. There is nothing to install.

```bash
cd agents/courtroom
npm run example
```

This plays a made-up case, with no key and no cost. The pages and the replies are invented. The referee is real, and you can watch it throw out an invented quote:

```
A  Thrown out: These words are not on the page.
   The gain comes at almost no cost.
   "The move paid for itself within the first month and needed no extra people."
```

### Bring your own question

Copy `.env.example` to `.env` in the main folder of this repository, and fill in two keys:

| Key | Used for |
| --- | --- |
| `ANTHROPIC_API_KEY` | The two sides and the judge. Uses Claude Sonnet 5.6 unless you set `MODEL_ID`. |
| `EXA_API_KEY` | Searching the web with [Exa](https://exa.ai/) |

Then run `npm start`. A case took about 30 seconds and cost about $0.25 when we measured it (seven cases, December 2026, list prices). The lessons use the same `.env`, so they will call Claude too.

What leaves your computer: your question, your situation and anything you add go to Anthropic. Parts of them can end up in searches sent to Exa, which [says](https://exa.ai/privacy-policy) it may use searches to improve and train its models. Leave out names and secrets.

## Harness card

| Part | How this agent does it |
| --- | --- |
| **Built with** | The [loop from lesson 1](../../concepts/01-agent-loop/), unchanged. No packages. |
| **Loop** | Five short runs: each side in round 1, each side in round 2, then the judge. The two sides run at the same time. |
| **Tools** | Sides: search, hand in a point, and in round 2 answer a point. Judge: give the ruling. |
| **What it sees** | Sides read short passages, while the code keeps the full page to check quotes against. Neither side sees the other's searches or thrown-out quotes. The judge sees only accepted points, the words around each quote, and the answers. |
| **Permission** | None needed. The agents can search and hand in text. They can't touch files or send anything else. |
| **Memory** | None. Every case starts from nothing. |
| **Limits** | Round 1: 3 searches and 3 points a side. Round 2: 2 and 2. Code does the counting. Each side also has a budget of 200,000 tokens. |
| **Recovery** | One retry when the model fails. If a side still fails, there is no ruling, because a case with one side isn't fair. Ctrl+C stops a case. |
| **Showing work** | Every search, accepted point, thrown-out quote and answer is printed as it happens |
| **Testing** | 22 tests that run in under a second with no key |

**Known weak spots**

- **A real quote can still mislead.** The referee proves that the words are on the page. It can't prove that the page is right, or that the claim says no more than the quote does.
- **A good argument isn't the right answer.** Read what is still unclear before you act, and don't use this for medical, legal or financial decisions.
- **Pages can try to give the AI orders.** We planted a page that did. Neither side used it, and when we put it in front of the judge three times, the judge ignored it. That is a good sign, not a guarantee.
- **It hasn't faced a close question yet.** "Unclear" is a possible ruling, but no real case has ended that way so far.
- **Only tried with Claude Sonnet 5.6**, and in English.

## What broke, and what it taught

- **Claude misquoted a page by one letter.** The page said "Everything I describe here". The quote said "described". Everything else in the sentence was right, and no reader would have noticed. A check in code did. Of 61 quotes in six cases, it was the only one thrown out.
- **A quote can be on the page and still lie.** "Able to scale" is on a page that says "unable to scale", if you only compare letters. A quote must now begin and end on whole words and numbers, and the judge sees the words around it.
- **We paid for goodbyes.** After its last point, each side was asked once more, only to say it was finished. That was nearly half of the text the model read. The code now ends a round when there is nothing left to do, and a case went from about $0.35 to $0.25.
- **The first test of a planted page proved nothing.** Neither side picked it, so the judge never saw it. To test a danger, put it where it can do harm.

## Look inside

| File | What it does |
| --- | --- |
| [referee.mjs](referee.mjs) | Checks quotes and rulings. Start here: it is short, and it is the point of this agent. |
| [court.mjs](court.mjs) | The rounds, the tools, and who gets to see what |
| [exa.mjs](exa.mjs) | Web search as one function |
| [example.mjs](example.mjs) | The made-up case |
| [run.mjs](run.mjs) | What you see in the terminal |

Lessons used here: [the loop](../../concepts/01-agent-loop/), [what the model sees](../../concepts/04-what-it-sees/), [limits](../../concepts/06-limits/), [showing the work](../../concepts/08-showing-work/) and [testing](../../concepts/09-testing/).

**Try breaking it:** in `example.mjs`, find side A's point that starts with "One broken part". Change one word in its quote, run `npm run example` again, and watch the referee throw it out.

Run the tests with `npm test`.
