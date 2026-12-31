## Why

A step lets Claude run any command and change any file, yet the developer still has to go back to the terminal, where the run waits unseen. Two causes were found in a real run:

- Claude Code asks before a removal such as `rm -rf $T/$name/node_modules`: with empty variables, it would aim at the root of the disk. The hook that allows the command cannot skip this question.
- A skill that starts separate agents, such as `review-diff`, has each start judged by Claude Code, because the plugin gives no opinion on it. Of four agents, two were blocked and two started only after 77 seconds, together, where a start takes less than one.

## What Changes

- When Claude Code is about to ask in the terminal about a removal that the step already allows, the plugin refuses it and tells Claude how to write it safely. Claude runs the safe form by itself, and nobody is asked.
- A removal that has no safe form never runs. Claude goes on without it and says so in its result.
- At a step that runs commands without asking and may change any file, starting a separate agent is allowed without asking. What the agent does is still judged action by action, as today.
- Skills are left to Claude Code, which starts them without asking unless they bring their own permissions or hooks.
- Every other confirmation of Claude Code stays in the terminal, as today.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-steps`: starting agents at a step that runs commands without asking.
- `developer-requests`: what happens when Claude Code asks about a removal that the step allows.

## Impact

The answers of the server to the `PreToolUse` and `PermissionRequest` hooks. Nothing is saved in a new form, so an older version still works after a rollback: it asks in the terminal again.
