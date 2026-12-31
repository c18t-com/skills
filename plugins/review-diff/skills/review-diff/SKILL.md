---
name: review-diff
description: Complete review of a change (local modifications, branch or PR), to fix locally or to publish on the GitHub PR, handed to subagents by groups of topics to keep the main context clean - simplification, business behavior changes, limitations, bugs, security, reversibility, data flow from one file to another, tests, conventions and architecture, code quality, forgotten surfaces, user journey. Use when the user asks for a complete review, a check before a commit or before a PR, "review everything", "passe tout en revue", "review this branch", "what did I forget", "qu'est-ce que j'ai oublié", "is this ready to merge", "est-ce prêt à merger", or types /review-diff. To only simplify the code, see /simplify-diff.
argument-hint: "[PR number | branch | nothing = local modifications] [github] [topics]"
---

# Complete review of a change

You open the review and you close it. In between, the review itself is done
by the `review-diff:run` skill, in a subagent on a cheaper model that cannot
ask the user anything and does not see this conversation. So you ask first
what only the user can say, then you launch it with everything it must know.

You do not read the code and you review nothing yourself: every token spent
here is paid at the price of this session's model.

Arguments: `$ARGUMENTS`

## 1. Ask what the review needs

With AskUserQuestion, one question at a time, and only the ones that apply.
What the arguments or the conversation already answer is not asked again.

- **The destination**, when the target is a PR: a given number, or a branch
  for which `gh pr view <branch> --json number` finds one (without a target,
  the current branch).
  - "Fix locally": the report comes here, the user chooses what gets fixed,
    nothing leaves the machine.
  - "Publish on GitHub": the review becomes a plan of comments, triaged one
    by one with the user, then published on the PR after their approval.

  Not a PR: local, without a question.
- **A fork**, when `gh pr view <n> --json isCrossRepository` says the PR comes
  from one: ask whether the review may execute its code (its tests, and the
  tests that prove the findings). Without that approval nothing of it is
  executed, and the findings are only read.
- **The linked repositories**, when the repository has a remote on GitHub:
  the verifiers also look there for a PR that confirms or contradicts a
  finding. A repository is linked when it calls this one or is called by it,
  shares a contract with it (API, schema, events, types package) or is
  shipped with it; being in the same organization is not enough.

  `bash <directory of this file>/prepare.sh --linked`, run from the
  repository, prints the list the user confirmed last time and its file. Ask
  every time, so that the list follows the project, with the saved list as
  the first option, so that keeping it takes one key: "Keep: owner/a,
  owner/b". With nothing saved, the first options are the candidates that a
  quick look finds (an `umbrella.json` above the repository, `.gitmodules`, a
  `docker-compose`, a dependency on a package of the same organization): two
  commands at most, do not explore. Then "None"; the free input adds others.

  Write the answer in that file (create its directory if needed), one line
  per repository: `- owner/repo : the link`, or `- none`.

## 2. Launch the review

Call the Skill tool with the skill `review-diff:run`. Its arguments, in this
order: the target (PR number, branch, or nothing for the local changes),
`github` if that is the destination, the topics the user named, `trusted
fork` if they approved it, then, in one sentence, what the change must do
when the conversation says so. The subagent knows nothing else.

If the request is about the branch or about a merge ("is this ready to
merge?"), the target is the name of the current branch: without a target,
only uncommitted work is reviewed.

## 3. Hand over its answer

The user does not see the answer of the subagent: write it to them as it is,
whole. No summary, no rewording, nothing before and nothing after.

Then, in local mode, the user answers the question that ends the report:

- They choose what to fix: apply the "Fix" line of each finding they chose,
  and nothing else.
- They say that a finding is wrong or intended (not "later"): add it to the
  dismissed findings file the report names (create its directory if needed),
  one line: ``- YYYY-MM-DD `file` Title : the user's reason``. The next
  reviews do not report it again.
- They ask how a finding was proven: read it in the reports directory the
  report names.

In GitHub mode, nothing is posted yet. Ask with AskUserQuestion whether to
triage and publish now, "Triage and publish now" first: on that answer, call
the Skill tool with `review-diff:publish` and the PR number. Otherwise give
the command for later: `/review-diff:publish <n>`.
