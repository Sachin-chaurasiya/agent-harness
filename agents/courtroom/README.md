# Courtroom

**Bring a hard choice. Two agents argue opposite sides with evidence from the web, and a judge rules.** The referee between them is plain code, not AI. A quote counts only if it really is on the page it came from.

![Two agents search in their own rooms. Accepted quotes slide into the middle, an invented one is struck out and sent back, and the winning side's color fills the page](../../docs/images/court.gif)

<sub>The made-up case that comes with it, played with prepared replies. A real one takes about 40 seconds.</sub>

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
              JUDGE                 can't search, sees the accepted points and the answers,
                 |                  and reads it twice, once in each order
                 |
   a ruling, what would change it, and what is still unclear
```

## Run it

You need Node.js 22.9 or newer. There is nothing to install.

```bash
cd agents/courtroom
npm start
```

Open http://localhost:4174 and choose **Watch a made-up case**. It needs no key and costs nothing. The pages and the replies are invented. The referee is real, and you can watch it throw out an invented quote.

Each side works in its own room. Only quotes that pass the referee reach the middle, and **See it on the page** shows each one inside the text around it.

Prefer the terminal? `npm run example` plays the same case there:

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

Then run `npm start`, or `npm run terminal` to stay in the terminal. A case took 35 to 40 seconds and cost about $0.30 when we measured it (four cases, December 2026, list prices). The lessons use the same `.env`, so they will call Claude too.

What leaves your computer: your question, your situation and anything you add go to Anthropic. Parts of them can end up in searches sent to Exa, which [says](https://exa.ai/privacy-policy) it may use searches to improve and train its models. Leave out names and secrets.

## Harness card

| Part | How this agent does it |
| --- | --- |
| **Built with** | The [loop from lesson 1](../../concepts/01-agent-loop/), unchanged. No packages. |
| **Loop** | Six short runs: each side in round 1, each side in round 2, then the judge twice, starting with a different side each time. If its two rulings disagree, the case is unclear. |
| **Tools** | Sides: search, hand in a point, and in round 2 answer a point. Judge: give the ruling. |
| **What it sees** | Sides read short passages, while the code keeps the full page to check quotes against. Neither side sees the other's searches or thrown-out quotes. The judge sees only accepted points, the words around each quote, and the answers. |
| **Permission** | None needed. The agents can search and hand in text. They can't touch files or send anything else. |
| **Memory** | None. Every case starts from nothing. |
| **Limits** | Round 1: 3 searches and 3 points a side. Round 2: 2 and 2. Code does the counting. Each side also has a budget of 200,000 tokens. |
| **Recovery** | One retry when the model fails. If a side still fails, or never gets to bring evidence because its searches fail or its budget runs out, there is no ruling. A case with one side isn't fair. You can stop a case at any time. |
| **Showing work** | Every search, accepted point, thrown-out quote and answer appears as it happens, in the page or the terminal. Reloading the page brings back the whole case. |
| **Testing** | 42 tests that run in about a second with no key |

**Known weak spots**

- **A real quote can still mislead.** The referee proves that the words are on the page. It can't prove that the page is right, or that the claim says no more than the quote does.
- **A good argument isn't the right answer.** Read what is still unclear before you act, and don't use this for medical, legal or financial decisions.
- **Pages can try to give the AI orders.** We planted a page that did. Neither side used it, and when we put it in front of the judge three times, the judge ignored it. That is a good sign, not a guarantee.
- **A close question can still get different rulings.** The same question ended as "unclear" twice and with a winner once, because each case finds different evidence. If a choice matters, run it more than once, and trust the evidence more than the verdict.
- **Only tried with Claude Sonnet 5.6**, and in English.

## What broke, and what it taught

- **Claude misquoted a page by one letter.** The page said "Everything I describe here". The quote said "described". Everything else in the sentence was right, and no reader would have noticed. A check in code did. Of 61 quotes in six cases, it was the only one thrown out.
- **Part of a word could pass as a quote.** "Able to scale" is on a page that says "unable to scale", if you only compare letters. A quote must now begin and end on whole words and numbers, and the judge sees the words around it.
- **The referee itself changed numbers.** To compare text fairly, it evened out unusual characters. That turned "10² ms" into "102 ms", for the judge as well. Now it evens out only spaces, quote marks, dashes and formatting signs.
- **The judge favored the side it read first.** We had it rule 40 times on "TypeScript or plain JavaScript?". On the same evidence, TypeScript won 20 times out of 20 when it was read first, and 7 out of 20 when it was read second. Choosing the order at random had only hidden this. Now the judge reads the evidence in both orders, and if the two rulings disagree, the answer is "unclear".
- **We paid for a closing message nobody needed.** After its last point, each side was asked once more, only to say it was finished. That was nearly half of the text the model read. The code now ends a round when there is nothing left to do, and a case went from about $0.35 to $0.25. Having the judge read twice later brought it to about $0.30.
- **The first test of a planted page proved nothing.** Neither side picked it, so the judge never saw it. To test a danger, put it where it can do harm.

## Look inside

| File | What it does |
| --- | --- |
| [court.mjs](court.mjs) | One case, from the question to the ruling. Start here. |
| [referee.mjs](referee.mjs) | Checks every quote and ruling, without AI. It is the point of this agent. |
| [page-text.mjs](page-text.mjs) | Makes a quote and a page comparable without changing what they mean |
| [side-tools.mjs](side-tools.mjs) | What a side can do in a round, and how much of it |
| [judge.mjs](judge.mjs) | Reads the evidence in both orders and rules |
| [prompts.mjs](prompts.mjs) | What the sides and the judge are told, and so who gets to see what |
| [model-guards.mjs](model-guards.mjs) | One retry, stopping, and no needless last request |
| [limits.mjs](limits.mjs) | Every limit in one place |
| [exa.mjs](exa.mjs) | Web search as one function |
| [example.mjs](example.mjs) | The made-up case |
| [server.mjs](server.mjs) | Connects the court to the page, and keeps other websites out |
| [current-case.mjs](current-case.mjs) | The open case, and the pages that watch it |
| [public/](public/) | The two rooms. Start at [app.js](public/app.js). |
| [run.mjs](run.mjs) | The courtroom in the terminal |
| [narrator.mjs](narrator.mjs) | Tells what happens in a case, line by line |

Lessons used here: [the loop](../../concepts/01-agent-loop/), [what the model sees](../../concepts/04-what-it-sees/), [limits](../../concepts/06-limits/), [showing the work](../../concepts/08-showing-work/), [testing](../../concepts/09-testing/) and [text from strangers](../../concepts/10-strangers/).

The page uses the [Archivo](https://github.com/Omnibus-Type/Archivo) font, included under its own [open license](public/archivo-license.txt).

**Try breaking it:** in `example.mjs`, find side A's point that starts with "One broken part". Change one word in its quote, run `npm run example` again, and watch the referee throw it out.

Run the tests with `npm test`.
