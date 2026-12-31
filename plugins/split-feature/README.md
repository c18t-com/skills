# split-feature

Turns a feature idea into tickets of the right size, and shows what can be done
in parallel. The method is in a program, not in the instructions to an AI.

| Done by the program, always the same | Left to the AI or to a person |
|---|---|
| Order of the steps, gates, approvals | Reading the code |
| Questions asked, answers required | Wording the questions, proposing options |
| Which source is accepted for each answer | Being honest about the source |
| Files and lines cited exist | Judging what they mean |
| Vague words in the criteria | Writing the right rules |
| Weights, from the declared data moves | Listing the pieces and their data moves |
| Dependencies, from what is created and used | Declaring what is created and used |
| Grouping, levels, critical path, conflicts | |
| What changes something existing says what still works and where the code shows it; the old way is removed last; something opens what is hidden | Choosing what to hide, and what still works |
| Files that hold the name of a changed file are each looked at | Judging whether they keep working |
| Spec, tickets, test steps, traceability, CSV, and the page that draws the tickets with their links | |

Two AIs given the same files get the same tickets, to the byte. They may still
write different files: the checks reduce that gap, they do not remove it.

With Claude Code:

```sh
claude plugin install split-feature --marketplace c18t-com/skills
```

With another AI that knows skills, install the folder. With any other that can run a
command, tell it: "Read SKILL.md and follow it". Without AI, fill in the files
by hand and run `python3 scripts/sf.py next <folder>`.

Tests: `python3 -m unittest discover -s tests`

The skill asks for Sonnet: on the fixtures it splits as well as Opus for less
than half the price, and Haiku loses what matters (`tests/cost-trials.md`).
That only holds for the turn where you type its command: the answers that
follow run on the model of your session, so start it in a Sonnet session to
pay the Sonnet price to the end.

`tests/fixtures/` holds seven throwaway features of growing difficulty, each
with what the user says and what is expected, to check by hand how a real
session follows the method: `bash tests/fixtures/level-1.sh <directory>`.
