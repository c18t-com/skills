# Proposal

## Why

To improve a workflow, the developer has to read its past runs and then describe to Claude what to change. The runs already saved hold most of what Claude needs to propose those changes itself.

## What Changes

- The editor bar gets an **Improve from runs** button, shown once a run of the open workflow has ended. It sends a normal message in "Build with Claude".
- With that message Claude receives figures of the last 10 ended runs of the workflow, from every project, step by step: time, passes, outputs taken, failed actions and commands, check failures, what the developer said, tokens and estimated cost.
- Claude proposes at most 3 improvements, each with its figure, and changes nothing until the developer replies. Ready replies ("do the first one", and so on) are offered under its answer.
- Tokens and estimated cost are now counted for each step of a run and kept beside the run.

No setting to turn it on, no screen of figures, no automatic suggestion at the end of a run, no improvement of the plugin itself.

## Capabilities

### New Capabilities

- `run-usage`: tokens and estimated cost that each step of a run used, kept with the run.

### Modified Capabilities

- `workflow-assistant`: improvements proposed from past runs, and replies offered under that answer instead of the usual suggestions.

## Impact

- Server: messages about a workflow (`assistant.go`, `prompt.go`), a summary of runs, the workflow stream, the tool `change_workflow` (new optional `replies`).
- Contracts: one field on `SendMessageRequest`, one on `WatchWorkflowResponse`.
- Plugin: listens to `turn.step` and passes tokens and cost to the server.
- Page: one button in the editor bar.
- Disk: one new file in the folder of a run. Run, workflow and conversation files keep their format.
