# pr-review

**Review a GitHub PR with your agent, in a local page.** The agent prepares the reading, you review in the browser, and nothing goes to GitHub before your click.

![A scene of the tour: Lea orders with a balance that is too low, before and now](docs/tour.png)

**[Try it on a made-up PR](https://c18t-com.github.io/skills/demo/)**: the real page, in your browser, nothing to install.

<sub>Screenshots show a made-up PR.</sub>

## What you gain

| | |
| --- | --- |
| **The change told in scenes** | The page is a tour and nothing else: one question per screen, and for each, animated scenes in plain words. Who tries what, what happened before, what happens now, one beat at a time, at your pace. Nothing technical shows until you unfold it. |
| **What breaks, what moved** | The tour then gathers the breaking changes and who they hit, shows which part of the product now holds which responsibility and who depends on whom, before and after, and points at the few places that deserve a real read. |
| **The code, one click away** | The screen "where to read" lists every file of the change, the ones with nothing to judge folded apart. A file opens over the tour with its note and its diff, and closing it brings you back to the same screen and the same step. |
| **Proof that is run** | Every claim says how far it is proven: read only, replayed on the code before and after, or contradicted, and whether a test of the repository guards it. Before the page opens, the agent replays every claim in temporary copies; one button replays again what could not run, with the model and effort you choose. |
| **Explanations where you would stumble** | A lock, an implicit business rule, a call whose effect cannot be read on the spot: the agent explains it on the line, with a use case. These never go to GitHub. |
| **Behaviour checked** | Each scene is split into claims. The agent follows each one through the whole code base, the data path and the other side of the API included, and says whether it is proven, not proven or contradicted, with the files and lines. |
| **A verdict you can challenge** | Discuss any check, proven or not: the agent verifies what you tell it in the code, then revises the verdict and its proof. |
| **Answers on the line** | Ask a question on a line, a range of lines, a file or a check: the agent answers in the page, from the code, and you can follow up. A discussion or a check can become a review remark, written by the agent. |
| **A chat that acts** | Ask about the whole review, or have the page handled for you: "mark all the index files as viewed", "dismiss the findings about tests". |
| **The threads already there** | Review threads open on GitHub show on their lines, resolved and outdated ones marked. You reply from the page; the reply goes out with your review. |
| **Findings you can trust** | Before the page opens, a code review, run by the [review-diff](https://github.com/c18t-com/skills/tree/main/plugins/review-diff) plugin, reads the change on twelve topics (bugs, business behaviour, limitations, security, reversibility, data flow, code quality, simplification, conventions, tests, forgotten surfaces, user journey), then has each serious finding proven by a reviewer who did not find it. Each one comes sorted by how serious it is (blocking, to fix, to decide, minor, beside the change), with its use case, what happens if it is left or fixed, and the fix. One screen of the tour lists the problems and shows them one at a time, the claims that failed their proof included: you discuss, keep or dismiss each one, then publish them or send them to the session to fix; those ruled out stay listed with the reason. |
| **A clean review** | Your notes, even rough, become review comments: one label each (`issue`, `question`, `suggestion`, `minor`, `thought`), posted in your language or, if you choose so, in English with the same text in your language next to it, the real code they are about, the reason behind each issue and, when there is one, an illustrative fix. You sort them one by one (keep, dismiss, reword, set aside as out of scope, which is listed and not posted), then publish as a single review. |
| **You stay in control** | Nothing is posted or fixed without you. The verdict is suggested from what you kept (a blocking comment kept: "Request changes"; comments and nothing blocking: "Comment"; nothing: "Approve"; your own PR: "Comment" only) and follows your sorting; you have the last word. Right above the button, the page says what goes out: the PR, the verdict, the number of comments. |
| **Others on the PR** | Reviews, comments and threads posted by other people or bots show in the page, checked every minute, and anything new opens in a window that stays until you say you have seen it. In the draft, a comment that repeats one of them is flagged with its author and whether that thread is still open: you decide whether to post it. |
| **Reading that shows** | Once published, a recap shows the time read, the files reviewed and your reviews over the last 12 weeks. |
| **Pick up where you left off** | Reviewed files, remarks and draft are kept: run the skill again to resume. If the PR moved in the meantime, the agent updates the reading for the files that changed. |

## How it looks

**1. Understand the change** — a scene, played step by step: before, and now.

![A scene of the tour: Lea orders with a balance that is too low, before and now](docs/tour.png)

**2. See what holds** — what is proven, and what was only read.

![What is proven: actions replayed on the code before and after, and the ones only read](docs/checks.png)

**3. Read, ask, decide** — a file opens over the tour; questions and verified findings sit on their lines.

![Diff with a question answered by the agent](docs/diff.png)

**4. Sort and publish** — one comment at a time, then a verdict, sent when you click.

![Review draft: a comment sorted with its code, the posted text and its translation](docs/draft.png)

The page follows the browser language (English and French, English as fallback); the agent writes in the language you use with it.

## Requirements

- `node` 20.11 or later, no dependency to install
- `git`
- [`gh`](https://cli.github.com/), logged in (`gh auth login`), for a PR only
- [`review-diff`](https://github.com/c18t-com/skills/tree/main/plugins/review-diff) 0.5.0 or later, the plugin that runs the code review, installed along with this one; without it the page opens all the same, with no findings

## Installation

With Claude Code, as a plugin:

```sh
claude plugin install pr-review --marketplace c18t-com/skills
```

`review-diff`, the plugin that runs the code review, comes with it. In a session already open, type `/reload-plugins` afterwards.

Or as a clone, to work on it:

```sh
git clone https://github.com/c18t-com/skills
claude --plugin-dir skills/plugins/review-diff --plugin-dir skills/plugins/pr-review
```

With another tool, give `SKILL.md` to the agent: everything goes through `node server.mjs`. For the code review, clone [review-diff](https://github.com/c18t-com/skills/tree/main/plugins/review-diff) and tell the agent where it is.

## Usage

From a clone of the PR's repository, whose `origin` points to GitHub:

```
/pr-review 280
```

A PR URL works too. Without a number, it is the PR of the current branch. The page opens on `http://127.0.0.1:<port>/`.

Without a PR, ask for a branch or your local changes (`/pr-review the feat/x branch`, `/pr-review my uncommitted changes`). The agent runs `server.mjs prepare --branch [name] [--base ref]` (a local branch or one only on `origin`, against its merge base with the default branch) or `prepare --uncommitted` (what is not committed, untracked files included, against `HEAD`). Neither needs `gh`; the review is saved as a Markdown file instead of going to GitHub.

State is kept in `~/.local/state/pr-review/<owner>__<repo>__<number>/`, and the date of each published review in `~/.local/state/pr-review/history.json`, for the recap.

Shortcuts, on the tour: `Space` `↓` `↑` step, `←` `→` screen. In a file: `j` `k` file, `v` viewed, `c` comment, `s` unified or side by side, `Esc` back to the tour. `?` help.

To comment on a line, click its number; for a range, drag across the numbers. By keyboard: Tab to a line number, arrows to move, Shift for a range, Enter to comment.

The diff is syntax-highlighted, hidden lines open 30 at a time or all at once, and a large diff stays folded until you ask for it.

## Updating

The plugin:

```sh
claude plugin marketplace update c18t-com
claude plugin update pr-review@c18t-com
```

A clone:

```sh
node skills/plugins/pr-review/server.mjs update
```

It runs `git pull --ff-only` in the skill's folder and refuses if it has local changes; each review checks for a newer version and the agent tells you. Either way, nothing updates without you. The one exception is `review-diff`: the agent updates it at the start of each review, and asks you to type `/reload-plugins` when a new version came in.

## Settings

The models and effort levels offered for a replay asked from the page, and the language of what is posted, come from a file you write:

- `~/.config/pr-review/config.json` for yourself;
- `.pr-review.json` at the repository root for the team, to be committed. It takes precedence, except in the review of a PR that adds or changes it: until it is merged, it is only its author's proposal.

```json
{
  "models": ["opus", "sonnet"],
  "efforts": ["low", "medium", "high"],
  "postedLanguage": "english"
}
```

`postedLanguage` is optional: with `"english"`, what the draft posts on GitHub is written in English; without it, in your language. The draft screen changes it too.

## Who does what

| The server computes | The agent understands |
| --- | --- |
| Diff, generated files, line numbers, proof counts | Groups, scenes, explanations |
| Validation of the plan, findings and draft | Behaviour checks, answers, verification of findings |
| Publication to GitHub | Rewording |

The server refuses whatever is incomplete and says what to fix, so the result does not depend on the model. `SKILL.md` tells the agent how to write its part.

**Local only.** The server listens on `127.0.0.1`, stops when you leave the review from the page or after 30 minutes with neither an agent listening nor the page on screen, and serves the page only with the key in the link the agent gives. The state of a review is readable only by your user.

## Development

```sh
node --test test.mjs
```

`mise.toml` pins the versions of `node` and `gh` used for development: with [mise](https://mise.jdx.dev/), `mise install` gets them.

`ui/hljs.min.js` is [highlight.js](https://highlightjs.org/) 11.11.1, under the BSD-3-Clause license.

The landing page is `docs/index.html` in English and `docs/fr/index.html` in French, sharing `docs/landing.css`, served by GitHub Pages. It embeds `docs/demo/`: a copy of `ui/` on a made-up PR (`data.json`, and `data.fr.json` for French), with the server and the agent played in the browser by `demo.js`. Run `node demo.mjs` after a change in `ui/` to refresh the copy; the tests fail when it is behind. `docs/fonts/` holds [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), under the SIL Open Font License 1.1.
