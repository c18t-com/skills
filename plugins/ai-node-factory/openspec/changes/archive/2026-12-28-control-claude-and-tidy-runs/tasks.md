# Tasks

Each test is written first and seen failing. Its title is `<capability>: <scenario>`. Groups are independent and in the order in which they can be shipped. Everything that appears, changes or disappears is animated in both directions, and follows reduced motion.

## 1. Typing and arranging

- [x] 1.1 Reproduce the lost letters in the browser by delaying the stream with `page.route`, verified by "Typing while the request is saved" and "Panel resized while it is saved" failing; if they pass, find the real cause before going on
- [x] 1.2 Count the saves in the server and keep the value of the page until the stream has them, verified by the two tests of 1.1, "Draft kept", "Draft started" and "Widths kept"
  - `navigation`: Keep a request not started yet; Keep how the page is arranged

## 2. Copy

- [x] 2.1 Add the copy button to the messages, the report, the outputs and the open files of a run, verified in the browser by "Message copied", "Report copied", "Output copied", "Open file copied", "Nothing to copy", "Copied with the keyboard" and "Copy refused by the browser"
  - `run-view`: Copy what Claude wrote
- [x] 2.2 Add it to the answers in the editor, verified in the browser by "Answer copied"
  - `workflow-assistant`: Copy an answer about a workflow

## 3. Past runs

- [x] 3.1 Let `DeleteRun` and `RestoreRun` take several ids, verified in Go by "Run finished meanwhile", by a run not over among several being refused, and by the existing tests of "Delete a run"
- [x] 3.2 Add the bin to the finished runs of the sidebar and home, verified in the browser by "Deleted from the sidebar", "Deleted from home", "Open run deleted from the sidebar", "Run that is not over" and "Bin with the keyboard"
  - `navigation`: Delete a finished run from a list
- [x] 3.3 Add Delete all with its confirmation and its Undo, verified in the browser by "All deleted", "Not confirmed", "All restored" and "During a search"
  - `navigation`: Delete all finished runs

## 4. Stop

- [x] 4.1 Write "Stop" on the button that ends a run, verified in the browser by "Run stopped", "Paused run stopped", "Run already over" (its No limits part comes with 7.5) and "Stop in a narrow window"
  - `run-view`: Stop a run
- [x] 4.2 Add `StopAnswer`, verified in Go by "Stopped while waiting", "Late answer", "Nothing else after a stop" and "Sent again after a stop"
- [x] 4.3 Add Stop and the line shown once stopped to the editor, verified in the browser by "Stopped while working"
  - `workflow-assistant`: Stop Claude in the editor

## 5. Claude changes everything

- [x] 5.1 Accept the description, kinds, places, groups and tidying in `Answer.Apply`, verified in Go by "Description changed", "Kind of a step changed", "Steps put in a group", "Group changed", "Group undone by Claude", "Exact places", "Tidied by Claude", "Everything undone at once", "Start kept" and "Group that cannot be"
  - `workflow-assistant`: Limits of a change by Claude
- [x] 5.2 Keep what the developer arranged meanwhile, verified in Go by "Step moved meanwhile" and "Group changed meanwhile"
  - `workflow-assistant`: Arrangement of the developer kept
- [x] 5.3 Give Claude the places, the sizes and the groups, and explain the new fields in `prompt.go`, verified in Go by "Places and groups received" and the existing test that no setting is missing
  - `workflow-assistant`: Change every part of the workflow
- [x] 5.4 Add the new fields to the fuzz test of the answers, verified by `mise run fuzz`

## 6. New workflow

- [x] 6.1 Add `create` to `change_workflow` and the link to the answer, verified in Go by "Workflow created apart", "New workflow that is not valid", "Commands of the new workflow" and "Name with special characters", and by the existing "Another workflow or a run"
  - `workflow-assistant`: Nothing but the workflow
- [x] 6.2 Open the links to the app in the same tab, verified in the browser by "Link to the new workflow"
  - `workflow-assistant`: Create another workflow from the editor
- [x] 6.3 Ask a real Claude to create a workflow and to group and place steps with `mise run trial`, and look at the result on the canvas

## 7. No limits

- [x] 7.1 Before any code of this group, try the real Claude Code in a temporary folder with a `PermissionRequest` hook that allows: a file of `.git`, one of `.claude`, one outside the project, a command outside the sandbox, a command with an "ask" rule, one with a "deny" rule, and the same in auto mode. Write what was seen in `design.md`, and tell the developer what will still be asked before going on
- [x] 7.2 Keep the switch in memory and let `run.Judge` follow it, verified in Go by "Turned on during the run", "Turned off during the run", "Request already waiting", "Another run", "Step that runs no command", "Step limited to some files", "Agent started in a run without limits", "While the run waits without limits", "Step of another kind", "Change asked on one file", "Decisions of the developer", "Run inside a run without limits" and "Turned off for both"
  - `run-limits`: Runs started by a run without limits
  - `path-following`: Refuse what the step does not allow; Commands of a step with limited files
  - `workflow-steps`: Commands during a Claude step
- [x] 7.3 Accept the confirmations of Claude Code and refuse its removals, verified in Go by "Command that Claude Code asks about", "Protected file", "Command outside the sandbox", "Removal that could reach too far", "Removal outside the sandbox", "Removal hidden in a longer command" and "Forbidden by Claude Code", and by tests that try to get around it: another run, another agent, another step, a paused run, line breaks, quotes, backquotes
  - `run-limits`: Confirmations of Claude Code accepted; Dangerous removals stay refused; What No limits never lifts
- [x] 7.4 Tell Claude what is allowed and answer `ask_to_run` at once, verified in Go by "Claude asks to run a command" and "What Claude is told"
  - `run-limits`: What a run without limits allows
  - `developer-requests`: Command to accept
- [x] 7.5 Add the switch and its sentence to home and to the run, verified in the browser by "Off for a new run", "Started without limits", "Explained in the run", "Explained on home", "Page reloaded without limits" and "Imported workflow"
  - `run-limits`: Lift the limits of one run; Say what is allowed
- [x] 7.6 Verify in Go that nothing is saved, by "Resumed in another session" and "Nothing written about it", the last one against the fields of 0.3.0, for the run, the created workflow and the conversation
  - `run-limits`: No limits ends with the session
- [x] 7.7 Run `/security-review` on this group and deal with each finding before the PR

## 8. Whole

- [x] 8.1 Compare home, a run and the editor with the design written in `proposal.md`, in both themes, at 1440 and 720 pixels wide, animations included, and verify that "Automatic check of every screen" and "Focus always visible" pass
- [x] 8.2 Run `e2e/speed.spec.ts` before and after, and report the numbers
- [x] 8.3 Open data written by this version with the program of 0.3.0, and verify that runs, workflows and conversations are all there and can be used
- [x] 8.5 Correct what the review found, verified in Go by "Another run in progress", "Stopped while Claude asks", "Given up after it was sent again", "Run of a past session", "Helper that may be of another run", "Word that is not a removal", "Plan shown in the terminal" and "Run that started it deleted", and in the browser by "Run of a past session"
  - `workflow-assistant`: Stop Claude in the editor
  - `run-view`: Stop a run
  - `run-limits`: Lift the limits of one run; Dangerous removals stay refused; What No limits never lifts; Runs started by a run without limits
- [x] 8.4 Verify that `mise run check` passes
