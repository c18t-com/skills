---
name: publish
description: Second half of a review-diff review published on GitHub - triages one by one the comments of the plan that `/review-diff:review-diff <PR> github` wrote, asks for the verdict, then posts the review on the PR after an explicit approval. Use when the user types /review-diff:publish, or asks to triage or publish a review plan that review-diff has written.
argument-hint: "[PR number]"
---

# Triage and publish a review plan

The review is done and its plan is written: you go through it with the user,
then publish what they keep. You do not review the code again.

Nothing is published without an explicit approval given for that particular
submission. An approval given earlier in the conversation, for the triage or
for the verdict, does not count.

What is posted on GitHub is in English, word for word the "EN" text of the
plan. The conversation stays in the user's language.

Arguments: `$ARGUMENTS`

## 1. Find the plan

- With an `umbrella.json` above the repository:
  `<workspace root>/pr-<n>.review.ticket.md`; otherwise
  `~/.claude/review-diff/plans/<owner>-<repo>/pr-<n>.review.md`. Without a
  number, take the PR of the current branch (`gh pr view --json number`).
- No plan: tell the user to run `/review-diff:review-diff <n> github` first,
  and stop there.
- Compare the `headRefOid` of the plan with the current one
  (`gh pr view <n> --json headRefOid`). If the PR has moved, say so before
  anything else: the lines of the plan may no longer match, and a new review
  is the safe way. Continue only if the user asks for it.

## 2. Triage one by one

Go through the comments one by one with AskUserQuestion, in the order of the
plan. Each question stands on its own: the file, the lines, the code at
stake, the point in one or two sentences in the user's language, then:

- **Context**: what this part does, and what the change touched in it.
- **Use case**: a specific person who does something specific.
- **Before / after**: what this person sees today, and what they will see
  once the point is handled.
- **What it changes for the user** for each option, in its description: what
  they gain, what they lose, what it costs.

No jargon or function names; what the plan does not say is written "not
specified". The options: "Keep", "Dismiss", and
a third one suited to the case (reword, move to out of scope, reply in the
existing thread). The findings that share a prefix are kept or dismissed
together.

When the user does not understand a point, explain it again in simple words,
without jargon, then ask the same question again.

The points of the general comment are triaged at the end, in a single
question.

A dismissed finding leaves the plan and its `todos`. If the user says it is
wrong or intended, add it to the dismissed findings file that the metadata
table of the plan gives (create its directory if needed), one line:
``- YYYY-MM-DD `file` Title : the user's reason``. The next reviews then do
not report it again. If no reason is given, ask for it once, without
insisting.

## 3. Verdict and general comment

Ask for the verdict, suggesting the one that the comments kept at triage call
for. The suggested option comes first, marked "(suggested)", and its
description says why, naming the findings involved:

- at least one blocking finding kept: `REQUEST_CHANGES`;
- nothing blocking, but comments kept: `COMMENT`;
- no comment kept: `APPROVE`;
- the reviewer is the author of the PR: `COMMENT`, the only verdict GitHub
  accepts, and say so.

A blocking finding dismissed at triage no longer counts. A blocking finding
removed because an open thread already carries it still counts: `APPROVE` is
never suggested as long as that thread is not resolved. A blocking finding
that is [refuted] or left without proof is not enough for `REQUEST_CHANGES`:
suggest `COMMENT` and say that it remains to be confirmed. The other two
verdicts are still offered: the user is the one who chooses.

Then ask for the general comment: the draft, a text written by the user, or
none. Without a general comment, the convention points are lost: say so.

The draft gives the summary, what blocks and why, the convention points and
what is out of scope. It agrees with the chosen verdict: with `APPROVE`, it
does not talk about blocking. Before sending, check that no posted text
contains an accented character.

## 4. Publish

Write the payload to a temporary file (`mktemp`, or the session's scratchpad
directory):

```json
{
  "commit_id": "<headRefOid>",
  "event": "COMMENT | APPROVE | REQUEST_CHANGES",
  "body": "<general comment>",
  "comments": [{ "path": "...", "line": 0, "start_line": 0, "side": "RIGHT", "body": "..." }]
}
```

Show the table of comments, the general comment and the exact command, then
ask for approval in a separate paragraph, naming the PR, the verdict and the
number of comments.

Only after approval:

1. Check that no `PENDING` review already exists
   (`.../pulls/<n>/reviews`, `state` field).
2. Send in a single call:
   `gh api --method POST repos/<owner>/<repo>/pulls/<n>/reviews --input <payload>`.
   With `event`, the review is created already submitted: it never stays
   pending.
3. On a 422 error, nothing is created. Find the anchor at fault, move it to
   the nearest line of a hunk of the same file and side
   (`git diff -U0 <base> <headRefOid>`), with a permalink to the lines it
   targets in its text, and send the whole review again. A correction that changes
   only an anchor can go out without asking for approval again, but it is
   mentioned in the answer.
4. Check the number of comments published
   (`.../reviews/<id>/comments`), delete the payload, set the `todos` of the
   plan to `completed`, and give the link of the review.

Finally, offer a Jira ticket for each out-of-scope observation, without
creating any without approval.
