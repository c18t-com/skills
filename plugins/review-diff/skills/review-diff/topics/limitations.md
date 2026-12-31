# Topic: limitations

Question: what does this change **not handle**, that the user must know
before shipping it?

A limitation is not a bug. A bug is the code doing something other than what
its author wanted. A limitation is the boundary of what they wanted: a case
left aside, a behavior that is imperfect but accepted or not yet noticed. The
user decides which ones to fix; your job is that none escapes them.

## Method

For each capability the change adds, go through these axes and ask "what
if…?":

- **The full cycle**: you can create, but edit? cancel, clear, delete? go
  back to the previous state?
- **The forms of input**: accepted and rejected formats, empty, very long,
  unicode, time zones and dates, values in the past or absurd.
- **What already exists**: does data created before the change benefit from
  it, or does it stay without the new information?
- **The other actors**: roles and permissions, several users at once, the
  other clients (CLI, interface, API): is the capability offered everywhere
  it is expected?
- **Partial failure**: what is left if the operation stops in the middle?
- **Scale**: many items, no pagination, everything in memory.
- **Time**: server clock, values that expire, what happens at the exact
  boundary.
- **Written shortcuts**: `TODO`, `FIXME`, `shortcut:`, hard-coded values.

Check each limitation before writing it: read the path to the end. "The
date-only format is not handled" is only worth something if you have seen
what the code does with it.

## What you return

Each finding states the case, **what happens today** in that case (rejected
with which message, silently ignored, approximate result), and what it would
cost to handle it, in one line. Severity: **important** when the user will
run into the case in normal use or when the case is silently ignored,
**minor** otherwise. No "blocking" in this topic.

Do not list what nobody would expect from this change: a limitation is
something a reasonable user would try.
