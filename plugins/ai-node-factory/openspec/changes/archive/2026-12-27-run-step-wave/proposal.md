# Proposal

## Why

When a run moves on, the step left, the link and the step reached change color almost at once, and nothing travels between them. The developer sees that something changed, not where the run went. This is the main moment of a run: it deserves an animation that shows it.

## What Changes

- When a run moves from one step to the next, a wave crosses the map: the step left fills with green, the link swells as the green runs through it, the step reached lights up from its entry, and the dots of the canvas ripple around it.
- The wave takes the color of the step reached: blue when Claude works, amber when it waits for the developer, green when the run is done.
- It also plays when the run goes back to an earlier step, through a link already followed.
- It does not play when the page opens or reloads, nor for the steps passed while the page was cut off, except the last one.
- With reduced motion, the colors change without any movement.
- The map moves to the step reached at the pace of the wave.
- The states, the texts and the clicks never wait for it.
- It lasts up to 3 seconds, the pace chosen on the prototype, an accepted exception to the 400 ms of the animation rule, which will name it.

Out of scope: a setting to turn it off, sound, the workflow editor, and the small previews of workflows.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `run-view`: adds how the map shows the passage from one step to the next, and that it stays smooth on a long run.

## Impact

- Server: `canvas.Draw` and its caller in `server/run/view.go` mark the link that the run has just gone through; one field added to `DrawnLink` in `drawing.proto`.
- Page: `run-map.tsx`, `flow/graph.ts`, `flow/link.tsx`, `flow/step-card.tsx`, `flow/group-card.tsx` and `index.css`.
- Rule: `.claude/rules/animation.md`.
- No new dependency, and nothing changes in the saved files.
