# Topic: data flow

Question: does a piece of data that this change reads, passes on or writes
arrive **intact, complete and in the right place** at the end of its path?

The other topics look at one function at a time. You follow a piece of data
from file to file: the defects you are looking for are invisible in each
function taken alone, they only appear between two of them.

## Method

1. **List the data** that the change creates or touches: a request field, a
   URL parameter, a column, a response field, a command-line option, an
   environment variable, an identifier passed from one layer to another. Five
   to ten, the ones with the heaviest consequences first.
2. **Follow each one from end to end**, in the files of the new version and
   not only in the diff: where it enters (interface, CLI, client, request),
   each function that receives it, where it is stored, where it is read back,
   where it comes out (response, screen, log, notification). Note the path:
   `file:line → file:line → …`.
3. **At each passage from one file to another, ask yourself**:
   - **Lost**: the field is sent but never read, read but never passed on,
     written but never read back; one side expects it, the other does not
     provide it.
   - **Renamed or distorted**: different name on the two sides (JSON tag,
     column, key), type or unit that changes along the way, truncated value,
     missing value confused with zero or empty.
   - **Misrouted**: the decision is made on a different piece of data from
     the one used afterwards (the identifier from the URL versus that of the
     loaded resource, the value from before versus the one from after, the
     one from the cache versus the one from the database).
   - **Not checked in the right place**: checked at one end and assumed safe
     at the other, while another path leads there without going through the
     check.
   - **Mismatched between two paths**: two paths that should give the same
     value (console and CLI, write and read, server and demo data) and that
     diverge.
   - **Stale**: a kept copy (cache, screen state, session) that the write
     does not refresh.
4. **Look for the paths the change did not follow**: the other readers and
   writers of the same data, which the diff does not touch and which now
   receive something other than what they expect.

## What you return

In the evidence of each finding, the complete path of the data, `file:line`
by `file:line`, with the exact place where it breaks. The use case says which
value leaves, which one arrives, and what the person sees.

Add to your report, before the findings, a "Paths followed" section: one line
per piece of data followed, with its path and "sound" or the number of the
finding. A piece of data followed without a defect is a result, not a gap.

What you leave to the other topics: what a function computes wrongly on its
own (bugs), what an attacker can get out of it (security), what an old
version reads back (reversibility). One line in "Off topic" is enough.
