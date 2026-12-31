## MODIFIED Requirements

### Requirement: Conversation kept with the workflow
The conversation SHALL be saved with the workflow. Claude SHALL receive with a new message every earlier message that it does not have yet.

#### Scenario: Conversation continued
- **WHEN** the workflow is opened in a new session and the developer writes "make it shorter"
- **THEN** the earlier messages are shown and Claude receives them

#### Scenario: Each workflow its own
- **WHEN** another workflow is opened
- **THEN** the conversation of that one is shown

## ADDED Requirements

### Requirement: Give again only what changed
Once Claude has answered a message about a workflow, the next message about it in the same session SHALL give the settings of only the steps that changed since, and leave out the conversation and the guide that Claude already has. The name, place and size of every step, the links, the groups and the settings of the workflow MUST always be given.

#### Scenario: Second message
- **WHEN** Claude answered a first message without changing the workflow and the developer writes again
- **THEN** Claude receives the message, and the id, name and place of each step with every link
- **AND** it receives neither the instructions of the steps, nor the first message, nor the guide, and is told that they have not changed

#### Scenario: Step changed since
- **WHEN** the developer changes the instructions of one step of two after the answer, then writes
- **THEN** Claude receives the new instructions of this step, and not those of the other one

#### Scenario: Step moved since
- **WHEN** the developer only moves a step after the answer, then writes
- **THEN** Claude receives its new place without its instructions

#### Scenario: First message about another workflow
- **WHEN** Claude answered about one workflow and the developer writes about another one
- **THEN** Claude receives this other workflow and its conversation whole, without the guide

### Requirement: Give everything again in doubt
Claude SHALL receive the workflow, the conversation and the guide whole whenever it may no longer have them.

#### Scenario: Conversation compacted
- **WHEN** Claude Code compacts the session after an answer, and the developer writes again
- **THEN** Claude receives everything

#### Scenario: Compacted while answering
- **WHEN** Claude Code compacts the session between a message and its answer, and the developer writes again
- **THEN** Claude receives everything

#### Scenario: Session cleared
- **WHEN** the developer uses `/clear` after an answer, starts the skill again and writes
- **THEN** Claude receives everything

#### Scenario: Message not answered
- **WHEN** Claude is interrupted before answering the first message and it is sent again
- **THEN** Claude receives everything

#### Scenario: Answered by a separate agent
- **WHEN** a separate agent answers a message during a run
- **THEN** it receives everything, whatever the session already has
