# Proposal

## Why

The developer lacks control over Claude in several places: nothing stops Claude while it changes a workflow, Claude can only change part of a workflow, and a run keeps asking for permissions even when the developer trusts it. Three smaller things get in the way every day: letters vanish while a request is typed, nothing Claude writes can be copied in one click, and past runs can only be deleted one by one, after opening each.

## What Changes

- **Stop**: the button that ends a run says "Stop" in full. The editor gets its own "Stop" while Claude prepares an answer or the message waits. The message is kept and can be sent again; a late answer changes nothing.
- **Claude changes everything in the open workflow**: also its description, its groups, the kind of a step, the tidying of the canvas and the exact place of each step.
- **New workflow from the editor**: when asked for another workflow, Claude creates and fills it apart, and its answer links to it. The open workflow and the page stay as they are. Claude still cannot change nor delete another existing workflow, nor start a run.
- **No letter lost**: what is typed in the request box, or arranged in the page, is no longer replaced for an instant by an older version.
- **No limits**: a switch for one run, next to Start and in the run, off for each new run. While it is on, Claude runs any command and changes any file at its Claude steps without asking, and the confirmations of Claude Code in the terminal are accepted for the developer. What Claude Code forbids stays forbidden, and a dangerous removal is still refused.
- **Copy**: each message of Claude, the report, the output of a command and an open file can be copied, as they were written.
- **Past runs**: a finished run is deleted from the sidebar or home without opening it, and "Delete all" removes every finished run after a confirmation. Both can be undone.

### Design chosen by the developer: "As close as possible"

Each command sits next to what it changes, in the bars and lists that exist. No banner, no new panel. Orange stays for what waits for the developer: the switch never uses it.

- **Run**, at the right of its top bar, in this order: "No limits" and its switch, "Pause" (or "Resume"), "Stop" with its square icon, the bin. In a window narrower than 1024 pixels, Pause and Stop keep only their icon, with the same accessible name. While the switch is on, one line above the message box says: "No limits. Claude runs any command and changes any file without asking you."
- **Home**: the "No limits" switch is in the bottom row of the request box, just before Start. While it is on, the same sentence, without its first two words, is under the box.
- **Editor**: "Stop" is at the end of the line "Working on the steps", and of the line that says that the message waits. Once stopped, the line becomes "You stopped Claude. The workflow is unchanged." with "Send again".
- **New workflow**: the answer ends with a link that has the name of the workflow.
- **Copy**: an icon button in the top right corner of a message, a report or an output, visible on hover and on keyboard focus, without covering the text. For an open file it is always visible, in the bar of the file. It becomes a tick for 2 seconds.
- **Past runs**: a bin at the end of the line of a finished run, on hover and on keyboard focus, in the place of the date. "Delete all" is at the end of the "Finished" heading of the sidebar. The confirmation is titled "Delete 12 finished runs?", says that the files of the project stay as they are, and offers "Keep them" and "Delete all". The notification then offers "Undo".

### Left out

Claude changing or deleting other existing workflows; a "No limits" for a workflow, a project or every run; opening the new workflow by itself; a banner over a run without limits; copying a diff or an image.

## Capabilities

### New Capabilities

- `run-limits`: the switch that lifts the limits of one run, what it lifts, what it never lifts, and how long it lasts.

### Modified Capabilities

- `workflow-assistant`: Claude can change everything in the open workflow and create another one, the developer can stop it, and its answers can be copied.
- `run-view`: "Stop" is written in full, and what Claude wrote can be copied.
- `navigation`: finished runs are deleted from the lists, one or all; typing and arranging are never undone by a save.
- `path-following`: what the step does not allow is refused, except in a run without limits.
- `workflow-steps`: the command setting of a Claude step no longer applies in a run without limits.
- `developer-requests`: a command no longer waits to be accepted in a run without limits.

## Impact

- **Protocol**: new fields and calls between the page and the server only. Nothing new in the files of runs, workflows, conversations and settings.
- **Server**: `run/allow.go`, `hookserver.go`, `tools.go`, `assistant.go`, `prompt.go`, `editor/answer.go`, `library`, `runservice.go`, `sessionservice.go`.
- **Page**: top bar of a run, request box, sidebar, home, conversation of a run and of the editor, open file, `lib/session.ts`.
- **Security**: the limits of a run can be lifted by a click in the page. Never by Claude.
- **Going back to the previous version**: possible at any time without any action. The previous version reads every file written by this one; a run without limits simply asks again.
- No new dependency.
