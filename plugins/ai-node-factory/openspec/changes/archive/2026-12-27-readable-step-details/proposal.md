## Why

While a run goes on, the page names the files that Claude reads and edits and the commands that it runs, but shows nothing of them: to see a file, a change or why a command failed, the developer has to leave the page. The page does not show either how a step is set, so the developer has to go back to the workflow, which may have changed since.

## What Changes

- Each step of the thread unfolds on its settings, then on everything Claude did there, in order. A click on a step of the map unfolds it in the thread and brings it into view. This replaces the History panel over the map.
- A file that Claude read opens in place of the map, as it is now in the project, with its syntax highlighted.
- An edit opens as a diff, like on GitHub: lines removed and added, line numbers, unchanged lines around, and syntax highlighted.
- A command unfolds on its exact text and its output, for the commands of Claude and those of a check. Claude Code gives the output once the command is over, so it does not scroll live.
- The action shown beside the step in progress opens in the same way.
- The settings of a step are read only: those of the run, even when the workflow has changed since.
- The conversation moves to a request of Claude when it arrives, even when the developer has scrolled up.
- Notifications keep working from one session to the next: the page opens at the same address, and the bell shows when the browser does not allow them there.
- Claude is told to lay out what it writes for the developer: short paragraphs, lists, bold. The map and the notification show only the first line of a question.

Limits:

- Claude Code gives only a part of the long output of a command that fails: the page says that the end may be missing. What a command writes in the background is not kept.
- Over 25,000 characters, only the lines on screen are drawn: the search of the browser finds no other one. Over 100,000, the syntax is not highlighted.
- The green and the red of the light theme are a little darker everywhere, so that they can be read on the background of a diff.
- Only the end of an output is kept, 20 KB, as for the checks today. Outputs and changes are kept with the run on the machine, secrets that a command prints included, and leave with it when it is deleted.
- Files outside the project are listed but do not open.
- Runs made before this change have neither outputs nor changes: their edits open the file as it is now.
- The library that highlights the syntax adds about 13 MB to the program, which weighs 14 MB today, and about 2.5 MB to the download. The page loads only the language it shows.

Out of scope: side by side diffs, one diff for a whole step or run, files changed by a command, and outputs shown while the command runs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `run-view`: the history of a step moves to the thread; adds the settings of a step, the content of files read, the diffs and the outputs.
- `session`: a page stays that of its session when another one takes its address.
- `developer-requests`: a request is brought into view when it arrives, and notifications last from one session to the next.

## Impact

- `proto`: a call that reads what an action has to show, and one addition to what the page receives, whether an action opens.
- `server`: the page listens on the first free port from 47600, and a hook tells the server of another session from its own.
- `server`: the hooks and the checks keep the output of commands and the changes of edits, next to the copies of files kept today.
- `web`: the thread, the map, and the view of a file. The History panel is removed.
- New dependency of the page: `@pierre/diffs` (Apache 2.0), which uses Shiki.
