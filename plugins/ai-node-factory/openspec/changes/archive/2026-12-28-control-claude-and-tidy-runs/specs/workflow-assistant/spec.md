# Spec Delta

## ADDED Requirements

### Requirement: Stop Claude in the editor
While Claude prepares an answer, or the message waits for its turn, the developer SHALL be able to stop it. The message MUST be kept, to send again or to follow with another one, and the workflow left as it is.

#### Scenario: Stopped while working
- **WHEN** the developer clicks Stop while Claude prepares a change
- **THEN** the page says "You stopped Claude. The workflow is unchanged." and offers Send again

#### Scenario: Stopped while waiting
- **WHEN** a message waits for the end of a step of a run and the developer clicks Stop
- **THEN** Claude never receives this message and the run goes on

#### Scenario: Late answer
- **WHEN** Claude sends its change after the developer clicked Stop
- **THEN** nothing is applied, no answer is shown, and Claude is told that the developer stopped it

#### Scenario: Nothing else after a stop
- **WHEN** Claude, just stopped, changes a file of the project before it has ended its turn
- **THEN** the change is refused

#### Scenario: Sent again after a stop
- **WHEN** the developer clicks Send again, or writes another message
- **THEN** Claude receives it and can answer it

#### Scenario: Given up after it was sent again
- **WHEN** a stopped message is sent again and Claude ends its turn without answering
- **THEN** the page says that Claude stopped before answering, not that the developer stopped it

### Requirement: Change every part of the workflow
Claude SHALL be able to change everything that the developer can change in the open workflow: also its description, the kind of a step other than the start, its groups, and the place of each step. It receives the places and the groups with the workflow.

#### Scenario: Description changed
- **WHEN** Claude sends a description
- **THEN** the workflow has it

#### Scenario: Kind of a step changed
- **WHEN** Claude turns a Claude step into a check and links its outputs
- **THEN** the step keeps its id, its name, its place and what leads to it, with the settings and the outputs of a check

#### Scenario: Steps put in a group
- **WHEN** Claude puts two steps in a new group with a name
- **THEN** the canvas shows this group with these two steps

#### Scenario: Group changed
- **WHEN** Claude renames a group, folds it and gives it another list of steps
- **THEN** the group has this name, is folded and holds exactly these steps

#### Scenario: Group undone by Claude
- **WHEN** Claude ungroups a group
- **THEN** its frame is gone and its steps are still there

#### Scenario: Exact places
- **WHEN** Claude gives a place to a step that it adds and to one that exists
- **THEN** both are exactly there, and the steps it did not place have not moved

#### Scenario: Tidied by Claude
- **WHEN** Claude asks for the canvas to be tidied
- **THEN** the steps are placed as with Tidy up

#### Scenario: Everything undone at once
- **WHEN** one answer changed a kind, a group and a place, and the developer uses Undo these changes
- **THEN** the workflow is exactly as before the answer

#### Scenario: Places and groups received
- **WHEN** Claude receives a message about a workflow with a group
- **THEN** it receives the place and the size of each step, and the group with its steps

### Requirement: Limits of a change by Claude
A workflow SHALL keep exactly one start whatever Claude sends. An invalid group or kind MUST be refused with the whole answer.

#### Scenario: Start kept
- **WHEN** Claude removes the start, changes its kind or turns another step into a start
- **THEN** nothing is applied and Claude is told why

#### Scenario: Group that cannot be
- **WHEN** Claude puts in a group a step that does not exist, or one step in two groups
- **THEN** nothing is applied and Claude is told which group is wrong

### Requirement: Arrangement of the developer kept
A step moved or a group changed by the developer since the message was sent MUST keep the developer's version.

#### Scenario: Step moved meanwhile
- **WHEN** the developer moves a step while Claude prepares a place for it
- **THEN** the step stays where the developer put it

#### Scenario: Group changed meanwhile
- **WHEN** the developer renames a group while Claude prepares a change to it
- **THEN** the group stays as the developer left it, and the rest of the answer is applied

### Requirement: Create another workflow from the editor
When the developer asks for another workflow, Claude SHALL be able to create it, filled, beside the open one. Its answer leads to it, and the page does not change by itself.

#### Scenario: Workflow created apart
- **WHEN** Claude answers with a new workflow of three steps
- **THEN** it is in the list of workflows with its name, its steps and its links
- **AND** the open workflow is unchanged and still on screen

#### Scenario: Link to the new workflow
- **WHEN** the developer clicks the link at the end of the answer
- **THEN** the new workflow is open in the editor

#### Scenario: New workflow that is not valid
- **WHEN** a link of the new workflow leads to no step
- **THEN** no workflow is created and Claude is told which link is wrong

#### Scenario: Commands of the new workflow
- **WHEN** the new workflow has a check that runs `npm test` and the developer starts it
- **THEN** `npm test` is shown for acceptance and has not run

#### Scenario: Name with special characters
- **WHEN** Claude names the new workflow `a](https://example.com) [b`
- **THEN** the only link added leads to the new workflow and shows this name as it is

### Requirement: Copy an answer about a workflow
Each answer of Claude in the editor SHALL be copied in one click, as it was written.

#### Scenario: Answer copied
- **WHEN** the developer copies an answer that contains a list and a word between backticks
- **THEN** the clipboard has its Markdown, dashes and backticks included

## MODIFIED Requirements

### Requirement: Nothing but the workflow
While Claude answers in the editor, it SHALL be able to change the open workflow, and to create another one when asked. Nothing else.

#### Scenario: Project file
- **WHEN** Claude changes a file of the project while answering
- **THEN** the change is refused

#### Scenario: Another workflow or a run
- **WHEN** Claude changes another workflow or starts a run while answering
- **THEN** it is refused
