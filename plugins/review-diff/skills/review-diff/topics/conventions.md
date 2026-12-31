# Topic: conventions and architecture

Question: is this change written **the way the repository asks for it to be
written**, and is each piece in its place?

## Method

1. **Read all the written rules** the brief points to (`CLAUDE.md`,
   `AGENTS.md`, `CONTRIBUTING.md`, linter and formatter configuration),
   including those of the touched subfolders. Make a numbered list of them.
2. **Go through the list rule by rule against the diff.** Not the other way
   round: starting from the code you only find the rules you have in mind;
   starting from the rules you forget none. For each rule: followed, broken
   (where), or not applicable.
3. **Read the output of the formatter and the linter** in the checks of the
   brief, and keep only what concerns the lines of the change.
4. **Place of the code.** In which layer is each addition, and is it the
   right one according to how the repository is divided (business logic
   outside the HTTP layer, data access outside the handlers, no dependency in
   the wrong direction)?
5. **Reuse.** For each helper, type or constant that the change creates or
   bypasses: did an equivalent already exist? Search by what it does, not by
   its name. Code that redoes by hand what a neighboring helper does is a
   finding.
6. **Consistency with the neighbors**, where nothing is written: naming,
   shape of errors, file structure. Only when the difference is clear and
   three neighbors do it differently.

## What you return

Each finding **cites the rule** (file and sentence) or, for an unwritten
practice, the neighbors that do it differently. Severity: **important** for a
broken written rule, **minor** for an unwritten practice. **blocking** only
if the repository itself calls the rule an absolute prohibition.

No personal preferences, no style that the formatter fixes on its own. If a
rule is about another topic of the review (tests, security, rollback), report
the deviation in one line in "Off topic": the agent for that topic develops
it.
