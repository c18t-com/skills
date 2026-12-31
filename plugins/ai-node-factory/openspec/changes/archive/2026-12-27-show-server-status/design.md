# Design

## Context

`WatchSession` already sends the page everything that surrounds the screens, each time something changes, and `watchFolders` looks at the folders every second. Saved runs already hold every date and action that the figures need: `Run.started_at`, `ended_at`, `stopped`, `parent`, and `Action.at`, `kind`, `outcome`, `added`, `removed`. The version is known by the program (`version` in `main.go`). See `proposal.md` for the motivation.

The mockup chosen by the developer is `openspec/mockups.html`, parts A and B. It is deleted before the commit.

## Goals / Non-Goals

**Goals:**
- Every figure, duration and name of day is computed in Go; the page only shows them.
- Nothing new on the disk.

**Non-Goals:**
- A page for the server (part C of the mockups), a choice of the period, figures of the whole machine, tokens or cost, any measure sent outside the machine.

## Decisions

- **Two new fields in `WatchSessionResponse`**: `Status status = 10`, with the address, the version, the memory, the running time and the `Figures`, and `uint32 waiting = 11`. Sessions and `listening` are already in the response and are reused. A stream of its own was considered: one more connection and one more state in the page, for a few hundred bytes.
- **Figures computed at each response, in a pure function** `figuresOf(runs, now)` in its own file. The runs are already in memory (`runs.Folder` only reads again a file that changed). Saved totals were considered: a second source of truth, which an earlier version would leave wrong.
- **Updated every minute**: `watchFolders` already ticks; once a minute it measures the memory again and calls `tell()`. This also moves the figures to the next day at midnight. The memory is measured only then, otherwise each response would differ from the last one and be sent for nothing. The test moves the clock with `testing/synctest`.
- **Memory** is what the Go runtime holds from the system (`runtime/metrics`, total less released). It is the same on every system; asking the system itself needs code for each one.
- **Durations are sent as text** (`<1 min`, `24 min`, `3 h 12 min`), like the `status` of a run. Counts are sent as numbers.
- **Panels use the `popover` attribute of the platform**: one open at a time, Escape, click outside and focus given back come with it. Opening and closing are animated in CSS, 240 ms, and happen at once under reduced motion.
- **Worktrees are recognized from their `.git` file**, which leads to the repository, as the list of sessions already does. Nothing is saved: a worktree that was removed is no longer recognized, and its runs leave the figures and the list. The developer chose this over keeping them. A new field in the saved runs was ruled out: an earlier version refuses a run with a field it does not know.
- **A run of another worktree carries the name of its folder in its status** ("Finished · fix-login"), which the sidebar and home already show.
- **Only the exact folder where Claude Code was started counts**, with the worktrees of its repository: a session started in a subfolder sees the runs of this subfolder. Going up to the repository was considered: it would also widen the runs that can be opened and deleted.
- **The server remembers what Claude is doing**, in memory: each action with its run and its agent, from its beginning to its end, or until this agent stops or is interrupted. An unfinished action that nobody does any more is told to the page as interrupted (`OUTCOME_INTERRUPTED`), in the copy of the run made for it. It is never saved: an earlier version could not read the run.
- **A session opened in a submodule takes the name of this submodule**, even inside a worktree.
- **An action done from the terminal is saved when it ends**, since the step did not judge it when it began. It takes the existing format. The tools of MCP servers and of Claude Code are still saved as before, and left out of the figures by the form of what was saved, a name followed by JSON: a command of a shell written exactly so would be left out too.
- **The runs that wait are counted by the server**, in one place, for the bar, the sidebar and the title.
- **The bar is placed once, under every screen**, not in each of them.
- **The bar appears in CSS, not with `Moving`**: a view transition holds the whole page while it starts, and the key or the click that comes then is lost. The bar changes exactly when the developer answers. What waits stays written while it fades out.
- **The signal over an open file is removed, not moved**: `DocumentView` loses its `waits` property. The conversation stays visible next to the file at every width, and the status bar counts the runs that wait. Moving the signal above the file was considered: it would push the file down while the developer is about to click.

Differences from the mockup, on purpose:
- "18 runs in 7 days" instead of "18 runs this week": on a Monday, "this week" would be false.
- In a narrow window, the bar keeps the sessions and the running time, which the mockup hid: the spec asks for them on every screen. It scrolls sideways when they do not fit.
- The figures of home are hidden as long as there is nothing to count, rather than a row of zeros on the first day.

## Risks / Trade-offs

- [The usual duration includes the time spent waiting for the developer and for its turn] → Known limitation. The label says "from start to end".
- [Lines changed by a command, such as a formatter, are not counted: only the edits of Claude are recorded] → Known limitation.
- [A deleted run leaves the figures] → Known limitation, stated in the spec.
- [While the run is paused, a command asked for in the terminal is only recorded once it ends: refused or cut short, it leaves no trace in the page] → Known limitation. The developer is in the terminal at that time, and sees it there.
- [The memory leaves out the browser and Claude Code] → Known limitation. The block is named "Server".
- [Without the signal over the file, no click leads from the file to the request: a developer who scrolled the conversation up has to scroll down] → Known limitation. The status bar still says that a run waits.
- [A program built on the machine has no version number and shows "dev"] → Only seen by contributors.
- [Reading every action at each response could slow long runs down] → `e2e/speed.spec.ts` is run before and after, and the numbers are reported: new action 5.6 ms before and 5.4 after, step moved 10.2 and 10.1, group folded 51.3 and 52.6.
- [The bar takes 30 pixels from the canvas and could be covered by the notifications of the page] → Checked on screen on each screen.

## Migration Plan

Nothing to migrate. Going back to the previous version needs no action: this change writes no new file and no new field, so the earlier program reads the same runs, sessions and settings as before. The bar and the figures disappear, and a command that was interrupted is shown as in progress in the history of its step. Sessions of both versions can also run side by side on the same machine.
