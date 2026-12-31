# Spec Delta

## ADDED Requirements

### Requirement: Ask for improvements from runs
The editor SHALL offer **Improve from runs** once a run of the open workflow has ended, finished or stopped, in any folder. A run stopped before it began does not count. It sends the message `Suggest improvements from the last runs of this workflow`, about the whole workflow.

#### Scenario: No ended run
- **WHEN** the workflow has no run, or only a run in progress
- **THEN** the button is not shown

#### Scenario: Run ends while editing
- **WHEN** a run of the open workflow is stopped or finishes
- **THEN** the button appears without reloading the page

#### Scenario: Button clicked
- **WHEN** the conversation is closed, a step is selected and the developer clicks the button
- **THEN** the conversation opens with the message, which is about no step
- **AND** Claude receives it with the figures of the runs

#### Scenario: Run started by another run
- **WHEN** the only ended run of a workflow was started by a run of another workflow
- **THEN** the button is shown for that workflow

### Requirement: Runs given to Claude
With this message, sent again or given to a separate agent too, Claude SHALL receive the last 10 ended runs of the workflow from every folder, each with the name of its folder, whether it was stopped and what was asked, shortened.

#### Scenario: Last ten
- **WHEN** the workflow has 11 ended runs, one run in progress and a run of another workflow
- **THEN** Claude receives the 10 latest ended runs of this workflow and no other
- **AND** a stopped one is marked as stopped

#### Scenario: Several projects
- **WHEN** ended runs come from two folders
- **THEN** both are given, each with the name of its folder

#### Scenario: Run deleted
- **WHEN** the developer deletes an ended run, then clicks the button
- **THEN** that run is not given

#### Scenario: Sent again
- **WHEN** Claude is interrupted before answering and the developer clicks Send again
- **THEN** Claude receives the figures again

#### Scenario: During another run
- **WHEN** a separate agent answers this message during a run
- **THEN** it receives the figures

#### Scenario: Second message of the session
- **WHEN** Claude has already answered about this workflow in the session and the developer clicks the button
- **THEN** it receives the figures and how to answer them

### Requirement: Figures by step
For each step of these runs, Claude SHALL receive the time spent, the passes, the outputs taken, the failed actions and commands, the last check failures, the latest words and answers of the developer, each answer with what was asked, the tokens and the estimated cost. A step passed although it failed is told as failed. Long texts are shortened.

#### Scenario: Step that looped
- **WHEN** a check failed once, led back, then passed
- **THEN** its figures show 2 passes, one `fail` and one `pass`, the failed command and the shortened output of the failure

#### Scenario: Answer of the developer
- **WHEN** the developer answered a question at a step
- **THEN** the answer is given with that step, with the question

#### Scenario: Tokens and cost
- **WHEN** a step of one run counted tokens and cost, and another run has none
- **THEN** the step shows them, and says on how many runs they were counted

#### Scenario: Very long text
- **WHEN** a check printed 10,000 characters
- **THEN** Claude receives at most 500 of them

### Requirement: Warn Claude about the figures
Claude SHALL be told that times include the waits for the developer and that costs are estimates. The figures of the runs whose steps and links are those of the workflow now SHALL be given apart from those of older versions, where a step that differs or no longer exists is said so.

#### Scenario: Warnings given
- **WHEN** Claude receives the figures
- **THEN** it is told that times include waits and that costs are estimates at public prices

#### Scenario: Step changed since
- **WHEN** the developer changed the instructions of a step after a run
- **THEN** the figures of that run are given as those of an older version, where this step is said to differ

#### Scenario: Link changed since
- **WHEN** the developer changed only a link between a run and another
- **THEN** the figures of each are given apart

### Requirement: Propose before changing
Claude SHALL be asked to propose at most 3 improvements of this workflow, each with its figure, in the language of the developer's own messages, or to say that there is nothing useful. A change of a workflow in the answer to this message MUST be refused.

#### Scenario: How to answer
- **WHEN** Claude receives this message
- **THEN** it is told to propose at most 3 numbered improvements with their figures, to say so when there is none, and to answer in the language of the developer's messages, English without any

#### Scenario: Change sent with the proposals
- **WHEN** Claude answers this message with a change or a new workflow
- **THEN** nothing is applied and Claude is told to propose first

#### Scenario: Proposal accepted
- **WHEN** the developer then writes "do 1 and 3" and Claude changes the workflow
- **THEN** the change is applied and can be undone at once

## MODIFIED Requirements

### Requirement: Suggestions
The page SHALL offer messages ready to send, for what the workflow does not have yet. While the last message is an answer to Improve from runs that came with replies, these replies are offered instead.

#### Scenario: Suggestion sent
- **WHEN** the developer clicks a suggestion
- **THEN** it is sent as a message

#### Scenario: Already there
- **WHEN** the workflow has a step for a suggestion
- **THEN** that suggestion is not offered

#### Scenario: Replies to proposals
- **WHEN** Claude answers Improve from runs with the replies `Fais la 1` and `Fais les deux`
- **THEN** these two are offered under the answer, and clicking one sends it

#### Scenario: Conversation gone on
- **WHEN** the developer sends another message after these proposals
- **THEN** the replies are no longer offered
