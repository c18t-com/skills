# Design

## Context

See proposal.md - Why. `questionText` in `server/prompt.go` builds the whole text for each message. The hook `SessionStart` runs with the source `compact` after a compaction, and today does nothing then.

## Goals / Non-Goals

**Goals:** never leave out something that Claude no longer has.

**Non-Goals:** the texts given during a run.

## Decisions

**Known only once answered.** A text given may never arrive: the call may be cancelled. The answer of the session proves that it did. Then `app.known[workflow]` keeps the workflow as it was given and how many messages of the conversation Claude has, its answer included. The next text compares each step with that one, ignoring its position. An unchanged step is written with its id, name and position only, and a line explains it. Comparing with what was given, not with what Claude then changed, gives its own changes once more: a few characters, for a rule without exception. Rejected: marking when the text is given.

**Compaction seen through a file.** `sessions/<session>.known` is written when a text is given to the session, and removed by the hook at every `SessionStart`, whatever its source. Without this file, `known` is emptied before a text is built, and an answer is not kept as known. The hook thus stays light and needs no server. Rejected: asking Claude to say when it lacks something, because a step rewritten from memory would lose its instructions; calling the server at each compaction, because the mark that gives its address is only there during a run or an answer.

**Separate agents** start without anything: they always receive everything, and prove nothing about the session. The messages that they answer are given to the session with its next text.

## Risks / Trade-offs

- `SessionStart` not run after a compaction → Claude would lack the instructions of the steps. A test with the real hook covers our side; a trial in Claude Code with `/compact` covers the other one, before the PR.
- Claude has to look higher in its conversation for a step that has not changed → the text says so.

## Migration Plan

Nothing to migrate. Going back to the previous version works: workflows and conversations are saved as before, and a `.known` file left behind is ignored.
