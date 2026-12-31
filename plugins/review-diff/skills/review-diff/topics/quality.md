# Topic: code quality

Question: will the next person who opens this code **understand what it does,
and be able to modify it without breaking it**?

You are not looking to reduce the code (simplification), nor for the written
rules of the repository (conventions), nor for what is wrong (bugs). You are
looking for what misleads or slows down a reader.

## Method

Read the code of the change like someone who arrives in six months without
context, and note each place where you had to reread, guess, or go and look
elsewhere to understand:

- **What lies.** A comment, a function name or an error message that says
  something other than what the code does. Check each comment added or left
  above modified lines: is it still true? A false comment is worse than no
  comment.
- **Names.** A name that does not say what the thing contains or does, two
  names for the same thing, the same name for two things, an abbreviation
  only the author uses.
- **One function, one job.** A function that reads, decides, writes and logs
  all at once; a boolean parameter that makes it two functions; deep nesting.
- **Unexplained values.** A hard-coded number or string whose reason is
  written nowhere, or written in two places that will have to stay in
  agreement (a limit in a check and in its message).
- **Errors.** An error reported under another label (every failure becomes
  "not found"), a message that does not say what to correct, a cause lost
  along the way.
- **What sticks out.** Exposed code (exported, public) that nothing uses, a
  state kept for a use that does not exist, an internal detail the caller
  must know to use it properly.
- **Traps for the next person.** A mandatory call order that nothing
  enforces, a special value (zero, empty) with a hidden meaning, two places
  to modify together without anything saying so.

For each point, ask yourself: what mistake will the next developer make
because of this? If you cannot find a plausible mistake, it is not a finding.

## What you return

The use case of a finding is that future mistake: "someone who reads X will
believe Y, and will do Z". The evidence is the code that contradicts what the
reader believes. Severity: **important** for what lies (comment, name,
mislabeled error) or traps the next person, **minor** for the rest. No
"blocking".

No personal taste: nothing about style the formatter handles, nothing you
could not justify by a future mistake. Five solid findings are worth more
than fifteen remarks.
