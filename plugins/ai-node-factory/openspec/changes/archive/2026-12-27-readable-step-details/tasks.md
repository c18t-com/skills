## 1. Keep what Claude did

- [x] 1.1 Record with a real Claude what the hooks receive for a command that succeeds, one that fails, an edit and a new file, and correct the design if it differs
- [x] 1.2 Write the failing Go tests `run-view: Read outside the project`, `run-view: File that cannot be shown`, `run-view: Edited twice`, `run-view: New file`, `run-view: Changes not kept`, `run-view: Command of a check`, `run-view: Long output` and `run-view: No output`, with those that try to get around the folder of the project: `..`, links, another run, an unknown action
- [x] 1.3 Keep the outputs and the changes as copies of the run, and add `ReadAction`; the tests pass
- [x] 1.4 Send whether an action opens; the settings that each step uses are already in the workflow of the run

## 2. Steps in the thread

- [x] 2.1 Write the failing browser tests of History of a step and Settings of a step in a run: `History opened`, `Opened from the map`, `Several visits`, `Nothing done`, `Step that waits`, `Unfolded step reloaded`, `Settings read`, `Workflow changed since`, `Every kind of step`
- [x] 2.2 Unfold the steps in the thread, lead there from the map, and remove the History panel, its way to the run that a step started included in the thread; the tests pass
  - `run-view`: History of a step
  - `run-view`: Settings of a step in a run

## 3. Files, diffs and outputs

- [x] 3.1 Write the failing browser tests `File opened`, `From one file to another`, `Read file deleted since`, `Read file that contains a script`, `Open file reloaded`, `Edit opened`, `Failed command opened`, `Current file opened` and `Current command opened`
- [x] 3.2 Add `@pierre/diffs`, loaded with the first file opened, on the background and at the text size of the page; show files, diffs and outputs; the tests pass
  - `run-view`: File read by Claude
  - `run-view`: Diff of an edit
  - `run-view`: Output of a command
  - `run-view`: Open the current action

## 4. Requests that are seen

- [x] 4.1 Write the failing tests `Brought into view`, `Not allowed at this address` and `Next session`
- [x] 4.2 Move the conversation to a request when it arrives, give the page a stable address, and show the real state of notifications; the tests pass
  - `developer-requests`: Requests are answered in the page
  - `developer-requests`: Notify outside the page

- [x] 4.3 Tell Claude to write in Markdown what the developer reads, and show only the first line of a question on the map; the tests `Claude writes in Markdown` and `Question of several lines` pass
  - `run-view`: Texts of Claude laid out

- [x] 4.4 Keep the page of a session that is over when another session takes its address; the test `Address taken by another session` passes
  - `session`: Say when the session has ended

## 5. Check the whole

- [x] 5.1 Compare the result with the design that the developer chose, in light and dark, on a narrow screen, with the keyboard only, and look at each animation in both directions with and without reduced motion
- [x] 5.2 Open a run made before this change
- [x] 5.3 Compare the speed tests of a run with 500 actions and the size of the program before and after, and report the numbers
- [x] 5.4 Say in `README.md` what is kept with a run, outputs of commands included
- [x] 5.5 `/security-review`, and deal with each finding
- [x] 5.6 `mise run check` passes

## 6. Findings of the review

- [x] 6.1 Keep nothing in the run that the version 0.2.1 does not know, and tell the truth about long outputs and commands in the background
- [x] 6.2 Deal with the other findings, each with its test, and run `mise run check` again
