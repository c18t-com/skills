# Design

## Context

Most of what is needed exists: `EndRun`, `DeleteRun` and `RestoreRun` with their bin, `change_workflow` applied all or nothing by `editor.Answer`, `canvas.Tidy`, `canvas.Group`, the permission hooks and `run.Judge`. See `proposal.md` for the motivation and the design chosen.

One constraint decides several choices: runs, workflows and conversations are read with `protojson` and refuse a field or an enum value they do not know. A version 0.3.0 that meets a run with a new field hides this run, and a conversation with a new field can no longer be opened nor continued.

## Goals / Non-Goals

**Goals:**
- Nothing new in any saved file, so that going back needs no migration.
- No limits decided in one place, `run.Judge`, from the exact state of the run.

**Non-Goals:**
- Cutting short a command that has already started, or a thought of Claude: Stop prevents what comes next.
- Reading what a command means. No limits lets any command through, on purpose.
- Remembering a stop or No limits after the session.

## Decisions

### Typing and arranging
- **Cause read in the code, still to be reproduced**: in `web/src/lib/session.ts`, `forget` drops the local value when the answer of the save arrives. The stream may bring the new value later: meanwhile the box shows the old one, and a key typed then is added to it. The first task is a failing test that delays the stream.
- **Same remedy as the editor** (`lib/editor.ts`): the server counts the saves of its session; `SetDraft` and `SetArrangement` return the count, `WatchSession` carries it, and the page keeps its value until the stream has reached it. Comparing values was considered: two changes sent as one message would keep an old value forever, for example the draft emptied by Start.

### Copy
- **One small button**, `navigator.clipboard.writeText` with the text already received by the page. The page is served from the machine itself, where browsers allow it. No server call.
- An output longer than 20 KB is copied as shown, with the mark where it was cut.

### Past runs
- **`DeleteRun` and `RestoreRun` take several ids** instead of one, rather than new calls. The page sends the ids counted in the confirmation, so a run that finishes meanwhile is kept. With several ids, a run that is not over is refused and left alone. Deleting one run in progress stays as today, with its own confirmation.
- The existing `deleteRun` of the page, with its Undo, moves out of `run-screen.tsx` and is used by the three places. It goes home only when the run on screen is deleted.

### Stop
- **Run**: `EndRun` ends the run, and holds Claude back. As it was, nothing refused what Claude did next, since hooks only judge a run in progress. Now each agent at work in the run is kept in memory as halted: all it does is refused, except reading, until it calls a tool of the plugin, ends its turn, or the developer writes in the terminal. The agents that were seen helping are held one by one: they may outlast the turn of the session.
- **Editor**: a new call `StopAnswer`. A question that Claude has not received is dropped. One that it has is dropped too, and its agent is halted in the same way as for a run: `change_workflow` answers that the developer stopped it. A stopped question no longer counts in `questionAbout`, so the message can be sent again at once.
- The page is told with a new value of `Waiting`, only sent in the stream. After a restart the message shows the existing "Claude stopped before answering.", which also offers Send again.

### Claude changes everything
- **`change_workflow` gets** `description`, `tidy`, `groups` (id, name, steps, folded; only what changes) and `ungroup`. `position` is accepted in a step. All of it goes through `Answer.Apply`, on a copy, so that all or nothing and the single undo stay true.
- **Order**: steps and kinds, links, removals, places, groups, then tidying. Groups come after places because `canvas.Move` puts a step in the frame where it lands: a group that Claude names wins over it. Tidying together with places is refused, since one would erase the other.
- **Kind of a step**: `merge` replaces the settings instead of refusing, except from or to a start. Links from outputs that no longer exist go away, as when a path is removed by hand. The developer still cannot change a kind by hand: not asked.
- **Kept for the developer**: a place or a group that differs between the message and now is left as it is, like the steps today. It is told in the answer with the existing "left as it was" line, which holds an id and a name.
- **Shown in the answer**: groups and places are not listed, since the saved list only knows steps. Claude says it in its sentence. A new kind of line would make the conversation unreadable for 0.3.0.
- **`questionText`** gives the positions, the groups and the size of each card, computed by `canvas.Size`, so that Claude can place steps without covering others.

### New workflow
- **`change_workflow` gets `create`**: when true, the same fields fill a new workflow that only has a start, whose id is `start`, instead of changing the open one. One answer does one or the other. A separate tool was considered: it would repeat the whole format of the steps.
- It is checked before being written, then added by the library with its commands to accept, as an imported one. Nothing is written when it is refused.
- **The link is Markdown added by the server at the end of the text of the answer**, with the name escaped. No new field, and 0.3.0 shows it too. In the page, a link to an address of the app opens in the same tab.

### No limits
- **Kept in memory**, a set of ids of runs in `app`, never on the disk. Saving it in the run would hide the run from 0.3.0; a file beside it would survive a session, and a run resumed days later would be without limits when nobody remembers it. The set holds the first run of a family; a run started by another looks it up through `parent`.
- **Protocol**: `StartRunRequest.no_limits`, `SetLimits(id, no_limits)`, `WatchRunResponse.no_limits`. No MCP tool can reach it.
- **`run.Judge` receives `noLimits`**. All its refusals about the state of the run come first and do not change: paused, waiting, another agent, step not read, file being revised, step that is not a Claude step. Only then does `noLimits` replace `judgeFile` and `commandRule`, protected files and commands outside the sandbox included. An agent started remotely or with its own mode still goes to Claude Code, since these rules would not follow it.
- **`PermissionRequest`**: `Rewrite` first, then, when the run is free and `Judge` allows the action, the answer is "allow". For a free run, any command with a removal is refused at this point, even outside the sandbox, where today the terminal would ask. Never "allow" for a removal that Claude Code asks about.
- **What Claude is told**: `give.go` leaves out the limits on commands and files, and `ask_to_run` answers at once to run the command. A step already given is not given again when the switch changes: the refusals explain what to do, as today.
- **What Claude Code forbids** is decided by Claude Code after the hook: its documentation says that a hook cannot override it.
- **Tried with Claude Code 2.1.358**, in a temporary folder, with hooks that allow everything:

  | Action | Manual mode | Auto mode |
  | --- | --- | --- |
  | Write in `.git`, `.claude`, `.mcp.json` | `PermissionRequest`, then done | Done |
  | Write outside the project | Done | Done |
  | Command that leaves the sandbox | `PermissionRequest`, then done | Done |
  | Command with an "ask" rule | `PermissionRequest`, then done | `PermissionRequest`, then done |
  | Command with a "deny" rule | Refused by Claude Code | Refused by Claude Code |
  | `rm -rf $A/$B/x` with both empty | `PermissionRequest`, then done if allowed: hence our refusal | Refused by Claude Code |
  | Network or `.git/config` from a command in the sandbox | Not tried | Refused by the sandbox, without a request |

  So nothing is left to ask in the terminal among these actions. The sandbox still applies: Claude has to leave it, which No limits accepts.

## Risks / Trade-offs

- [A command without limits can reach the whole disk] → Accepted by the developer. One click for one run, off by default, said in the page, never saved, never reachable by Claude.
- [Claude Code may ask in the terminal in spite of the hook: `.git`, `.claude`, outside the sandbox, or "ask" rules of the developer. Its documentation does not say] → Tried, see above: the hook is followed. If a later version still asks, the page says to answer in the terminal, as today.
- [In the auto mode of Claude Code, some "allow" answers of hooks are ignored] → Tried in the same task: they are followed, except for a risky removal, which stays refused.
- [A removal is recognized by the words `rm`, `rmdir` and `Remove-Item`, in any case: another way to delete is accepted if Claude Code asks about it] → Accepted: it is what No limits means. Claude Code's own refusals stay.
- [An agent that worked for a workflow message or another run could go on in a run without limits] → What each agent works for is kept until it ends its turn, and No limits only covers those of its run. An agent that has not yet said which message it answers cannot be told apart: until then it has the rights of the run.
- [Stop does not cut a command or a thought short] → Said in the spec of a run; a command that has begun is followed until its end, as today.
- [Claude does not see the drawing: a place may need a touch-up] → It receives the size of the cards, and one undo restores everything.
- [The top bar of a run holds more buttons] → Icons only under 1024 pixels; checked at 720.
- [A deleted run leaves the figures of the week] → As today; Delete all makes it more visible.

## Migration Plan

Nothing to migrate. To go back, install the previous version: it reads the runs, workflows, conversations and settings written by this one, since none has a new field or value. What changes then: a run without limits asks again; a message stopped in the editor shows "Claude stopped before answering."; runs deleted stay in the bin for a day; workflows created by Claude are ordinary workflows, with their commands still to accept; steps placed or grouped by Claude stay so. A test reads the files written by a run without limits, a workflow created and a conversation against the fields of 0.3.0. Sessions of both versions can run side by side.
