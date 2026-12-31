# Cost trials (2026-12-30)

Record of the trials run to make a review cost as little as possible without
losing quality. Kept so that the next change of model or of structure can be
compared with the same method, and so that what was already tried is not
tried again.

## Method

- Each trial is one headless review of a fixture of `tests/fixtures/`:
  `claude -p "/review-diff:review-diff <branch>" --model <session model> --permission-mode bypassPermissions --output-format json`,
  run in the fixture's directory. `total_cost_usd` and `modelUsage` of the
  JSON give the cost, subagents included; the session transcripts
  (`~/.claude/projects/<directory>/`) give the cost per agent.
- A variant is a copy of the plugin under another name, loaded with
  `--plugin-dir`, so that the installed plugin stays the reference.
- Quality: one grader (Sonnet) per fixture reads the reports of all the
  variants side by side, without knowing what differs, and scores each line
  of the "Expected in the report" header of the fixture: 1 found in the right
  section, 0.5 found in the wrong one, 0 missing; a trap reported as a
  finding loses its point. It also counts the wrong findings under "Blocking"
  or "To fix", and compares how readable the reports are.
- One run per variant and per fixture: a gap of half a point on one fixture
  is noise. Fable was never used. 71 reviews in all, about 71 USD.
- Prices per million tokens at the time (input / output / cache read / cache
  write 5 min): Opus 5.6 4 / 20 / 0.20 / 5, Sonnet 5.6 2 / 10 / 0.10 / 2.50,
  Haiku 5.5 0.10 / 0.50 / 0.01 / 0.125 (five times more above 100k tokens of
  prompt), Fable 5.2 8 / 40 / 0.20 / 10.

## Where the money went (reference, level 3: 2.25 USD)

| Actor | Model | Cost | Why |
|---|---|---|---|
| Orchestrator | Opus (the session) | 0.83 | 44k tokens before the first word (the user's tools, plugins and skills), then every report read and the final report written |
| 4 reviewers | Opus | 1.24 | 24.5k tokens each before reading a line of the change: every tool of the session and the user's CLAUDE.md |
| Verifier | Sonnet | 0.17 | same 25k tokens of start-up |

Writing the context into the cache is about 70% of the bill, the words
produced about 20%. The start-up context of the subagents was the first
thing to cut.

## Round 1: models (levels 3, 4, 6, 7)

| Variant | Session | Reviewers | Verifier | Cost | Score /32 | Time |
|---|---|---|---|---|---|---|
| A, reference | Opus | Opus | Sonnet | 8.02 | 31 | 551 s |
| B | Sonnet | Opus | Sonnet | 6.89 | 31 | 473 s |
| C | Sonnet | Sonnet | Sonnet | 4.06 | 31 | 450 s |
| E | Sonnet | Sonnet | Haiku | 3.82 | 32 | 754 s |
| G | Sonnet | Haiku | Sonnet | 2.66 | 30.5 | 1407 s |

- Sonnet reviewers find what Opus reviewers find, at half the price.
- A Haiku verifier proves as many findings by a test as a Sonnet one
  ([tested] marks: 24 against 24 on levels 3, 6, 7), but takes longer.
- Haiku reviewers (G) are rejected: a double charge moved to "Open doubts",
  two traps of level 4 reported, three times slower, and their context goes
  past 100k tokens, where Haiku costs five times more.

## Round 2: lighter agents (levels 3, 4, 6, 7; level 4 scored on 8 lines)

"Light" = `tools: Read, Grep, Glob, Bash` and `omitClaudeMd: true` in the
agents, and a `verifier` agent instead of a general subagent. The start-up
context of a subagent goes from 24.5k to 5k tokens. The rules files are not
lost: the brief lists them and the agents read them from there.

| Variant | Session | Reviewers | Verifier | Cost | Score /33 | Time |
|---|---|---|---|---|---|---|
| L | Sonnet | Sonnet, light | Sonnet, light | 3.19 | 32.5 | 402 s |
| M, **kept** | Sonnet | Sonnet, light | Haiku, light | 2.84 | 33 | 638 s |
| H | Sonnet | bugs and security Sonnet, quality and tests Haiku | Haiku | 2.56 | 30 | 1693 s |
| N | Haiku | Sonnet, light | Sonnet, light | 2.03 | 32 | 845 s |

- H rejected: on level 4 (the correct change) it asks for a fix that is not
  one, and the verdict goes from "ready" to "ready after 1 fix".
- N rejected: the report is the least readable on three levels out of four
  (long, internal jargon), and the double charge of level 6 ends in "Open
  doubts".

## Round 3: `model: sonnet` in the frontmatter of SKILL.md (rejected)

The idea: the review costs the same whatever the model of the session. It
does not work. The model of a skill holds for one turn; the subagents run in
the background, so their reports come back in later turns, on the model of
the session, which then writes the whole context into its own cache a second
time. Measured on level 3 with an Opus session: the orchestrator costs about
0.92 USD, against 0.83 without the field. Removed.

## Round 4: the whole skill in a subagent (`context: fork`)

Frontmatter of SKILL.md: `context: fork`, `model: sonnet`,
`background: false`. The skill then runs in a subagent on Sonnet from start
to end, and its final answer is shown as is: the session's model takes no
turn at all (no Opus token in `modelUsage` with an Opus session).

| Levels 3, 6, 7 | Reference (A) | Kept, Opus session (F) | Kept, Sonnet session (S) | Fork (K), any session |
|---|---|---|---|---|
| Cost | 6.69 | 4.06 | 2.61 | 2.07 (-69%) |
| Score /25 | 24 | - | 24.5 | 24.5 |
| Time | 500 s | 781 s | 657 s | 598 s |

Level 3 with a Sonnet session costs the same as with an Opus one: 0.71
against 0.70 USD. The reports read like those of a Sonnet session.

What it breaks as is:

- The forked skill has no `AskUserQuestion` tool, even with
  `background: false` (checked in an interactive session with a one-question
  skill: it answers that the tool is missing). The questions of step 0
  (local or GitHub), of step 4 (linked repositories), of step 6 and the
  one-by-one triage of `github.md` cannot be asked from there.
- It does not see the conversation: an intent the user gave just before is
  not added to the brief.
- What follows the report ("fix 2 and 4", "this one is intended") happens in
  the session, which has the report but not the instructions of the skill
  (dismissed findings file, format of the questions) nor the reviewers'
  reports.

## Round 5: the skill rewritten for the subagent (kept)

The questions asked before the review become arguments (`github`, the linked
repositories, what the change must do), each with a default the report
states. What needs answers after the review stays in the session: the user
answers the local report, and a second skill, `/review-diff:publish`, does
the triage, the verdict and the publication of the GitHub plan.

| Opus session | Level 3 | Level 6 | Level 7 | PR #4 of this repository, `github` |
|---|---|---|---|---|
| Cost | 0.72 | 0.73 | 0.78 | 0.70 |
| Score | 10/10 | 9/9 | 6/6 | plan written, nothing posted |
| Time | 195 s | 281 s | 160 s | - |

No Opus token in any of them. `/review-diff:publish 4`, run headless without
the right to post, finds the plan, checks that the PR has not moved and asks
its first triage question (0.17 USD on Sonnet). Not tested: the triage with
real answers and the publication itself, which need the user.

The grader noted that the last line of the local report read like an
instruction to the assistant; SKILL.md now asks for a line written for the
user, and for a report that does not tell how it was produced.

## Round 6: questions first, reports kept (kept)

Three requests of the user after round 5: be asked the questions before the
review instead of writing the answers in the command, keep the proof of the
findings, and not have to type the second command for GitHub.

- `review-diff` becomes a short skill run by the session: it asks the
  destination, the fork approval and the linked repositories (every time,
  the saved list first), launches `run`, the forked skill of round 5, writes
  its answer to the user as it is, then offers `publish` for GitHub.
- The answer of a forked skill launched by the session is not shown to the
  user (checked in an interactive session: the screen only says "Done"), so
  the session has to write the report again. That is the only real cost left
  in the session.
- Each reviewer and verifier writes its report to a file of
  `~/.claude/review-diff/reports/<repository>/<date>/`, and answers with its
  path; the orchestrator reads the files. The directory is kept.

| Opus session | Level 3 | Level 6 | Level 7 |
|---|---|---|---|
| `run` typed directly, cost | 0.85 | 0.81 | 0.85 |
| Score | 10/10 | 9/9 | 6/6 |
| `review-diff` then `run`, cost | 1.13 (0.39 on Opus) | - | 1.19 (0.33 on Opus) |

- Keeping the reports costs about 0.10 USD per review against round 5: one
  more turn for each subagent and for the orchestrator.
- The Opus part of the full path is mostly the start-up context of a
  headless session (32k tokens written, 0.26 USD), which a session already
  open has paid. What a review adds to an open session is the report written
  a second time: about 6k tokens of output, 0.12 USD on Opus, an estimate of
  0.24 on Fable.
- The two questions were seen in an interactive session on PR #4, then the
  run was stopped before the review. Not tested: the offer to publish after
  a GitHub plan, and the publication.
- On level 3 the orchestrator wrote its batch with a shell glob that zsh
  refused, and the verifier rebuilt the list from the reports. SKILL.md now
  asks for the Write tool and the full path; not run again since.

## Final check: the 8 levels

| | Reference (A) | Kept, Opus session (F) | Kept, Sonnet session (S) |
|---|---|---|---|
| Cost of the 8 reviews | 15.50 | 9.49 (-39%) | 5.72 (-63%) |
| Cost per review | 1.33 to 2.25 | 0.83 to 1.39 | 0.47 to 0.92 |
| Score /65 | 62 | 61.5 | 61.5 |
| Wrong findings under "Blocking" or "To fix" | 0 | 0 | 0 |
| Time for the 8 reviews | 1007 s | 1557 s | 1351 s |

Score per level (1 to 8): A 6, 10, 9.5, 8, 9, 9, 6, 4.5; F 6, 9.5, 10, 7.5,
8.5, 9, 6, 5; S 6, 9.5, 10, 7.5, 8.5, 9, 6, 5.

F was run with the frontmatter field of round 3, so it overstates the cost of
an Opus session by about 0.10 USD per review.

Readability, as the graders saw it: F is as clear as A. S finds the same
defects but writes a terser report: on level 2 it leaks a sentence about its
own progress and gives amounts in raw cents, on level 7 several "If fixed"
lines only say "the previous behavior". The words of the report come from the
model of the session, not from the plugin.

## What was kept

- The four reviewers: `model: sonnet`, `tools: Read, Grep, Glob, Bash`,
  `omitClaudeMd: true`.
- A `verifier` agent: `model: haiku`, the same tools plus `Write` and `Edit`,
  `omitClaudeMd: true`.
- The skill itself: `context: fork`, `model: sonnet`, `background: false`,
  its questions turned into arguments, and `skills/publish` for what follows
  a GitHub plan (rounds 4 and 5), then the questions asked first by the
  session and the reports kept (round 6). A review costs about 0.85 USD in
  subagents, plus the report written again by the session, against 1.33 to
  2.25 before.

## Not tried

- Fewer than four reviewers: with a start-up context of 5k tokens, merging
  two groups would save about 0.10 USD and risks shallower reading.
- A lower `effort` for the reviewers: their output is about 0.05 USD each.
