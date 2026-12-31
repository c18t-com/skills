# workflow-assistant Specification

## Purpose

Lets the developer build and improve a workflow by describing it to Claude, while keeping every step editable by hand and every change reversible.

## Requirements

### Requirement: Build a workflow from a description
In the editor, the developer SHALL be able to describe how they want to work, in any language. Claude adds the steps to the open workflow, linked and set.

#### Scenario: Empty workflow
- **WHEN** the workflow is new and Claude sends a build step, a check and an end for the description
- **THEN** these steps are on the canvas, linked as sent
- **AND** the workflow has no problem

#### Scenario: Message received
- **WHEN** the developer sends a description
- **THEN** Claude receives it unchanged, with the current workflow

### Requirement: Change only what is asked
A change by Claude SHALL leave every step, link, setting and position it does not name as it is.

#### Scenario: Step added to a workflow
- **WHEN** Claude adds an approval before the end of a workflow edited by hand
- **THEN** the approval is between the last step and the end
- **AND** every other step has the same settings and links

### Requirement: Ask instead of guessing
Claude SHALL be able to answer with a question, without changing the workflow.

#### Scenario: Question about the workflow
- **WHEN** Claude answers with a question
- **THEN** the question is in the conversation and the workflow is unchanged

### Requirement: Never apply an invalid change
The system SHALL check a change before applying it. An invalid one MUST NOT touch the workflow, and Claude is told what is wrong.

#### Scenario: Link to nowhere
- **WHEN** Claude sends a link to a step that does not exist
- **THEN** nothing is applied and Claude is told which link is wrong

#### Scenario: Unknown setting
- **WHEN** Claude sends a step with an unknown kind or setting
- **THEN** nothing is applied and Claude is told which one

#### Scenario: Partly valid
- **WHEN** one of the three steps sent is invalid
- **THEN** none of the three is applied

### Requirement: Show what changed
The answer of Claude SHALL list the steps added, changed and removed, and lead to each of them. New steps appear one after another.

#### Scenario: List of changes
- **WHEN** Claude adds one step, changes one and removes one
- **THEN** the answer lists the three with what happened to each

#### Scenario: Go to a changed step
- **WHEN** the developer clicks an added step in the answer
- **THEN** the step is selected and entirely visible

#### Scenario: Step gone since
- **WHEN** an added step was deleted since
- **THEN** it is still listed and cannot be clicked

#### Scenario: Commands added
- **WHEN** Claude adds a check that runs `npm test`
- **THEN** the answer shows `npm test`

### Requirement: Undo a change by Claude
All the changes of one answer SHALL be undone at once, from the answer or with the undo of the editor.

#### Scenario: Undone from the answer
- **WHEN** Claude adds three steps and the developer uses Undo these changes
- **THEN** the workflow is exactly as before the answer

#### Scenario: Edited since
- **WHEN** the developer edited the workflow after the answer
- **THEN** Undo these changes is no longer offered
- **AND** the undo of the editor still goes back one change at a time

### Requirement: Conversation kept with the workflow
The conversation SHALL be saved with the workflow. Claude SHALL receive with a new message every earlier message that it does not have yet.

#### Scenario: Conversation continued
- **WHEN** the workflow is opened in a new session and the developer writes "make it shorter"
- **THEN** the earlier messages are shown and Claude receives them

#### Scenario: Each workflow its own
- **WHEN** another workflow is opened
- **THEN** the conversation of that one is shown

### Requirement: Talk about the selected step
When one step is selected, the message SHALL be about it, and the page says so.

#### Scenario: About a step
- **WHEN** the step "Build the feature" is selected and the developer writes
- **THEN** the page shows "About Build the feature" and Claude is told which step it is

#### Scenario: Nothing selected
- **WHEN** no step is selected
- **THEN** the message is about the whole workflow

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

### Requirement: The developer keeps the hand
The developer SHALL be able to edit while Claude prepares a change. A step edited or deleted since the message was sent MUST keep the developer's version.

#### Scenario: Edited meanwhile
- **WHEN** the developer renames a step while Claude prepares a change to the same step
- **THEN** the name given by the developer is kept
- **AND** the answer says that the step was left as it is

#### Scenario: Other steps
- **WHEN** the same change also adds a step
- **THEN** that step is added

#### Scenario: Another workflow open
- **WHEN** the developer opens another workflow before the change arrives
- **THEN** the change goes to the workflow it was asked for

### Requirement: Nothing but the workflow
While Claude answers in the editor, it SHALL be able to change the open workflow, and to create another one when asked. Nothing else.

#### Scenario: Project file
- **WHEN** Claude changes a file of the project while answering
- **THEN** the change is refused

#### Scenario: Another workflow or a run
- **WHEN** Claude changes another workflow or starts a run while answering
- **THEN** it is refused

### Requirement: Wait for the current step of a run
When a run is in progress, a message SHALL wait for the end of the current step or for its next pause, and then be handled by a separate agent. The page says that Claude will answer after the step.

#### Scenario: Sent during a run
- **WHEN** a run is on a step and the developer writes in the editor
- **THEN** the page says that Claude answers after this step

#### Scenario: Handled after the step
- **WHEN** the step ends
- **THEN** the message is answered
- **AND** the conversation of the run does not contain it, and the run goes on

#### Scenario: Run waiting for the developer
- **WHEN** the run waits for an answer and the developer writes in the editor
- **THEN** the message is answered without waiting for the run

### Requirement: No answer from Claude
When Claude does not listen or stops before answering, the page SHALL say so and keep the message to send again.

#### Scenario: Claude not listening
- **WHEN** the developer writes and Claude is not listening
- **THEN** the page says how to resume and the message is kept

#### Scenario: Interrupted before the answer
- **WHEN** Claude is interrupted before answering
- **THEN** the message can be sent again and the workflow is unchanged

### Requirement: Answers of Claude laid out
The page SHALL lay out the Markdown of the answers of Claude about a workflow, with the same rules as in a run.

#### Scenario: Answer in Markdown
- **WHEN** Claude answers about a workflow with a list and a word between backticks
- **THEN** the conversation shows a list and the word as code, without dashes or backticks

### Requirement: Workflow settings changed by Claude
Claude SHALL be able to read and change the settings of the workflow, so that a wish about every step is one change.

#### Scenario: Wish about every step
- **WHEN** the developer asks for Opus everywhere and Claude sets it for the workflow
- **THEN** the settings of the workflow show Opus
- **AND** one undo restores the previous model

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

### Requirement: Give again only what changed
Once Claude has answered a message about a workflow, the next message about it in the same session SHALL give the settings of only the steps that changed since, and leave out the conversation and the guide that Claude already has. A conversation that was cleared or brought back since MUST be given whole. The name, place and size of every step, the links, the groups and the settings of the workflow MUST always be given.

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

### Requirement: Clear the conversation
The developer SHALL be able to empty the whole conversation of the open workflow at once, without confirmation and without changing the workflow. It MUST be refused while a message waits for its answer.

#### Scenario: Cleared from the header
- **WHEN** a conversation has 4 messages and the developer clicks Clear the conversation
- **THEN** no message is shown, and the text and the suggestions of an empty conversation are
- **AND** a band above the message box says "4 messages cleared" and offers Undo
- **AND** the steps and links are unchanged

#### Scenario: Stays cleared
- **WHEN** a conversation is cleared, and the workflow is opened in a new session where the developer writes
- **THEN** only this new message is shown
- **AND** Claude receives no earlier message

#### Scenario: One workflow only
- **WHEN** the conversation of one of two workflows is cleared
- **THEN** the other one still has all its messages

#### Scenario: Nothing to clear
- **WHEN** the conversation is empty
- **THEN** there is no button to clear it

#### Scenario: Button while waiting
- **WHEN** Claude is working on a message
- **THEN** the button to clear the conversation cannot be clicked

#### Scenario: Clear refused while waiting
- **WHEN** a clear is asked while a message waits for its answer
- **THEN** it is refused with "Claude is still working on your last message." and the conversation is unchanged

#### Scenario: Cleared after a stop
- **WHEN** the developer stops Claude, then clears the conversation
- **THEN** neither the message, "You stopped Claude" nor Send again is shown

#### Scenario: Changes of a cleared answer
- **WHEN** Claude added a step and the conversation is cleared
- **THEN** Undo these changes is no longer shown
- **AND** the undo of the editor still removes the step

### Requirement: Bring a cleared conversation back
For 8 seconds after a clear, the panel SHALL offer Undo, which brings back every cleared message. Messages written since MUST be kept, after the older ones. When bringing back fails, Undo MUST be offered for 8 seconds more. A cleared conversation SHALL be erased once it is more than a day old, at the next start of the plugin.

#### Scenario: Brought back
- **WHEN** a conversation of 4 messages is cleared and the developer clicks Undo
- **THEN** the 4 messages are shown again in their order
- **AND** the band is gone

#### Scenario: Written before Undo
- **WHEN** the developer clears, writes a new message, then clicks Undo
- **THEN** the old messages are shown before the new one

#### Scenario: Cleared again
- **WHEN** the developer clears, sends a message, gets an answer, then clears again within 8 seconds
- **THEN** the band stays after the message, then counts only the messages of the second clear, for 8 seconds more

#### Scenario: Undo not received
- **WHEN** the developer clicks Undo and the server cannot be reached
- **THEN** the band still offers Undo, for 8 seconds more

#### Scenario: Brought back while Claude works
- **WHEN** the developer clears, writes, and brings the messages back before the answer
- **THEN** the old messages are shown before the one that waits
- **AND** with the next message Claude receives them all

#### Scenario: Offer over
- **WHEN** 8 seconds pass after a clear
- **THEN** the band is gone and the conversation stays empty

#### Scenario: Panel closed and opened
- **WHEN** the developer clears, then closes and opens the panel within 8 seconds
- **THEN** the band still offers Undo

#### Scenario: Workflow left
- **WHEN** the developer clears, opens another workflow, then comes back
- **THEN** neither workflow shows the band

#### Scenario: Erased after a day
- **WHEN** a conversation was cleared more than a day ago and the plugin starts
- **THEN** bringing it back changes nothing

### Requirement: Claude starts over after a clear
With the first message after a clear, a session that had received messages of this workflow SHALL be told to disregard them, even if it has since forgotten what it received. Claude MUST receive every message of the conversation that replaced them or brought them back.

#### Scenario: First message after a clear
- **WHEN** Claude answered a message, the conversation is cleared and the developer writes again
- **THEN** Claude receives no earlier message and is told to disregard those it had about this workflow

#### Scenario: Told once
- **WHEN** Claude answers that message and the developer writes once more
- **THEN** Claude is not told again

#### Scenario: Cleared after an unanswered message
- **WHEN** Claude was stopped on the first message about a workflow, the conversation is cleared and the developer writes
- **THEN** Claude is told to disregard the earlier messages

#### Scenario: Brought back before writing
- **WHEN** the developer clears, clicks Undo, then writes
- **THEN** Claude is not told to disregard anything

#### Scenario: Brought back after writing
- **WHEN** the developer clears, writes, gets an answer, clicks Undo, then writes again
- **THEN** Claude receives the old messages and the ones written since the clear

#### Scenario: Cleared by another session
- **WHEN** a session answered about a workflow, another session clears it and exchanges a message and its answer, and the developer writes in the first one
- **THEN** the first session receives that message and that answer
- **AND** it is told to disregard the earlier messages

#### Scenario: Cleared, then memory lost
- **WHEN** the conversation is cleared, the session is compacted and the developer writes
- **THEN** Claude is told to disregard the earlier messages

#### Scenario: Cleared before a separate agent answers
- **WHEN** the conversation is cleared, a separate agent answers a message during a run, and the developer writes after the run
- **THEN** the session receives that message and that answer
- **AND** it is told to disregard the earlier messages
