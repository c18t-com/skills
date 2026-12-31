# Tasks

Each scenario gets one test titled `workflow-assistant: <scenario name>`, in `server/clear_test.go` (Go) or `e2e/clear.spec.ts` (browser).

## 1. Clear and bring back (server)

- [x] 1.1 Add `ClearConversation` and `RestoreConversation` to `workflow_service.proto` and generate the code
- [x] 1.2 Add them to `library/conversation.go`, erase old backups in `emptyBin`, serve the calls (refused while a question waits)
- [x] 1.3 Go tests: Stays cleared, One workflow only, Clear refused while waiting, Written before Undo, Erased after a day
  - `workflow-assistant`: Clear the conversation
  - `workflow-assistant`: Bring a cleared conversation back

## 2. Claude starts over

- [x] 2.1 Add `a.firsts` and use it in `questionText`
- [x] 2.2 Go tests: First message after a clear, Told once, Cleared after an unanswered message, Brought back before writing, Brought back after writing, Cleared by another session
  - `workflow-assistant`: Claude starts over after a clear
  - `workflow-assistant`: Give again only what changed

## 3. Page

- [x] 3.1 Trash button, band with Undo and its bar, `editor` actions, as in design.md
- [x] 3.2 Browser tests: Cleared from the header, Nothing to clear, Button while waiting, Cleared after a stop, Changes of a cleared answer, Brought back, Offer over, Panel closed and opened, Workflow left, Cleared again, Undo not received
  - `workflow-assistant`: Clear the conversation
  - `workflow-assistant`: Bring a cleared conversation back

## 4. Finish

- [ ] 4.1 `mise run check`, the browser tests of the assistant, then `mise run check:all`
- [x] 4.2 Archive the change in the PR
