# Topic: reversibility

Question: if we go back to the previous version after running the new one,
**does the old one still work** with what the new one wrote, and do the
clients from before still work with the new one?

A rollback comes on the day something breaks in production. On that day, the
old code finds data it did not write.

## Method

1. **List everything the change writes durably or exposes**:
   - stored data: files, database schema (columns added, renamed, deleted,
     types, constraints), new values of an existing field, version number of
     a format, cache keys, queued messages;
   - contracts: response and request fields, return codes, parameters that
     became mandatory, signatures of a published library;
   - configuration: environment variables, config files, defaults.
2. **For each write, read the code of the base version** (the one from the
   brief) that reads this data back. What does it do with a renamed field (it
   reads empty: data silently lost), with an unknown field (ignored or
   rejected?), with a value it does not know, with a higher version number?
3. **For each contract, think of the client from before** talking to the new
   version, and of the client from after talking to the old one during a
   deployment.
4. **Describe the round trip**: what the new version writes, and what the old
   one (the previous-version folder of the brief) does with it according to
   its reading code. This is the test the verifier will run, and the only one
   that counts on this topic.
5. **The other direction too**: does the new version correctly read the data
   written before it?
6. **A migration**: does its rollback restore what the forward step removed?
   Does it run on an already full table (mandatory column without a default
   value, long lock), and in what order relative to the code?

If the repository writes a rollback rule in its conventions, cite it.

## What you return

The use case of a finding is: "the new version writes X; the old one, when
reading it back, does Y". Severity: **blocking** when the old version no
longer starts, rejects the data or loses it; **important** when it works
while ignoring some information or when a client from before breaks;
**minor** otherwise.

A field simply added, which the old code ignores without harm, is not a
finding: say so in one line in the verdict.
