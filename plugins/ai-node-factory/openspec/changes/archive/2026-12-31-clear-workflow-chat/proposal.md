# Proposal

## Why

The chat of a workflow grows forever: nothing empties it, and every message is given again to Claude in each new session. The developer wants to clean it and have Claude start over on this workflow.

## What Changes

- A trash button in the header of **Build with Claude** empties the whole conversation of the open workflow. The steps do not change. No confirmation.
- For 8 seconds, a band in the panel, just above the message box, says how many messages were cleared and offers **Undo**, which brings them all back.
- The button is absent when the conversation is empty, and unavailable while a message waits for its answer (the server refuses too).
- With the next message, the session is told to disregard any message it received before about this workflow.

Out of scope: deleting one message; a confirmation dialog; clearing several workflows or the conversation of a run; emptying only what the page shows; erasing the memory of the Claude Code session (a plugin cannot).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-assistant`: clear a conversation, bring it back, and Claude starting over after it. Requirements are added, and "Give again only what changed" is completed: a cleared or brought back conversation is given whole.

## Impact

- `proto/factory/v1/workflow_service.proto`: two calls, `ClearConversation` and `RestoreConversation`.
- `conversation.proto`: `can_clear`.
- Server: `library/conversation.go`, `library/disk.go`, `assistant.go`, `workflows.go`, `app.go`, `prompt.go`.
- Page: `components/assistant.tsx`, `lib/editor.ts`, `index.css`.
- No new dependency. No saved format changes: an earlier version reads everything (see design, Rollback).

## Known limitations

- The cleared messages stay in the Claude Code session, with their tokens, until `/clear`. Claude is only asked to disregard them.
- Which message waits for an answer is known only by the session that received it. From the page of another session, the conversation can be cleared while Claude answers: the answer then arrives alone in the emptied chat.
- Only the last clear can be undone.
