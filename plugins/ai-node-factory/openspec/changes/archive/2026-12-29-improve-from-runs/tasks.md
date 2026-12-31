# Tasks

Each scenario gets a test titled `<capability>: <scenario name>`.

## 1. Tokens and cost

- [x] 1.1 Check in a real Claude Code session what `turn.step` gives for the session and for a sub-agent, and whether `$.session.usage().cost.usd` includes the request just ended. Verify by reporting both; if either fails, revise the design before going on
- [x] 1.2 Server: count tokens and cost by step and keep them beside the run. Verify with Go tests of `run-usage`: Tokens of a step, Agent of a step, Outside a run, Cost spent before the first request seen, File of a run
  - `run-usage`: Count tokens and cost by step; Earlier versions read the runs
- [x] 1.3 Plugin: carry `turn.step` to the server, keeping the tool out of `tools.js`. Verify with `mise run test:plugin`

## 2. Improvements from runs, server

- [x] 2.1 Add `from_runs` and `has_runs` to the contracts and regenerate. Verify with Go tests of `workflow-assistant`: No ended run, Run ends while editing, Run started by another run
  - `workflow-assistant`: Ask for improvements from runs
- [x] 2.2 Give the figures of the runs with the message. Verify with Go tests: Last ten, Several projects, Run deleted, Sent again, During another run, Second message of the session, Step that looped, Answer of the developer, Tokens and cost, Very long text, Warnings given, Step changed since, Link changed since, How to answer
  - `workflow-assistant`: Runs given to Claude; Figures by step; Warn Claude about the figures
- [x] 2.3 Refuse a change in that answer, add `replies` to `change_workflow`. Verify with Go tests: Change sent with the proposals, Proposal accepted, Replies to proposals, Conversation gone on; Suggestion sent and Already there still pass
  - `workflow-assistant`: Propose before changing; Suggestions

## 3. Page

- [x] 3.1 Add the button as in design A. Verify in `e2e/assistant.spec.ts`: No ended run, Run ends while editing, Button clicked, Replies to proposals, and look at the bar wide and narrow
- [x] 3.2 Say in the README that the editor can propose improvements from past runs, then verify `mise run check` passes
