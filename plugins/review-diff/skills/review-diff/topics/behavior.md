# Topic: business behavior changes

Question: what happens **differently** for a user, an API client or another
system after this change, and did anyone decide it?

A change announces what it adds. What it modifies in passing, nobody reviews:
a sort order, a return code, a limit, a message, a default. That is what you
are looking for.

## Method

1. **Read the intent** in the brief and write the list of what is announced.
2. **Go through each line modified or deleted in code that already
   existed.** A line added in a new function changes nothing for anyone; a
   line changed in an existing function changes something for everyone who
   called it. Moved code is not new code: for each deleted block that
   reappears elsewhere, compare the two versions line by line, and report any
   unannounced difference. For each one: who observed the old behavior, and
   what do they see now?
3. **Look at what can be observed from the outside**: responses and return
   codes, error messages, order of lists, default values, limits and
   validations, field names, side effects (what is written, sent, logged),
   output of a command, what was allowed and no longer is.
4. **Modified tests are a confession.** An assertion changed or removed in an
   existing test says that a behavior changed: find out which one.
5. **Is the documentation still true?** A README or a comment that describes
   the old behavior is evidence that it changed.
6. **Give the input** that shows the difference, and what each version
   answers according to your reading of the two folders of the brief.

## What you return

In "Findings", only the **unannounced** changes. Each one gives, in "Use
case", the input, what the old version did and what the new one does.
Severity: **important** if an existing caller can break or be misled,
**minor** otherwise; **blocking** if data or money is at stake.

Add before "Off topic" a short section:

```
### Announced and observed
- what the intent announced and the code does do, one line each
- what the intent announced and the code does not do, or does differently
```

You do not judge whether the new behavior is better: you say that it changed
and who sees it. A new behavior that is simply wrong belongs to bugs; do not
develop it.
