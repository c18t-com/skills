# Tasks

Each test is titled `workflow-assistant: <scenario name>`, in `server/given_test.go` or `server/assistant_test.go`.

## 1. Know what Claude has

- [x] 1.1 Requirement "Give everything again in doubt": write the `.known` file when a text is given to the session, remove it at each `SessionStart` and when the session ends; tests for its five scenarios pass, through the real hook for the two compactions
  - `workflow-assistant`: Give everything again in doubt
- [x] 1.2 Requirement "Give again only what changed": keep in `app.known` what was answered and build the shorter text from it; tests for its four scenarios pass
  - `workflow-assistant`: Give again only what changed
- [x] 1.3 Requirement "Conversation kept with the workflow": "Conversation continued" still passes unchanged; a test checks that a message answered by a separate agent is given to the session with its next text
  - `workflow-assistant`: Conversation kept with the workflow

## 2. Check

- [x] 2.1 Try in Claude Code: two messages, `/compact`, a third one; the second is short and the third whole. Compare the characters received with the estimate of the proposal
- [x] 2.2 `mise run check` passes
