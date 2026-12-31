# Proposal

## Why

Each message about a workflow gives Claude the whole workflow, the whole conversation and the whole guide of the steps again: 30,000 to 50,000 characters. They pile up in the session: 14 messages took one from 53,000 to 329,000 tokens in 28 minutes, and everything done afterwards reads them again.

## What Changes

- The first message of a session about a workflow is given as today.
- The next ones give the message, the structure of the workflow (names, places, sizes, links, groups, settings) and the settings of only the steps that changed since Claude last received them. The conversation that it already has and the guide are left out.
- Claude receives everything again whenever it may no longer have it: new session, `/clear`, conversation compacted, message not answered, separate agent.
- Nothing changes in the page.

On the messages of two real sessions, this removes about 70 % of the characters (estimated, 435,000 to 109,000 and 343,000 to 107,000).

Left out: summarizing long conversations, a setting to choose, lighter messages during a run.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-assistant`: what Claude receives with a message depends on what the session already has.

## Impact

- `server/prompt.go`, `server/assistant.go`, `server/hook.go`, `server/app.go`, and their tests.
- No change to the page, the `.proto` files, the saved workflows or the dependencies.
