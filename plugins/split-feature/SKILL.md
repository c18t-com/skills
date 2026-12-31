---
name: split-feature
description: Turn a feature idea into tickets of the right size, showing what can be done in parallel. A program leads the whole method (interview on the user's workflow, fixed checklist of questions, spec, weights, dependencies, grouping, tickets), so the result depends as little as possible on the AI. Use when the user wants to split, break down, refine or scope a feature, write a spec or tickets for it, "découpe cette feature", "découpage en tickets", "affine cette feature", "qu'est-ce qu'on peut paralléliser", or wants to change their ticket workflow for it ("change mon workflow").
model: sonnet
---

# Split a feature into tickets

A program, `scripts/sf.py`, leads the work: it knows the steps, asks the
questions, checks every answer, calculates and writes the documents. You read,
ask the user, and fill in the files it names. It needs Python 3.9 or later and
nothing else.

## Start

```
python3 <this directory>/scripts/sf.py init <specs folder>/<feature> --feature "<title>" --repo <repository>
```

- `<specs folder>`: where the project already keeps its specs, otherwise
  `docs/specs`. Without a repository, leave out `--repo`.
- The way the user works is kept in `<specs folder>/workflow.json`, shared by
  the features of the project. For a personal workflow used in several
  projects, give a file of `~/.split-feature/` with `--workflow`.

## Then, one loop

```
python3 <this directory>/scripts/sf.py next <specs folder>/<feature>
```

Do exactly what the step printed says, then run `next` again, until
`STEP: done`. The format of the files is in `FORMATS.md`: read it before the
first `rules` or `pieces` step. To take up a feature begun earlier, by you or
by another AI, just run `next`.

## What the program cannot check: your part

1. **Never do its work by hand.** No weight, grouping, order, level or ticket
   text of your own. If a result looks wrong, correct the input and rerun.
2. **Never answer for the user**, even when they tell you to invent.
   `"source": "user"` means they said it, and every value of `workflow.json`
   is one they gave. What you guess is `"assumed"`, and a business question
   does not accept it: it stays open. "I think" or "probably" is not an
   answer: ask again before you write it.
3. **`approve` only after an explicit yes** given for that document once it
   exists and they were told where it is, with the name of the person. A yes
   given in advance is not one, and neither is a yes that comes with a
   change: make the change, show the new document, ask again. `--force` only
   if they decide to go on after seeing the open questions, or to keep a
   ticket over the cap after seeing its size. `cannot_cut` is the exception:
   "they go together" is not a reason, a first part can ship `hidden`.
4. **Ask well**: at most the questions of the step, in the user's language and
   in the words of their feature, with options and what each one changes.
5. **Point out contradictions** between two answers, or an answer and the code.
6. **Cut into pieces** that each give something a person can check, as thin as
   possible: the program regroups them. Prefer a slice through all the layers
   to one piece per layer. A piece covers a criterion only if a person can
   check it the day the piece ships: "there is an Import button" belongs to
   the piece that builds the button, not to the one behind it.
7. **Declare a dependency only if it is real**: "more logical first" is not one.
8. **A ticket shipped alone breaks nothing that exists.** For each piece, ask
   what a user of today sees the day it ships without the others, and declare
   it (`keeps`, `hidden`, `widens` and `removes` in `FORMATS.md`). What the
   user keeps for a time ("the old column until March") is a `widens` with the
   piece that `removes` it: a promise made only in the conversation is lost.
9. **In a regulated context**, do not say from memory what a regulation
   requires. Never fill in a test result, a signature or an approval.
10. Do not change the code, commit, or create tickets in a tool without the
   user's agreement.

## Change the workflow

Edit `workflow.json` with the user, then run `next`: the approvals fall and the
tickets are recalculated. After 5 shipped tickets, offer to fill in `history`.
