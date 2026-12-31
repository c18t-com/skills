# workflow-assistant Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
