# navigation Specification

## Purpose

Gives the developer one place to start a request and see where every run is, and lets them move between screens without losing anything.

## Requirements

### Requirement: Start a request from home
The home page SHALL take a request in the developer's words and a workflow, and start a run with them.

#### Scenario: Request started
- **WHEN** the developer writes a request, chooses a workflow and starts
- **THEN** a run of that workflow begins with exactly the text written
- **AND** the page shows that run

#### Scenario: Empty request
- **WHEN** the request is empty
- **THEN** it cannot be started

#### Scenario: Any language
- **WHEN** the request is written in French with accents and several lines
- **THEN** Claude receives it unchanged

### Requirement: Workflow already chosen
The home page SHALL choose the workflow last used in the folder, and let the developer change it.

#### Scenario: Last used
- **WHEN** "Bug fix" was the last workflow used in the folder
- **THEN** "Bug fix" is chosen when the home page opens

#### Scenario: Used in another folder
- **WHEN** another workflow was used since in another folder
- **THEN** "Bug fix" is still chosen in this one

### Requirement: Say why a run cannot start
When the chosen workflow cannot be run, the home page SHALL say why and lead to what to fix.

#### Scenario: Incomplete workflow
- **WHEN** the chosen workflow has two problems
- **THEN** the run cannot be started and the page leads to the two problems in the editor

#### Scenario: No workflow at all
- **WHEN** there is no workflow
- **THEN** the page offers to create one or to import one

### Requirement: Every run on a line
The home page SHALL show each run as a line with the steps done, the current one and the next ones, those waiting for the developer first.

#### Scenario: Run in progress
- **WHEN** a run is on its third step
- **THEN** its line shows two steps done, the third as current, and what comes next

#### Scenario: Next steps not known yet
- **WHEN** the current step is an intersection with three paths
- **THEN** the line says that three paths are possible

#### Scenario: Order of the lines
- **WHEN** one run waits for the developer and a newer one is in progress
- **THEN** the one that waits is first

#### Scenario: Line opened
- **WHEN** the developer clicks the line
- **THEN** the run opens

### Requirement: Runs by state in the sidebar
The sidebar SHALL group runs as waiting for the developer, in progress, waiting for their turn, paused and finished.

#### Scenario: Changes group
- **WHEN** a run in progress asks something
- **THEN** it moves to the runs waiting for the developer without a reload

#### Scenario: Empty group
- **WHEN** no run is paused
- **THEN** the group of paused runs is not shown

### Requirement: Which runs are shown
The page SHALL show the runs of its session, the paused or finished runs of the same folder from any session, and the finished runs of the other worktrees of the same repository. A paused run MUST only be shown in its own folder, since resuming it elsewhere would change other files. A run of another folder SHALL be shown with the name of this folder.

#### Scenario: Finished in another session
- **WHEN** a run of the same folder was finished in another session
- **THEN** it is shown among the finished runs

#### Scenario: In progress in another session
- **WHEN** a run of the same folder is in progress in another session
- **THEN** it is not shown

#### Scenario: Another folder's runs
- **WHEN** a run was finished in another folder
- **THEN** it is not shown

#### Scenario: Finished in another worktree
- **WHEN** a run was finished in a repository and the page is opened from one of its worktrees, or the other way around
- **THEN** it is shown among the finished runs with the name of its folder, and can be opened with its files and what Claude did in it
- **AND** once deleted from there, it is no longer shown in its own folder either

#### Scenario: Paused in another worktree
- **WHEN** a run is paused in another worktree of the same repository
- **THEN** it can be neither seen, resumed nor deleted from there

#### Scenario: Worktree removed
- **WHEN** the worktree of a finished run is removed
- **THEN** the run is no longer shown in the other folders of the repository

### Requirement: Search in the sidebar
The sidebar SHALL find runs by their request and workflows by their name, whatever the case and the accents.

#### Scenario: Found in the sidebar
- **WHEN** a run was started with "Créer un export" and the developer searches for "creer"
- **THEN** the run is shown

#### Scenario: Nothing found
- **WHEN** nothing matches
- **THEN** the sidebar says so

### Requirement: Fold and resize the sidebar
The sidebar SHALL fold to its icons and be resizable, with the mouse or the keyboard.

#### Scenario: Folded sidebar
- **WHEN** the developer folds the sidebar
- **THEN** only its icons remain and the page takes the space

#### Scenario: Resized
- **WHEN** the developer drags the edge of the sidebar
- **THEN** its width follows

### Requirement: An address for each screen
Each screen SHALL have its own address, so that the browser can go back, go forward, reload and open it directly.

#### Scenario: Back
- **WHEN** the developer opens a run from home and uses Back
- **THEN** home is shown

#### Scenario: Screen reloaded
- **WHEN** the developer reloads the editor of a workflow
- **THEN** the same workflow is open in the editor

#### Scenario: Address of something deleted
- **WHEN** the address of a deleted run is opened
- **THEN** the page says that the run no longer exists and leads home

### Requirement: Clicks answer at once
A click that opens a screen SHALL show a response within 100 ms, even when the screen takes longer to prepare, on the reference machine.

#### Scenario: Large workflow opened
- **WHEN** the developer opens a workflow of 105 steps from the sidebar
- **THEN** its entry is shown as chosen within 100 ms

### Requirement: Light and dark
The page SHALL follow the theme of the system until the developer chooses one.

#### Scenario: Theme of the system
- **WHEN** the system is in dark mode and nothing was chosen
- **THEN** the page is dark

#### Scenario: Theme chosen
- **WHEN** the developer chooses light and starts a new session
- **THEN** the page is light

### Requirement: Keep how the page is arranged
The theme, the width of the panels and the folded sidebar SHALL be kept from one session to the next. Saving them MUST NOT bring back an earlier value on screen.

#### Scenario: Widths kept
- **WHEN** the developer widens a panel and starts a new session
- **THEN** the panel has the same width

#### Scenario: Panel resized while it is saved
- **WHEN** a width was sent to the server and the page has not received the saved version yet
- **THEN** the panel keeps its new width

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

### Requirement: Usable by everyone
Every screen SHALL be usable with the keyboard alone and by a screen reader, in both themes and from 720 pixels wide, following WCAG 2.2 level AA.

#### Scenario: Automatic check of every screen
- **WHEN** each screen is checked in both themes, at 1440 and 720 pixels wide
- **THEN** no accessibility error is found and nothing goes past the width of the screen

#### Scenario: Focus always visible
- **WHEN** the developer goes through each screen with the Tab key
- **THEN** the element that has the focus is always visible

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
