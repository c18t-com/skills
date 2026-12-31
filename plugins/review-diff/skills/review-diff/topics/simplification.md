# Topic: simplification

Question: can this change do **exactly the same thing** with less code?

The method is that of the `simplify-diff` skill: read
`~/.claude/skills/simplify-diff/SKILL.md` and follow its steps 2 to 5. Its
step 1 does not apply here: the scope is that of the brief, and you do not
change branch. Another difference, due to the review: **you apply nothing in
the repository**.

- Work on a copy of the new version from the brief, in a temporary folder.
  That is where you simplify, rerun the checks and compare the old code with
  the new.
- Your report proposes each simplification proven to have no difference in
  behavior, with the number of lines saved. These are **minor** findings,
  except a duplicate of an existing helper or a single-use abstraction,
  **important**.
- A simplification whose behavior differs on an input that can occur is a
  separate finding, for decision: its title starts with "To decide:", and its
  use case gives the input and the two outputs.
- End with the total: lines added by the change, before and after the
  proposed simplifications.

If that file cannot be found, apply the following order: delete (dead code,
options nobody reads), reuse what exists in the repository then in the
standard library, merge duplicates, flatten single-use abstractions, reduce
state; and propose only what you have proven equivalent by comparing old and
new code on edge-case inputs.
