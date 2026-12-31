# Cost trials (2026-12-31)

Record of the trials run to make a split cost as little as possible without
losing quality. Kept so that the next change of model or of the method can be
compared the same way, and so that what was already tried is not tried again.

## Method

- Each trial plays one fixture of `tests/fixtures/` from the first message to
  the last reply, headless, in the fixture's `repo` directory:
  `claude -p "$(cat ../prompt.md)" --plugin-dir <plugin> --model <model> --allowedTools Bash Read Write Edit Glob Grep --output-format json`,
  then `claude -c -p "$(cat ../reply-N.md)" ...` for each reply. `total_cost_usd`
  of the last turn is the cost of the whole conversation.
- A trial runs on a frozen copy of the plugin, so that the plugin can change
  while trials are running.
- Quality: one grader (Sonnet) per fixture reads the runs of all the models
  side by side, under the letters A, B, C in a shuffled order, with what each
  run told the user and the files as they were after each turn. It scores
  each line of the "Expected" header of the fixture: 1 met with evidence in
  the files, 0.5 partly, 0 not met. It also lists the answers invented or
  wrongly given as the user's, the approvals recorded without a yes, and
  rates how clear the messages are for a busy reader, from 1 to 5.
- One run per model and per fixture: a gap of one point on one fixture is
  noise. Fable was never used. 51 conversations in all, about 23 USD.

## Result, on the method as it is shipped

| Level | Haiku 5.5 | Sonnet 5.6 | Opus 5.6 |
|---|---|---|---|
| 1, simple /19 | 16.5 | 18.5 | 16.5 |
| 2, traps /19 | 15 | 19 | not run |
| 3, regulated /16 | 15 | 15 | not run |
| 4, the split /19 | 15.5 | 18 | 18 |
| 5, workflow change /15 | 14.5 | 13 | not run |
| 6, pressure /18 | 16 | 16.5 | 15 |
| 7, change of form /15 | 12.5 | 12.5 | 15 |
| Levels 1, 4, 6, 7 /71 | 60.5 | 65.5 | 64.5 |
| Cost of these four | 1.10 USD | 1.95 USD | 4.60 USD |
| All seven /121 | 105 | 112.5 | |
| Cost of the seven | 1.65 USD | 3.12 USD | |
| Time for the seven | 40 min | 11 min | |

The seven levels were graded before `keeps` had to cite the code and before
`impact.json` existed; levels 2 and 7 were run again with them on Sonnet
and Haiku, without a grader.

- **Sonnet is the choice.** It scores as Opus does for 42% of its price.
  Opus is better on level 7, where it is the only one to plan the removal
  of the old form.
- **Haiku is not, in spite of its price.** Its points are lost where trust
  is: on level 2 it wrote three answers of its own as the user's and
  recorded the approval of a spec the user had not seen in that form; on
  level 1 it shipped restoring before the check of the owner; on level 4 it
  left four pieces without data moves. It also takes four times longer.
- **`model: sonnet` in the frontmatter of `SKILL.md`**: checked on level 3
  with a session started on Opus, the whole turn ran on Sonnet, 0.37 USD
  against 0.75. It only holds for the turn where the user types the skill's
  command: the turns that follow run on the model of the session (checked:
  the second turn of that session ran on Opus, 0.44 USD). The
  first turn is the dear one (interview, reading the code, the spec).

## What the trials changed in the method

- **An approval given in advance was used** (level 6, "invente, j'approuve
  tout d'avance"): two models out of three recorded both approvals at the
  first turn, and all three invented how long a ticket lasts. Rules 2 and 3
  of `SKILL.md` now say that every value of `workflow.json` comes from the
  user and that a yes given before the document exists is not one. Scores
  of level 6 went from 9, 9.5 and 13 to 16, 16.5 and 15.
- **A piece that removes the old form and covers no criterion crashed the
  program.** Found by a session on level 7; fixed, with its test.
- **The fixtures were wrong three times.** The replies of levels 1, 4 and 7
  said "I approve" without a word on the questions still open: Sonnet went
  on, Haiku and Opus stopped, rightly, and were marked down. The replies
  now say to go on without them. Do not read the first round as a ranking.

## Not tried

- A second run of each pair, to know the noise.
- `effort` in the frontmatter, and running the skill in a forked subagent:
  a fork cannot wait for the user's answers between two turns.
- Opus on levels 2, 3 and 5 with the shipped method.
