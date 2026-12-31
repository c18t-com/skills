# Design

## Context

A conversation is one file, `.conversations/<id>.json`, outside the export and the undo history. `a.known[workflow].messages` counts what the session already has, and `questionText` skips that many: after a clear, it would skip new messages.

## Goals / Non-Goals

**Goals:** clear and undo, decided by the server; Claude disregards what was cleared.
**Non-Goals:** those of the proposal.

## Decisions

### Storage
- `Library.ClearConversation(id)` writes the messages to `.conversations/<id>.cleared.json` (a new file, so that its date is that of the clear), removes `<id>.json` and returns how many there were. Nothing to clear: 0, and the previous backup is left alone.
- `Library.RestoreConversation(id)` writes cleared + current messages to `<id>.json`, then removes the backup. Without a backup it does nothing, and a backup whose messages are already there (its removal failed) is only removed: a second call cannot duplicate.
- `emptyBin` also removes backups older than a day, and that of a workflow it erases.
- The server does not time the 8 seconds: the page stops offering Undo.

### Calls
`ClearConversation(workflow)` returns `cleared`; `RestoreConversation(workflow)` returns nothing. The server refuses a clear with `errAnswering` when `questionAbout(id) != nil`. Both call `a.tell()`. `Conversation.can_clear` tells the page whether a clear would be accepted.

### What Claude receives
New map `a.firsts[workflow]`: the id of the first message of the conversation last given to the session, set in `questionText` when the question is not `apart`. When it exists and differs from the first id now, the conversation was cleared or brought back: the count kept in `a.known` is set to 0, so that all its messages are given, and so that a message that gets no answer does not leave the old count, which would skip messages written since. Steps, settings and guide stay not repeated.

Whenever the session is given the whole conversation (the count is 0, and the question is not `apart`), "The messages said before that one are left out." is replaced with: "Only the messages given here count: disregard any other you received before about this workflow." A compaction, a restart or another session forgets what was received, so the server cannot tell then whether something was cleared: the sentence also goes with the first message about a workflow, where it changes nothing. It gets its own part, "Earlier messages", when there is no "What you already have".

This needs no reset from the clear itself, so it also holds for a clear made by another session. Chosen over resetting `a.known`, which only the session that cleared could do, and over marking it on disk, which changes a saved format. `a.firsts` is apart from `a.known` because a message stopped before its answer was received too, and adding it to `a.known` would leave out the guide. It needs no emptying: it only matters beside an entry of `a.known`.

`a.replies`, `a.answered` and `a.unanswered` are compared with a message id or a version: nothing to reset, and Undo brings their effect back.

### Page (design "Undo in the panel")
- Header of the panel: a ghost `icon-sm` button with `Trash2`, label `Clear the conversation`, tinted destructive on hover, left of the close button. Without messages it is invisible and out of reach, not removed: it fades with CSS, since a view transition on the first message held the page back and made browser tests fail. Disabled without `can_clear`.
- After the click, the messages leave with a movement (only emptying is deferred, a new message does not wait; the whole scrolled area leaves, inside the log that stays, for nothing to spill over the panel and the first message to be announced), then the usual empty conversation: "Describe how you want to work" and the suggestions. Its text always fades in, also when an empty workflow is opened.
- The button used goes away: the focus goes to the message box, at the click, since React would otherwise put it back after the view transition.
- No toast. A band inside the panel, directly above the message box (below the "About …" line when there is one), with the same side margins as the box: `bg-secondary`, rounded, `role="status"`. Left: `<n> messages cleared` (`1 message cleared`), from the answer of the server. Right: button `Undo`. At its bottom, a thin bar that empties over the 8 seconds (`UNDO` from `workflows.tsx`), running on while the panel is closed; hidden with `prefers-reduced-motion`.
- The band goes after 8 seconds, on Undo, when the workflow is left or the page reloaded. It stays when a message is sent. When bringing back fails, it stays with 8 seconds and a full bar again, to leave time to try again. A new clear replaces it, with a new count and 8 seconds.
- Its state is local to the panel, keyed by workflow. The buttons are inside `Actions`, like the others of the panel.

## Rollback

Nothing saved changes format. An earlier version reads `<id>.json` as before: a cleared conversation is simply empty there, one brought back is whole. It ignores `<id>.cleared.json`, which stays unused on disk. The two new calls and `can_clear` only exist with the page that uses them. A session still on the earlier version during an update keeps its count of messages: after a clear made by a newer one, it can skip messages written since.

## Risks / Trade-offs

- Claude is only asked to disregard: the text stays in its session until `/clear`.
- A session cannot see the pending question of another: clearing then leaves its answer alone in the chat.
- A second clear replaces the backup of the first.
- With two tabs, Undo brings back the last clear, which is not always the one that the band of this tab counted.
