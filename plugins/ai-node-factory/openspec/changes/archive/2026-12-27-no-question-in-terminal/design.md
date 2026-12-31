## Context

Checked with Claude Code 2.1.358: `PreToolUse` answers `allow` for `rm -rf $T/$name/*`, and Claude Code asks all the same. Its `PermissionRequest` hook then runs and can answer. A refusal reaches Claude with its message, and no question is shown. The documentation says that no `allow` of `PreToolUse` approves such a removal, and that auto mode can ignore an `allow` of `PermissionRequest`.

Also checked, with hooks that give the planned answers: Claude rewrites the refused removal and it runs. An `allow` for `Agent` takes 1 ms, in auto mode too and from a separate agent that follows a skill, where the review of auto mode takes about a second. In auto mode, a risky removal is reviewed whatever `PreToolUse` says: it runs or is blocked, and `PermissionRequest` did not run in either case.

## Goals / Non-Goals

**Goals:** no question in the terminal for a removal or an agent that the step allows, and no risk for the disk.

**Non-Goals:** the other confirmations of Claude Code (its own files such as `.claude`, commands that leave its sandbox, `ask` rules of the settings on other commands), and what its auto mode blocks among the actions that the plugin does not allow.

## Decisions

- **Refuse and have it rewritten, rather than accept.** Chosen by the developer. Accepting would let an empty variable erase the disk unseen.
- **Refuse only when the step allows the command, it stays in the sandbox, the run is not paused, and the command has the word `rm` or `rmdir`.** The hook does not say why Claude Code asks, so the command is all there is to go by. The word can be wrong in one direction only: something is refused that could have been asked. Nothing more is ever allowed, which `.claude/rules/permissions.md` requires.
- **The message gives the safe form**, `"${T:?}"/"${name:?}"/node_modules` or a full path, and says to do without the removal if it is refused again in that form, so that Claude does not go round in circles.
- **The action is kept as failed.** It was kept when `PreToolUse` allowed it. `PermissionRequest` does not give the id of the action, so it is the last unfinished one with the same command.

- **Allow `Agent` and `Task` in `PreToolUse`, only where any command may run and any file may change.** Such a step already allows all that an agent can do, and the hooks judge each of its actions. At any other step, Claude Code decides as today. Nothing is allowed while the run is paused or waits. An agent started far away (`isolation: remote`) or with its own `mode` is left to Claude Code: these hooks might not follow it. These starts are not kept among the actions of the step, which only has commands and files.
- **Leave `Skill` to Claude Code.** It only asks for a skill that brings its own permissions or hooks. Such hooks are never judged by the plugin and last after the step, so an `allow` would open the stricter steps too. Found by the security review.

## Risks / Trade-offs

- Auto mode no longer reviews the text given to an agent at these steps → it had blocked two agents of `review-diff` for no good reason, and the commands of the agent still go through the hooks. An agent defined in the project can bring its own hooks, which run while it does.
- An `ask` rule on `rm` in the settings of the developer also leads to a refusal instead of a question → the removal does not run, and Claude says so.
- A step that asks for each command: the rewritten removal differs from the accepted one → it is asked again, in the page.
