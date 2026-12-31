# Review published on GitHub

This file replaces step 5 of `SKILL.md` when the arguments ask for GitHub.
Steps 1 to 4 are done: the findings are deduplicated, and those that are
blocking or to fix have been proven.

You write the plan and post nothing: the triage, the verdict and the
publication need the user's answers, and happen in their session with
`/review-diff:publish`.

What is posted on GitHub is in English: line comments and general comment.
The plan and the conversation stay in the user's language: the headings and
labels below are given in English and written in that language.

## 1. Context of the PR

To fetch in parallel:

- `gh pr view <n> --json number,title,author,headRefName,headRefOid,baseRefName,baseRefOid,url,files,additions,deletions,body,statusCheckRollup`
- the reviewer, with `gh api user --jq .login`. If they are the author of the
  PR, GitHub refuses `APPROVE` and `REQUEST_CHANGES`: the verdict will be
  `COMMENT`, and that must be said;
- the threads already open, with the author's answers:
  `gh api --paginate repos/<owner>/<repo>/pulls/<n>/comments` and `.../reviews`;
- the hunks of the after side, with `git diff -U0 <Base of the brief> <headRefOid>`
  (the base of the brief is the common ancestor, as on GitHub; `baseRefOid`
  is the head of the base branch and would add its recent commits), for
  step 4.

**Scope**: compare the files of the brief's diff with the `files` of the PR.
If the local base was behind, the brief contains files that are not in the
PR. They leave the review, and that is said in one line.

**Code shown**: it comes from `headRefOid` (`git show <headRefOid>:<path>`)
or from the brief's `new/` extraction, never from the local checkout, which
is not necessarily on the head of the PR.

## 2. Deduplicate with the existing threads

This is done in step 4 of `SKILL.md` ("Remove what the PR already
discusses"), with the resolved or open state of each thread. Here:

- The removed findings go under "Points removed after analysis", with the link
  of the thread, its state and the author's answer.
- A finding kept as a "possible duplicate" is kept as such in the plan too,
  with what sets it apart.
- A finding kept although its thread is resolved cites that thread in its
  text.

A finding [refuted] in step 4 also goes under "Points removed after analysis",
with the line that contradicts it.

## 3. Write the plan

The file:

- if there is an `umbrella.json` above the repository: `<workspace root>/pr-<n>.review.ticket.md`,
  which its `.gitignore` covers;
- otherwise: `~/.claude/review-diff/plans/<owner>-<repo>/pr-<n>.review.md`,
  outside the reviewed repository, so that it is never committed by accident.

The PR number in the name prevents a second review from overwriting the
first.

### Labels

Each comment starts with a single label, in bold:

| Label | Meaning | Comes from |
|---|---|---|
| `issue:` | a defect, with its reason | blocking, to fix |
| `question:` | an answer from the author is needed to judge | to decide |
| `suggestion:` | a useful change, the current form is not wrong | to decide, simplification |
| `minor:` | correct but improvable, the author may refuse | minor |
| `thought:` | an observation without action | rare |

No label indicates the severity: what blocks is said in the verdict and in
the general comment. The points about the commit message, the branch name or
the text of the PR target no line: they go in the general comment, as
conventional comments too. A limitation that asks nothing of this PR goes
under "Observations hors scope". The "next to the change" points go there
too: they are not posted and do not count in the suggested verdict.

### Frontmatter

```yaml
---
name: "PR #<n> review plan"
overview: "PR #<n> <title> - base <base>, +<add>/-<del>, <N> files. Local preview, nothing posted."
todos:
  - id: <finding-slug>
    content: "Post <label> on <path> L<a>-<b>: <short title>"
    status: pending
---
```

One entry per comment to post, in the order of the files then of the lines.
Each `id` matches a finding of the body.

### Body, in this order

1. `# PR #<n> - Review plan`, then one line: stats of the diff, state of
   the CI, rules loaded.
2. A metadata table: PR, base, author, reviewer, `headRefOid`, local HEAD if
   it differs, number of existing threads, checks, and the file that
   `prepare.sh` printed under "Findings dismissed by the user".
3. `## Legend`: only the labels used.
4. `## Cross-reference (<other side>)`, only with an `umbrella.json`: the
   other repository, declared in the manifest, serves as read-only evidence.
   Nothing is posted there and no finding is raised against it.
5. One `## <i>. \`<path>\`` section per file, in the order of `gh pr diff`,
   with its findings sorted by line. A file without a finding says
   "No finding".
6. `## Summary`: the number per label, the number of blocking ones and the
   suggested verdict before triage (`REQUEST_CHANGES` with at least one
   blocking finding, `COMMENT` with comments but nothing blocking, `APPROVE`
   without any comment, `COMMENT` when the reviewer is the author), which the reviewer will
   choose, the convention points and `### Points removed after analysis`.
7. `## Out-of-scope observations (NOT posted)`, with the open doubts and the
   limits of the review.
8. `## Draft of the general comment (EN)`.
9. `## Publish command (not run)`.

### Template of a finding

    ### <label>: <short title>

    [`<path>` L<a>-<b>](<path>#L<a>-L<b>) (RIGHT | LEFT)

    ```<language of the file>
    <the code, widened to a unit that can be understood on its own>
    ```

    - EN: **<label>:** <the posted text: problem, impact, fix>
    - <user's language> : <the same in the user's language, in the plan only>
    - Why (plan only) : <issue and question only: the rule cited, the concrete impact, the choice of the label>

    Proposed fix (illustrative):

    ```<language>
    <the corrected lines>
    ```

What makes the plan readable:

- Show the real code of each finding, enough to judge without opening the
  file. It is the most important property of the plan.
- `RIGHT` for an added or modified line. `LEFT` for a deleted line: the code
  shown is then that of the base, and the title ends with `(removed)`.
- The EN text is word for word what will be posted. One short paragraph,
  without repeating what the link and the code already show.
- When the fix is a decision to make, there is no code block: write the
  constraint that any fix must respect.
- A cause shared by several added lines gives one finding per faulty line.
  They share the prefix of the title, and each one says whether it depends on
  another.

### The posted text

- The fix is illustrative, in a code block with its language, never a
  ` ```suggestion ` block. Fixes are often linked across files, and one click
  that applies only one of them leaves a broken state.
- A link to other lines is a permalink on `headRefOid`, alone on its line,
  with a blank line before and after. Otherwise GitHub displays it between
  empty parentheses.
- Several follow-ups become a `- [ ]` task list.
- The text stays in ASCII, without em dashes, and does not show again the
  lines it is anchored to: GitHub already displays them.

Once the plan is written, delete the directory of the review
(`prepare.sh --clean <directory>`): the extracts are no longer needed.

## 4. Validate the anchors

Each `line`, and `start_line` if there is one, must fall within a hunk of the
chosen side.

The API that creates a review refuses a comment on a whole file:
`subject_type` is rejected there with a 422 error. A finding on lines outside
the hunks is therefore anchored to the nearest hunk line in the same file,
and its text carries a permalink to the lines it targets.

## 5. Hand over

Your final answer, in the user's language: the path of the plan, the number
of comments per label, the blocking ones in one line each, the points removed
and why, the suggested verdict, what was not done, and the "Reports"
directory of the brief, where the proof of each finding can be read. It ends
with the command that continues: `/review-diff:publish <n>`.
