# Design

## Context

See proposal.md - Why. Hooks `PreToolUse`/`PostToolUse` already carry `agent_id`, `SubagentStop` is connected, and the launch (tool `Agent`) already reaches `PreToolUse` with `description` and `subagent_type` but is not kept. Saved runs are read with `protojson`, which refuses unknown fields and enum values. All logic stays in the server.

## Goals / Non-Goals

**Goals:** live list of sub-agents and their trace, with nothing new in saved files.

**Non-Goals:** recording the agent of each action; surviving a server restart with live agents (they become "Interrupted").

## Decisions

### Live agents in memory
`app` keeps, by `agent_id`: name, type, run, visit, last action, at work or not. It starts at `SubagentStart`; its action is updated where `Began` and `Did` are already called for its `agent_id` (and for reads). It is removed from the live list at `SubagentStop` unless `stopped` answers `block`. `Interrupt` removes all; `Stop` of the session does not (background agents go on). An ended run shows none. An unknown `agent_id` at `SubagentStop` is ignored; agents answering a workflow message are not tracked. A known agent that starts again reuses its name and line, or gets a new line in the current run when its own is over.

`SubagentStop` does not always come (checked with Claude Code 2.1.358). The node then leaves and the line stays unfinished, so "Interrupted", on: `PostToolUse` of `TaskStop` (`task_id`), `StopFailure` with an `agent_id`, `PostToolUse` of `Agent` with status `completed` for an agent still live (turn limit, in the foreground), and `UserPromptSubmit` with a `<task-notification>` whose status is `killed` (stopped by the developer in the list of tasks). An agent in the background survives `/clear` and still reports its end: it keeps its node.

The node shows the last action that began; the end of an earlier one is ignored, but a finished read takes the place of an edit left open. A removal refused at `PermissionRequest` is cleared. Alternative: save the list in the run - refused, it is worth nothing after the process.

### Name of an agent
`SubagentStart` gives `agent_id` and `agent_type`, not the description. The server queues each launch seen at `PreToolUse` of `Agent` (description, type, run, visit) and gives the oldest one of the same type to the starting agent; `PostToolUse` of `Agent` gives `agentId` and corrects the name. Without a matching launch, the name is the type (no `subagent_type` means `general-purpose`). Queued launches are dropped on failure, `Stop` and `Interrupt`.

### Trace saved as an ordinary action
One `Action` per agent in the visit that launched it: id `agent-<agent_id>`, `KIND_COMMAND`, target `Agent {"description":"…"}` (never the prompt), outcome done at `SubagentStop`, left unfinished otherwise. `run.IsTool` already recognizes this form and figures skip it. `tellWhatRuns` treats it as running while the agent is live and its run not ended, else interrupted. `DoingNow` skips it.

### What the page receives (never saved)
- In the copy of the run, such an action becomes `KIND_AGENT` (new enum value) with the name as target. The page leaves this kind out of the bubble, the last-actions row and the counters.
- `WatchRunResponse.helpers`: id, name, current action of each live agent, in order of start. The server applies the rule of what is shown: an unfinished command or edit, else the last read if it is the last thing done, else nothing ("Thinking").
- The follower of a run started without waiting is removed from the list and the history of the parent run. The agent of a step of such a run moves to it, even when the parent run is over or paused: an agent launched then is kept without a run, and not shown.

### Drawing (chosen design "A, the branch")
- Each agent is a node about 212 × 44 px, left edge 66 px right of the card, stacked with a 56 px step, first one 104 px below the top of the card so that the bubble and the row of last actions (both kept) stay above. Rounded 12 px, card background, border tinted 40 % `--work`, soft shadow.
- Content: animated icon of its action (as `ActionIcon`, `run` terminal tile for commands; the three dots when thinking), name in bold, under it the target in mono, truncated: file name only for a file, the command for a command, else "Thinking". Not clickable. Full name and target in `title`, so a node takes the pointer (tooltip) and a click on it does nothing; the group has the label "Sub-agents".
- Link: curved dashed line (2 px `--work`, dash 6 8, 70 % opacity) moving as `.edge-moving`, from the right side of the card, under the row of last actions, to the middle of the left side of each node.
- After three nodes, a 32 px node "+N agents" in muted text.
- The card, its links and the other steps do not move. Nodes are drawn above them and are hidden at far zoom like the bubble. A wide map moves the followed step aside as for the bubble; a narrower one moves it just enough to show the nodes, never past its left edge.
- Arrival: fade from `translateX(-14px) scale(.8)`, 340 ms, `cubic-bezier(.16,1,.3,1)`, 90 ms between nodes. Leaving: the reverse, about 200 ms; the page keeps a departed node for that time only.

### Movement of the actions
The bubble is one element of fixed width (270 px) that stays mounted. Old content: up 18 px and fade, 220 ms. New content: from 18 px below, 360 ms. The finished action enters the row, first on the left, from 44 px above at scale 1.15 (420 ms) while the others shift 38 px (360 ms). Same curve, `opacity` and `transform` only; with `prefers-reduced-motion`, a fade or nothing. CSS or the Web Animations API, no library.

### History line
Name of the agent and state "In progress", "Done" or "Interrupted", with no chevron and no click, in the list of actions.

## Risks / Trade-offs

- [Two agents of the same type launched together in the foreground may swap names while they work] → corrected when they end; in the background, corrected at once.
- [`SubagentStop` may never come] → see above; also cleared on `Interrupt` and on the end of the run.
- [A map narrower than about 500 px] → the nodes are cut on the right.
- [An agent in the background that is out of turns says nothing of it] → it keeps its node until the run ends.
- [A stop by the developer in the list of tasks is only told once the turn under way is over] → the node stays until then.
- [After `/clear`, hooks reach the server only once Claude has called a tool of the plugin in the new session] → an agent that ends before that keeps its node until the run ends or is interrupted.
- [Two commands of an agent in parallel, the last one started ending first] → "Thinking" while the other one runs.
- [The built-in `web-fetch` agent fires no hook for plugins] → it may not appear.
- [Reads are known only once done; `Glob`, `Grep` and web searches are not kept] → the node shows the last known action or "Thinking".
- [Nodes may cover a step placed to the right] → they leave as soon as agents end.
- [Bubble and node often say the same for a step with its own agent] → accepted.

## Migration Plan

Nothing to migrate; finished runs have no trace. Rollback: the previous version reads the new runs, since they only hold actions with existing fields and values. It shows each agent as a command line `Agent {"description":"…"}` (done or interrupted), counts it among the commands on the step card but not in the figures, and ignores the `SubagentStart` and `StopFailure` hooks no longer declared.
