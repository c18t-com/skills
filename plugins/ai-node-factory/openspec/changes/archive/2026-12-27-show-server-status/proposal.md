# Proposal

## Why

The page says nothing of the server behind it (is it there, since when, which version) nor of what the runs have achieved. The developer asked for these elements, to give the interface the look of a professional tool, and chose two of three mockups: the status bar and the home page with figures.

## What Changes

- A thin status bar at the bottom of every screen: state of the link, what Claude is doing, open sessions, runs waiting for the developer, runs finished in the last 7 days, time since the server started, version.
- Two panels open from this bar: the server (running time, memory, address, version) and the last 7 days.
- On home, next to the request box, a block with the state of the server.
- On home, above the runs, the figures of the last 7 days: runs finished, usual duration, lines changed, commands run, runs per day.
- The signal shown over an open file while Claude waits is removed: it covered the buttons of the file. The conversation next to the file and the status bar already say it.
- The figures come from the runs already saved. No new file, no new saved field, nothing sent outside the machine.
- The figures and the finished runs shown are those of the folder and of the other worktrees of its repository, each with the name of its folder when it is another one. A paused run stays in its own worktree.
- What Claude does from the terminal during a run is saved with the run and counted. The files it changes there are also listed when a step asks for an approval; those it failed to change no longer are. What began before the run is left out. The tools of MCP servers and of Claude Code itself are not counted as commands.
- The number of runs that wait no longer counts a run twice when it waits for the one it started, in the bar, the sidebar and the title of the tab.
- A command of Claude still running when the run is ended is followed until its end, then shown and counted.
- A command stopped before its end, in a check or by an interruption of Claude, is shown as "Interrupted" in the history of the step, and no longer as failed.
- The green of the light theme is slightly darker everywhere, so that the lines added can be read.

## Capabilities

### New Capabilities
- `server-status`: what the page shows of the server and of the session, in the status bar and on home.
- `run-figures`: the figures computed from the runs of a folder and of the other worktrees of its repository, and where they are shown.

### Modified Capabilities

- `navigation`: "Which runs are shown" adds the finished runs of the other worktrees of the repository.
- `run-view`: "History of a step" shows a command stopped before its end as interrupted.
- `developer-requests`: "Bring a waiting step into view" no longer puts a signal over a file that is open in place of the map.

## Impact

- Protocol: two new fields in `WatchSessionResponse` and one new outcome of an action, only sent to the page, without any change to the existing fields.
- Server: the figures, the running time and the memory are computed in Go. No new dependency.
- Page: a status bar under every screen, whose height goes down by 30 pixels, and two new blocks on home.
- Data: actions done from the terminal are added to the saved runs, in the existing format. An earlier version works with everything this one writes.
