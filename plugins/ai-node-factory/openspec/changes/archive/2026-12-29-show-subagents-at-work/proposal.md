# Proposal

## Why

When a step launches sub-agents, the map shows one bubble with the last action of everyone mixed together, or "Thinking". The developer cannot tell who is working or on what, and nothing is left of it afterwards. The actions beside a step also appear and vanish too abruptly.

## What Changes

- Each sub-agent at work is shown on the map as a small child node of the current step (or of its folded group): its name and what it does.
- The first three are shown, the others are counted ("+N agents").
- The history of a step keeps one line per sub-agent it launched: name and state (in progress, done, interrupted).
- The bubble of actions stays in place and its content slides; a finished action moves down into the row of last actions.
- Not included: which agent did each action, stopping an agent, its report, duration or cost, agents that answer a message about a workflow, agents of a run started without waiting (they show in that run).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `run-view`: new requirements for sub-agents on the map and in the history, and for the movement of the actions. No existing requirement changes or is removed.

## Impact

- `plugin/hooks/hooks.json`: `SubagentStart` and `StopFailure` added.
- `server/`: sub-agents tracked in memory, their trace saved as ordinary actions, what the page receives.
- `proto/factory/v1/`: fields and an enum value that are only sent to the page.
- `web/`: map, step history, animations.
- Saved runs stay readable by the previous version (see design.md - Migration Plan). No new dependency.
