## Why

Claude asks to run `cd <folder> && git status`, the developer accepts, then Claude runs `git status`, since it is already in that folder. The text differs, so the command is refused and the developer has to accept it again. This happened twice in a row in a real run.

## What Changes

- A `cd` to the folder where Claude is at that moment no longer counts when a command is compared with those that are accepted or always allowed.
- Any other difference still asks. So does the same command without its `cd` when Claude is in another folder.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `developer-requests`: what counts as the command that was accepted.

## Impact

The comparison of commands in the server. Claude Code gives the current folder with each action, so nothing else changes.
