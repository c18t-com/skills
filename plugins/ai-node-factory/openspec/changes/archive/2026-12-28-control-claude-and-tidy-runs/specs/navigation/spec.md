# Spec Delta

## ADDED Requirements

### Requirement: Delete a finished run from a list
The sidebar and home SHALL delete a finished or stopped run from its line, without opening it, and offer to undo for at least 5 seconds.

#### Scenario: Deleted from the sidebar
- **WHEN** the developer uses the bin on the line of a finished run in the sidebar
- **THEN** the run leaves the sidebar and home, an Undo action is shown and the screen stays the same

#### Scenario: Deleted from home
- **WHEN** the developer uses the bin on the line of a finished run on home, then Undo
- **THEN** the run leaves the list, then is back with everything it had

#### Scenario: Open run deleted from the sidebar
- **WHEN** the run deleted from the sidebar is the one on screen
- **THEN** home is shown

#### Scenario: Run that is not over
- **WHEN** a run is in progress, waiting or paused
- **THEN** its line has no bin

#### Scenario: Bin with the keyboard
- **WHEN** the developer goes through the sidebar with the Tab key
- **THEN** the bin of a finished run is visible while it has the focus, and Enter deletes the run

### Requirement: Delete all finished runs
The sidebar SHALL delete every finished or stopped run that it lists at once, after a confirmation that says how many, and offer to undo for all of them. It MUST NOT change any file of the project.

#### Scenario: All deleted
- **WHEN** 12 runs are finished, one is paused, and the developer uses Delete all and confirms
- **THEN** the confirmation said 12, the 12 runs are gone and the paused one is still there

#### Scenario: Not confirmed
- **WHEN** the developer chooses to keep them
- **THEN** no run is deleted

#### Scenario: All restored
- **WHEN** the developer clicks Undo
- **THEN** the 12 runs are back with everything they had

#### Scenario: Run finished meanwhile
- **WHEN** another run finishes while the confirmation is open, and the developer confirms
- **THEN** this run is kept

#### Scenario: During a search
- **WHEN** the sidebar shows the results of a search
- **THEN** Delete all is not offered

## MODIFIED Requirements

### Requirement: Keep a request not started yet
A request that was written and not started SHALL be kept when the screen changes or reloads. Saving it MUST NOT change what is in the box.

#### Scenario: Draft kept
- **WHEN** the developer writes a request, opens a workflow and comes back home
- **THEN** the request is still there

#### Scenario: Draft started
- **WHEN** the request is started
- **THEN** the box is empty the next time home is opened

#### Scenario: Typing while the request is saved
- **WHEN** the developer types "Add an export", stops until it is being saved, then types " button" before the page has received the saved version
- **THEN** the box never shows less than what was typed, and ends with "Add an export button"
- **AND** the request kept is "Add an export button"

### Requirement: Keep how the page is arranged
The theme, the width of the panels and the folded sidebar SHALL be kept from one session to the next. Saving them MUST NOT bring back an earlier value on screen.

#### Scenario: Widths kept
- **WHEN** the developer widens a panel and starts a new session
- **THEN** the panel has the same width

#### Scenario: Panel resized while it is saved
- **WHEN** a width was sent to the server and the page has not received the saved version yet
- **THEN** the panel keeps its new width
