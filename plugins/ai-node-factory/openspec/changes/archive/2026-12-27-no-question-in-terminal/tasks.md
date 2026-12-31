## 1. Removals that Claude Code asks about

- [x] 1.1 Write the failing tests `developer-requests: Risky removal that the step allows` and `developer-requests: Other confirmation about an allowed command`, with a separate agent, a paused run, a command that leaves the sandbox and one that the step does not allow
- [x] 1.2 Answer `PermissionRequest` with a refusal that gives the safe form, and keep the action as failed; those tests and `developer-requests: Confirmation in the terminal` pass
  - `developer-requests`: Rules of Claude Code still apply
- [x] 1.3 In a real Claude Code session, a risky removal is rewritten without any question in the terminal

## 2. Separate agents

- [x] 2.1 Write the failing tests `workflow-steps: Agent started without asking` and `workflow-steps: Agent started at a stricter step`, with a paused run and a run that waits
- [x] 2.2 Allow `Agent` and `Task` at a step that allows everything, without keeping them as actions; the tests pass
  - `workflow-steps`: Commands during a Claude step
- [x] 2.3 In a real Claude Code session in auto mode, a skill starts several agents without any question in the terminal

## 3. Before the PR

- [x] 3.1 Security review of the change, each finding dealt with
- [x] 3.2 `mise run check` passes
