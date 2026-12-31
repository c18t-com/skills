# Tasks

Each test is written first and seen failing. Its title is `<capability>: <scenario>`.

## 1. Figures in the server

- [x] 1.1 Note the numbers of `e2e/speed.spec.ts` before any change, for the comparison of 4.2
- [x] 1.2 Add `Status`, `Figures` and the count of a day to `session_service.proto`, generate the types, and verify that `mise run lint typecheck` passes
- [x] 1.3 Compute the period and the folder of the figures (Figures of the last 7 days), verified in Go by "Older than 7 days", "Figures of another folder" and "Runs of an earlier version", the last one with a run file written by 0.2.1
  - `run-figures`: Figures of the last 7 days
- [x] 1.4 Count the runs, their usual duration and the runs per day (Runs finished, Usual duration, Runs per day), verified in Go by "Stopped apart", "Run inside a run", "One very long run" and "Day without a run"
  - `run-figures`: Runs finished; Usual duration; Runs per day
- [x] 1.5 Count the lines and the commands (Lines and commands), verified in Go by "Run still in progress" and "Refused or failed edit"
  - `run-figures`: Lines and commands

## 2. State of the server

- [x] 2.1 Send the address, the version, the memory, the running time and the figures in `WatchSession`, and update them every minute (Facts that stay current), verified in Go by "Time goes by"
  - `server-status`: Facts that stay current
- [x] 2.2 Verify in Go that a response is not sent again when nothing changed within the minute

## 3. Page

- [x] 3.1 Add the status bar under every screen (Status bar on every screen, Runs that wait in the bar, State of the link), verified in the browser by "Bar on every screen", "Claude in the bar", "Wait shown in the bar", "Server gone" and "Link found again"
  - `server-status`: Status bar on every screen; Runs that wait in the bar; State of the link
- [x] 3.2 Add the panel of the server (Details of the server), verified in the browser by "Server panel opened", "One panel of the bar at a time" and "Panel closed with the keyboard"
  - `server-status`: Details of the server
- [x] 3.3 Add the panel of the last 7 days (Figures in the status bar), verified in the browser by "Figures opened from the bar"
  - `run-figures`: Figures in the status bar
- [x] 3.4 Add the block of the server on home (Server on home), verified in the browser by "Server block on home"
  - `server-status`: Server on home
- [x] 3.5 Add the figures on home (Figures on home, Figures of the last 7 days), verified in the browser by "Figures shown on home", "Figures follow a run", "Nothing to count yet" and "Run deleted"
  - `run-figures`: Figures on home
- [x] 3.6 Remove the signal over an open file (Bring a waiting step into view), once 3.1 is done, verified in the browser by "File open in place of the map", rewritten for its new scenario, and by the other three scenarios of the requirement, unchanged
  - `developer-requests`: Bring a waiting step into view

- [x] 3.7 Count the runs of the other worktrees and show the finished ones (Figures of the last 7 days, Which runs are shown), verified in Go by "Figures of the worktrees", "Finished in another worktree", "Paused in another worktree" and "Worktree removed"
  - `navigation`: Which runs are shown
- [x] 3.8 Save what is done from the terminal, and leave out the tools of MCP servers and the checks interrupted (Lines and commands), verified in Go by "Done from the terminal", "Tool of an MCP server", "Begun before the run" and "Check interrupted"
- [x] 3.9 Count the runs that wait in the server (Runs that wait in the bar), verified in Go and in the browser by "Question of a run inside a run"
- [x] 3.10 Show a command stopped before its end as interrupted (History of a step), verified in the browser by "Command interrupted by the end of the run" and "Command interrupted by a pause", and in Go by "Command of Claude interrupted" and "Command that outlives the run"
  - `run-view`: History of a step

## 4. Whole

- [x] 4.1 Compare each screen with parts A and B of `openspec/mockups.html`, in both themes, at 1440 and 720 pixels wide, animations included in both directions, and verify that the existing tests "navigation: Automatic check of every screen" and "navigation: Focus always visible" pass
- [x] 4.2 Run `e2e/speed.spec.ts` again and report the numbers before and after
- [x] 4.3 Delete `openspec/mockups.html`, and verify that `mise run check` passes
