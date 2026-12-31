# Tasks

## 1. The server names the link just taken

- [x] 1.1 Write failing Go tests for the link marked `latest`: after a step, on the second pass of a loop, into a folded group, inside one folded group (none), at the start (none), and back at an intersection without a link (none)
- [x] 1.2 Add `latest` to `DrawnLink`, generate the types, and mark the link in `canvas.Draw` and `server/run/view.go`; the tests of 1.1 pass

## 2. The wave on the map

- [x] 2.1 In `e2e/run.spec.ts`, write the failing tests `run-view: Wave to the next step`, `run-view: States shown at once`, `run-view: Wave to a step that waits`, `run-view: Wave back to an earlier step`, `run-view: Wave to a folded group`, `run-view: No wave on opening`, `run-view: Several steps at once` and `run-view: Reduced motion`
- [x] 2.2 Draw the wave on the step left, the link, the step or group reached and the dots, started by the number of visits; the eight tests pass
  - `run-view`: Passage from one step to the next
- [x] 2.3 Name the exception, and why it is accepted, in `.claude/rules/animation.md`; reading the rule tells which animation may go over 400 ms

## 3. Stay smooth

- [x] 3.1 In `e2e/speed.spec.ts`, write `run-view: Wave on a long run`; it passes, and the other speed tests are compared before and after, with the numbers reported
  - `run-view`: Passage from one step to the next

## 4. Check the whole

- [x] 4.1 Look at the wave in Orca next to the approved prototype: light and dark themes, a step that waits, a long way back, a folded group, reduced motion
- [x] 4.2 `mise run check` passes
