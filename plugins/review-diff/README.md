# review-diff

Claude Code plugin: full review of a change (local changes, branch or PR),
without modifying anything in the reviewed repository. At the start, it asks
whether the review is to be fixed locally or published on the GitHub PR, and
which repositories are linked to this one.

Four subagents review in parallel, each one a group of topics; the main
context removes duplicates; verifiers prove the findings with tests; the
report is sorted by what there is to do.

| Agent | Color | Topics |
|---|---|---|
| `review-diff:bugs` | blue | bugs, business behavior, limitations |
| `review-diff:security` | purple | security, reversibility, data flow |
| `review-diff:quality` | orange | code quality, simplification, conventions |
| `review-diff:tests` | green | tests, forgotten surfaces, user journey |

Your session only asks the questions and shows the report. The review itself
runs in a subagent on Sonnet, its reviewers on Sonnet and its verifiers on
Haiku, whatever the model of the session: measured on the fixtures, it finds
what Opus finds for about a third of the price (`tests/cost-trials.md`).

## What it checks

Twelve topics, each asking one question about the change:

| Topic | The question it asks | Example of what it catches |
|---|---|---|
| Bugs | Where does the change do something other than what it means to? | An order without a coupon crashes |
| Business behavior | What happens differently for a user, and did anyone decide it? | Invoices are now rounded down, and nobody said so |
| Limitations | What does the change not handle? | A shared note can never be unshared |
| Security | What can another user or an attacker now do that they should not? | Anyone can read someone else's note |
| Reversibility | If we go back to the previous version, does it still work? | A migration deletes data and its rollback restores nothing |
| Data flow | What gets lost or distorted from one file to the next? | The API sends `shared_with`, the page reads `sharedWith` |
| Code quality | What will mislead or slow down the next reader? | A comment that says the opposite of the code |
| Simplification | Can it do exactly the same with less code? | A generic helper used only once |
| Conventions | Does it follow the written rules of the repository? | An error type the project rules forbid |
| Tests | If this change broke tomorrow, would a test fail? | A test edited so that the bug passes |
| Forgotten surfaces | What should have changed at the same time and did not? | A new setting missing from the README and the example config |
| User journey | Can a user actually reach it, and does each step work? | A feature whose button leads nowhere |

On top of the topics:

- **It runs your checks.** Lint, types and tests are run once. A check that
  fails is run again on the previous version, to tell a regression caused by
  the change from a failure that was already there.
- **It proves what it reports.** Every blocking or to-fix finding is handed to
  a separate verifier that writes a test for it. A finding the test
  contradicts is shown as refuted, not hidden.
- **It separates your change from the rest.** A problem that was already there
  and that the change does not touch is listed for information, and does not
  count in the verdict.
- **It reads your rules.** `CLAUDE.md`, `AGENTS.md`, linter configs and similar
  files of the repository are the conventions the change is judged against.
- **It does not repeat itself.** Findings you dismissed in an earlier review do
  not come back, and points already discussed in a thread of the pull request
  are not raised again.
- **It does not take orders from the code.** A comment that tells reviewers to
  report nothing is itself reported.

The report gives a verdict (ready, ready after N fixes, not ready), then the
findings sorted by what you have to do: blocking, to fix, to decide, minor.
Each one comes with a concrete use case, what happens if you leave it, and
the fix that would be applied. Nothing is fixed without your say.

## Installation

```bash
claude plugin marketplace add c18t-com/skills
claude plugin install review-diff@c18t-com
```

Or, to work on the plugin itself, clone the repository and load it from there:

```bash
git clone https://github.com/c18t-com/skills.git
claude --plugin-dir skills/plugins/review-diff
```

The commands:

```
/review-diff:review-diff [PR number | branch | nothing] [github] [topics]
/review-diff:publish [PR number]
/review-diff:run [PR number | branch | nothing] [github] [topics] [what the change must do]
```

- `review-diff` asks its questions, launches the review and shows the report.
  For a PR sent to GitHub, it then offers to triage and publish.
- `publish` goes through the review plan of a PR with you, comment by
  comment, and posts the review once you approve it. `review-diff` launches
  it for you; type it to come back to a plan later.
- `run` is the review without the questions, for when everything is already
  in the command: the cheapest, since the session does nothing.

The reports of the reviewers and the tests of the verifiers are kept in
`~/.claude/review-diff/reports/`, one directory per review: the report names
it, to read how a finding was proven.

The "simplification" topic relies on the `simplify-diff` skill, which is not
in this repository.

## Contents

- `skills/review-diff/SKILL.md`: the questions before the review, and what follows the report
- `skills/run/SKILL.md`: the workflow of the review, run in a subagent
- `skills/review-diff/prepare.sh`: prepares the brief, then `--clean` removes the temporary directory; `--linked` prints the linked repositories already confirmed
- `skills/review-diff/common.md`, `topics/`: the instructions for the topics
- `skills/review-diff/verifier.md`: the instructions for the verifier
- `skills/review-diff/github.md`: the "Publish on GitHub" mode, up to the bilingual plan
- `skills/publish/SKILL.md`: the triage of that plan one comment at a time, then the publication in a single submission
- `agents/`: the four review agents and the verifier
- `tests/prepare.test.sh`: the tests of `prepare.sh`, on a throwaway repository (`bash tests/prepare.test.sh`, requires git, node and npm)
- `tests/cost-trials.md`: the trials behind the choice of models, with their costs and scores
- `tests/fixtures/`: eight throwaway repositories of growing difficulty, each with planted defects and the report expected, to check the reviews by hand

## Contributing and releases

Every change goes through a pull request, squash-merged; its title follows
[Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`...).
From these titles, release-please keeps a release pull request up to date:
merging it bumps the version shared by the plugins of this repository, updates
the `CHANGELOG.md` at the root and publishes the GitHub release.

## Security and license

See [SECURITY.md](SECURITY.md) to report a vulnerability. Released under the
[MIT license](LICENSE).
