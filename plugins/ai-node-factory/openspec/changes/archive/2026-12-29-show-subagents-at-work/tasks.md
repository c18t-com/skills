# Tasks

## 1. Check what Claude Code sends

- [x] 1.1 With a real Claude Code, record the hook inputs of two same-type agents launched in the foreground and in the background, and of a resumed one; verify that "Name of an agent" in design.md holds, else update the design before going on

## 2. Server: sub-agents and their trace (requirement "Sub-agents kept in the history of a step")

- [x] 2.1 Connect `SubagentStart`, track live agents and their launches, save one action per agent; verify with Go tests `run-view: Sub-agent in the history`, `Sub-agent interrupted`, `Sub-agent resumed`
  - `run-view`: Sub-agents kept in the history of a step
- [x] 2.2 Add `KIND_AGENT` and translate it in the copy for the page, keep agents out of `DoingNow` and the counts; verify with `run-view: Sub-agent not counted`, `Bubble unchanged by a launch`, and a test that the saved file of a run with agents holds no new field or enum value
- [x] 2.3 Extend the fake Claude to launch, start and stop sub-agents; verify the tests above go through it

## 3. Server and map: nodes (requirement "Sub-agents at work on the map")

- [x] 3.1 Send `helpers` in `WatchRunResponse`; verify with Go tests `run-view: Sub-agent without description`, `Sub-agent between two actions`, `Sub-agent reading`, `Sub-agent finished`, `Sub-agent told to go on`, `Sub-agent of a sub-agent`, `Step with its own agent`, `Run moves to the next step`, `Step waits while a sub-agent works`, `Run started without waiting`, `Step agent of a run started without waiting`, `Sub-agent stopped without reporting it`, `Sub-agent launched during a pause`, `No sub-agent left after the end`
  - `run-view`: Sub-agents at work on the map
- [x] 3.2 Draw the nodes, links and "+N agents" beside the step and the folded group, and the history line; verify with browser tests `run-view: Sub-agents shown`, `More than three sub-agents`, `Sub-agents of a folded group`, `Sub-agents after a reload`

## 4. Movement (requirement "Actions move smoothly on the map")

- [x] 4.1 Keep the bubble in place, animate the text, the row and the arrival and leaving of nodes; verify with browser tests `run-view: Next action in the same bubble`, `Node leaving`, `Actions with reduced motion`, and look at each movement running in both directions
  - `run-view`: Actions move smoothly on the map

## 5. Checks

- [x] 5.1 `mise run check` passes, including `e2e/speed.spec.ts` with sub-agents at work
