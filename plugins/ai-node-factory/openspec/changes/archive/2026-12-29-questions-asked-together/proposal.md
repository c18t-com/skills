# Proposal

## Why

A question stops the run until the developer answers. Claude asks as the doubts come, sometimes in the middle of a step, so the developer is called back several times, and work that did not depend on the answer waits too. In two real runs, 12 h 27 of 14 h 38 and 8 h 01 of 10 h 14 went by waiting for answers.

## What Changes

- At a step where Claude may ask questions, it is told to ask at once what it cannot begin without, then to do everything that does not depend on an answer, and to ask the rest one after the other at the end.
- This holds for every workflow. The instructions of a step can still say otherwise.

Left out: several questions in one card, an answer by default after a while. A question asked while the developer sleeps still stops the run: there are only fewer such moments.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `developer-requests`: when Claude is told to ask.

## Impact

- `server/run/give.go`, one line, and its test. No change to the page or to what is saved.
