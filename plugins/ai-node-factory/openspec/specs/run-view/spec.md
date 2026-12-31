# run-view Specification

## Purpose

Shows a run as it happens: what is said, where Claude is on the map, what each step did, and the files written for the developer.

## Requirements

### Requirement: Conversation of a run
The page SHALL show the run as one thread by step, with what Claude says, the answers of the developer, the time, and how many files and commands each step used.

#### Scenario: Step in the thread
- **WHEN** Claude begins a step and says something
- **THEN** the step is added to the thread with its time, followed by what Claude says

#### Scenario: Step done again
- **WHEN** a run comes back to a step it has already done
- **THEN** the step appears a second time, after the later ones

#### Scenario: Reading older messages
- **WHEN** the developer has scrolled up and Claude says something
- **THEN** the thread does not move
- **AND** the page shows that there is something new below

### Requirement: State of each step on the map
The map SHALL show each step as to do, in progress, waiting for the developer, done or not taken, and the path followed so far.

#### Scenario: Moves on
- **WHEN** a step ends and the next one begins
- **THEN** the first is shown as done, the link between them as followed, and the second as in progress

#### Scenario: Path not taken
- **WHEN** an intersection leads to one of its two paths and the run ends
- **THEN** the steps of the other path are shown as not taken

#### Scenario: Live
- **WHEN** Claude begins a step
- **THEN** the map shows it within one second without reloading the page

### Requirement: What Claude is doing
Beside the step in progress, the map SHALL show the current action of Claude and its target.

#### Scenario: Editing a file
- **WHEN** Claude edits `src/cart.ts`
- **THEN** the map shows an edit of `src/cart.ts` beside the step

#### Scenario: Running a command
- **WHEN** Claude runs `npm test`
- **THEN** the map shows that `npm test` is running

### Requirement: Follow Claude
The map SHALL keep the step in progress in view until the developer moves it, and follow again on request.

#### Scenario: Following
- **WHEN** the step in progress changes and the developer has not moved the map
- **THEN** the map moves to the new step

#### Scenario: Moved by the developer
- **WHEN** the developer moves the map and the step changes
- **THEN** the map does not move

#### Scenario: Follow again
- **WHEN** the developer uses Follow Claude
- **THEN** the map moves to the step in progress and follows again

### Requirement: History of a step
Each step SHALL unfold in the thread on what Claude did there, in order: files read and edited with lines added and removed, and commands with their outcome. A click on a step of the map SHALL unfold it in the thread and bring it into view, even when the run has not reached it. A command that was stopped before its end MUST NOT be shown as in progress nor as failed. Ending a run does not stop a command that Claude has begun: it SHALL be followed until its own end.

#### Scenario: History opened
- **WHEN** a step edited a file, adding 12 lines and removing 3, and ran a command that failed
- **THEN** once unfolded, it shows the file with +12 and -3, then the command as failed

#### Scenario: Opened from the map
- **WHEN** the developer clicks a step on the map
- **THEN** this step is unfolded and visible in the thread
- **AND** the map is still visible

#### Scenario: Several visits
- **WHEN** a step was done twice and the developer clicks it on the map
- **THEN** both visits are unfolded in the thread, each with its own actions

#### Scenario: Nothing done
- **WHEN** the developer clicks on the map a step that the run has not reached
- **THEN** it appears at the end of the thread with its settings, and says that Claude did nothing there yet

#### Scenario: Step that waits
- **WHEN** the developer clicks on the map a step that waits for an answer
- **THEN** it is unfolded, and the request is visible and can be answered at once

#### Scenario: Step whose run waits
- **WHEN** a step waits for a run that it started, this run asks something, and the developer clicks the step on the map
- **THEN** the step is unfolded and visible, and a second click folds it

#### Scenario: Folded in the thread
- **WHEN** the developer unfolds a step from the map, folds it by its name in the thread, then clicks it on the map again
- **THEN** the step is unfolded at the first click

#### Scenario: Step found
- **WHEN** the developer picks a step with Find a step
- **THEN** the map goes to this step, and it is unfolded in the thread

#### Scenario: Unfolded step reloaded
- **WHEN** the page is reloaded while a step is unfolded
- **THEN** the step is still unfolded

#### Scenario: Command interrupted by the end of the run
- **WHEN** the developer ends the run while a command of a check is running
- **THEN** the history shows this command as "Interrupted"

#### Scenario: Command of Claude interrupted
- **WHEN** Claude is interrupted in the terminal, or ends its turn, while its command has not ended
- **THEN** the history shows this command as "Interrupted", even once the run goes on

#### Scenario: Command that outlives the run
- **WHEN** the developer ends the run while Claude is running a command, which then ends
- **THEN** the history shows this command as in progress, then as done
- **AND** it is counted in the figures

#### Scenario: Command interrupted by a pause
- **WHEN** the developer pauses the run while a command of a check is running
- **THEN** the history shows this command as "Interrupted"

### Requirement: Files written for the developer
A file written for the developer SHALL be readable in the page: Markdown laid out, web pages rendered, other files as text.

#### Scenario: Markdown
- **WHEN** the developer opens a Markdown file
- **THEN** it is shown with its titles, lists and tables

#### Scenario: Web page
- **WHEN** the developer opens an HTML file
- **THEN** it is shown as a page

#### Scenario: Back to the map
- **WHEN** the developer closes the file
- **THEN** the map is shown where it was

#### Scenario: File deleted since
- **WHEN** the file was deleted from the project
- **THEN** its last version is still readable and the page says that the file is gone

### Requirement: Files cannot act on the app
A file shown in the page SHALL NOT be able to read the app, answer a request, or send anything to the system.

#### Scenario: Hostile web page
- **WHEN** an HTML file contains a script that tries to approve a waiting request and to read the page
- **THEN** the request still waits and the script reads nothing

#### Scenario: Script in Markdown
- **WHEN** a Markdown file contains a script
- **THEN** the script does not run

### Requirement: Versions of a file
Each version of a file written during a run SHALL be kept, and what is new since the previous one highlighted.

#### Scenario: New version
- **WHEN** Claude writes a second version of a file
- **THEN** the second one is shown with what is new highlighted

#### Scenario: Previous version
- **WHEN** the developer goes back to the first version
- **THEN** the first one is shown as it was

### Requirement: Ask for a change to a file
The developer SHALL be able to ask for a change from the file itself. Claude changes that file only, then goes back to where the run was.

#### Scenario: Step in progress
- **WHEN** the developer asks for a change to a file of the step in progress
- **THEN** Claude receives the request with the name of the file
- **AND** the new version appears in the page

#### Scenario: Step already done
- **WHEN** the step that wrote the file is done and the developer asks for a change
- **THEN** Claude may change that file only
- **AND** the run is on the same step as before once it is done

#### Scenario: Run finished
- **WHEN** the run is finished
- **THEN** asking for a change is not offered

### Requirement: Runs started by a run
A step that starts another workflow SHALL lead to its run, and that run MUST lead back.

#### Scenario: Open the other run
- **WHEN** the developer opens the run started by a step
- **THEN** its conversation and map are shown, with a link back to the first run

#### Scenario: Request in the other run
- **WHEN** the other run waits for the developer
- **THEN** the step that started it is shown as waiting too

### Requirement: Finished run
A finished run SHALL keep its report, conversation, map, histories and files.

#### Scenario: Opened after a restart
- **WHEN** a finished run is opened from a new session in the same folder
- **THEN** all of them are shown as when it ended

#### Scenario: Stopped by the developer
- **WHEN** the developer ended the run early
- **THEN** it is shown as stopped, with the step where it was

### Requirement: Delete a run
The system SHALL delete a run that is not in progress at once, and offer to undo for at least 5 seconds. It MUST NOT delete or change any file of the project.

#### Scenario: Finished run deleted
- **WHEN** the developer deletes a finished run
- **THEN** it disappears at once and an Undo action is shown

#### Scenario: Deletion undone
- **WHEN** the developer clicks Undo
- **THEN** the run is back with everything it had

#### Scenario: Run in progress
- **WHEN** the developer deletes a run in progress
- **THEN** the page asks to confirm that the run will be ended
- **AND** nothing happens until it is confirmed

#### Scenario: Files of the project
- **WHEN** a run that wrote files in the project is deleted
- **THEN** these files are unchanged

### Requirement: Same screen after reloading
The page SHALL show the same run after a reload, at any moment of the run.

#### Scenario: Reloaded during a step
- **WHEN** the page is reloaded while Claude works
- **THEN** the thread, the map, the current action and the open file are the same

#### Scenario: Link with the system cut
- **WHEN** the page loses its link with the system and finds it again
- **THEN** the page says so meanwhile, then shows what happened without a reload

### Requirement: Run on a small screen
On a screen narrower than 1024 pixels, the conversation and the map SHALL both be reachable without anything going past the width of the screen.

#### Scenario: Narrow screen
- **WHEN** a run is opened on a screen 720 pixels wide
- **THEN** the conversation and the map are both visible

### Requirement: Stay smooth on long runs
On a workflow of 105 steps with 500 actions, the page SHALL answer every click within 100 ms and spend at most 16 ms of work per frame while the map moves, on the reference machine.

#### Scenario: New action on a long run
- **WHEN** Claude does one more action in a run with 500 actions
- **THEN** the work to show it is within the limit

#### Scenario: Map moved on a long run
- **WHEN** the map is moved in that run
- **THEN** the median work per frame is within the limit

### Requirement: Texts of Claude laid out
In a run, the page SHALL lay out the Markdown of what Claude says, asks and reports, and keep its line breaks. What the developer writes MUST be shown exactly as written. HTML in a text of Claude MUST NOT run, and its images MUST NOT be loaded. Claude SHALL be told to write these texts in Markdown.

#### Scenario: Message in Markdown
- **WHEN** the result that Claude gives for a step contains a list, a word in bold and a word between backticks
- **THEN** the thread shows a list, the word in bold and the other one as code, without dashes, asterisks or backticks

#### Scenario: Question in Markdown
- **WHEN** Claude asks a question that contains a word between backticks
- **THEN** the request shows this word as code, without backticks

#### Scenario: Report in Markdown
- **WHEN** a run ends with a report that contains a list
- **THEN** the report shows a list

#### Scenario: Line breaks kept
- **WHEN** Claude says two sentences on two lines, without an empty line between them
- **THEN** they are shown on two lines

#### Scenario: Words of the developer
- **WHEN** the developer writes `**now**` in the message box
- **THEN** the thread shows `**now**` with its asterisks

#### Scenario: Script and image in a message
- **WHEN** a text of Claude contains a script and an image from another site
- **THEN** the script does not run and the image is not requested

#### Scenario: Claude writes in Markdown
- **WHEN** Claude Code reads the tools that ask, say, give a result or answer about a workflow
- **THEN** each of them tells Claude to write for the developer in Markdown

### Requirement: Answered command in one line
Once answered, a request for a command SHALL take one line in the thread, with why Claude needed it and the answer, and give access to the exact command.

#### Scenario: Command accepted
- **WHEN** the developer accepts a command of 600 characters
- **THEN** the thread shows on one line why Claude needed it and that it was accepted
- **AND** the command is not visible

#### Scenario: Accepted command opened
- **WHEN** the developer opens this line
- **THEN** the exact command is shown

#### Scenario: Command refused
- **WHEN** the developer refuses a command
- **THEN** its line says that it was refused

#### Scenario: Said what to do instead
- **WHEN** the developer writes what to do instead of a command
- **THEN** its line says that it was not run
- **AND** the message of the developer is visible below it

### Requirement: File shown by Claude
During a run, Claude SHALL be able to show any file of the project, without any setting in the workflow. The file is then kept, versioned and open to requests for changes like a file that a step has to write. A file outside the project or larger than 10 MB MUST be refused, with the reason given to Claude.

#### Scenario: File shown during a step
- **WHEN** Claude shows `report.html` at a step that has no file to write
- **THEN** a card for `report.html` appears in the thread, at this step
- **AND** clicking it opens the file in place of the map

#### Scenario: Shown file changed
- **WHEN** Claude shows `report.md`, then changes it at a later step
- **THEN** the file has two versions, and what is new is highlighted

#### Scenario: Change asked on a shown file
- **WHEN** the developer asks for a change from a file that Claude showed
- **THEN** Claude receives the request with the name of the file

#### Scenario: Claude knows how to show a file
- **WHEN** Claude receives a step
- **THEN** its instructions say how to show a file to the developer

#### Scenario: File outside the project
- **WHEN** Claude shows a file outside the project, directly or through a link
- **THEN** it is refused and nothing appears in the page

#### Scenario: File missing or too large
- **WHEN** Claude shows a file that does not exist, or one larger than 10 MB
- **THEN** it is refused, with the reason

### Requirement: Passage from one step to the next
When a run moves on, the map SHALL show a wave that leaves the step done, runs through the link taken and spreads around the step reached, in the color of its state. The wave MUST last at most 3 seconds and MUST NOT delay the state of the steps or any action of the developer.

#### Scenario: Wave to the next step
- **WHEN** a step ends and the next one begins
- **THEN** a wave crosses the step left, the link between them and the step reached, and no other step or link
- **AND** it is gone 3 seconds later

#### Scenario: States shown at once
- **WHEN** the wave has just left a step
- **THEN** the step left already says that it is done, and the step reached that Claude is working

#### Scenario: Wave to a step that waits
- **WHEN** the run reaches a step that waits for the developer
- **THEN** the wave around this step has the color of what waits for the developer

#### Scenario: Wave back to an earlier step
- **WHEN** a failed check leads back, for the second time, to a step already done
- **THEN** the wave runs through the link that leads back

#### Scenario: Wave to a folded group
- **WHEN** the run goes from a step to another one inside a folded group
- **THEN** the wave runs through the link to the group and spreads around the group

#### Scenario: No wave on opening
- **WHEN** a run that has already passed several steps is opened or reloaded
- **THEN** the map shows the path followed without any wave

#### Scenario: Several steps at once
- **WHEN** the page finds its link with the system again after the run passed two steps
- **THEN** only the last passage is shown by a wave

#### Scenario: Reduced motion
- **WHEN** the system of the developer asks for reduced motion and the run moves on
- **THEN** the states and the link change without any wave

#### Scenario: Wave on a long run
- **WHEN** the run moves on in a workflow of 105 steps, on the reference machine
- **THEN** the median work per frame during the wave is at most 16 ms

### Requirement: Settings of a step in a run
An unfolded step SHALL give access to its settings as the run uses them, those it takes from the workflow included. They MUST NOT be editable there.

#### Scenario: Settings read
- **WHEN** the developer opens the settings of a Claude step that has instructions and conditions and takes its model from the workflow
- **THEN** the instructions, the conditions and the model of the workflow are shown
- **AND** none of them can be changed

#### Scenario: Workflow changed since
- **WHEN** the instructions of the step were changed in the workflow after the run started
- **THEN** the run still shows the instructions it started with

#### Scenario: Every kind of step
- **WHEN** the developer opens the settings of an intersection, a check, an approval, a step that runs a workflow, a start or an end
- **THEN** what was set for this kind of step is shown

#### Scenario: Settings without effect
- **WHEN** a step runs any command and still lists allowed commands, or an intersection always asks and still has a path for when nothing fits
- **THEN** these settings are not shown, as in the editor

### Requirement: File read by Claude
A file of the project that Claude read SHALL open in place of the map, as it is now, with its line numbers and its syntax highlighted. It is read again after each edit of this file and each command of Claude. A text of more than 100,000 characters is shown without highlighting. A file outside the project MUST NOT be readable from the page.

#### Scenario: File opened
- **WHEN** Claude read `src/cart.ts` and the developer clicks it in the thread
- **THEN** its current content is shown with line numbers and highlighted syntax

#### Scenario: From one file to another
- **WHEN** a file or a diff is open and the developer clicks another one in the thread
- **THEN** the first one stays visible until the second one is ready to be shown, highlighted
- **AND** the view does not close, empty or play its opening again

#### Scenario: Next file from its start
- **WHEN** the developer has scrolled a long file and opens another one
- **THEN** the second one is shown from its first line

#### Scenario: Open file changed
- **WHEN** a file that Claude read is open, and Claude edits it or runs a command that changes it
- **THEN** its new content is shown

#### Scenario: Long file opened
- **WHEN** the developer opens a file of almost 1 MB
- **THEN** the page does not freeze for longer than a click may take, and the last line can be reached

#### Scenario: Image read
- **WHEN** Claude read an image of the project, up to 10 MB, and the developer clicks it
- **THEN** the image is shown

#### Scenario: File that cannot be read
- **WHEN** a file is open and the developer opens another one that the server refuses to read
- **THEN** the page names the second one and says that it could not be read

#### Scenario: Read file deleted since
- **WHEN** the file is no longer in the project
- **THEN** the page says so

#### Scenario: Read outside the project
- **WHEN** Claude read a file outside the project, directly or through a link
- **THEN** the thread lists it without a way to open it
- **AND** the server refuses to give its content

#### Scenario: File that cannot be shown
- **WHEN** the file is larger than 1 MB, or is neither text nor an image
- **THEN** the page says why it is not shown

#### Scenario: Read file that contains a script
- **WHEN** Claude read an HTML file that contains a script
- **THEN** its source is shown and the script does not run

#### Scenario: Open file reloaded
- **WHEN** the page is reloaded while a file or a diff is open
- **THEN** the same one is open

### Requirement: Diff of an edit
An edit SHALL open as a diff in place of the map: lines removed and added, their numbers, the unchanged lines around, and the syntax highlighted. It shows what this edit changed, even when the file has changed since.

#### Scenario: Edit opened
- **WHEN** Claude replaced a line of `src/cart.ts` and the developer clicks this edit
- **THEN** the old line is shown as removed and the new one as added, with their numbers and the lines around

#### Scenario: Edited twice
- **WHEN** Claude edited the same file twice
- **THEN** each edit opens on its own changes only

#### Scenario: New file
- **WHEN** Claude created a file
- **THEN** all its lines are shown as added

#### Scenario: Changes not kept
- **WHEN** the developer opens an edit in progress, or one of a run made before changes were kept
- **THEN** the file is shown as it is now

#### Scenario: File not written yet
- **WHEN** the developer opens the creation of a file that is still in progress
- **THEN** the page says that the file has not been written

#### Scenario: Changes too large
- **WHEN** an edit changed more than 1 MB
- **THEN** the page says that its changes are too large to be shown

### Requirement: Output of a command
A command SHALL unfold in the thread on its exact text and the end of its output, up to 20 KB, once it is over. This applies to the commands of Claude and to those of a check.

#### Scenario: Failed command opened
- **WHEN** Claude ran a command that failed and the developer opens it
- **THEN** its exact text and its output are shown, errors included

#### Scenario: Command of a check
- **WHEN** a check ran a command and the developer opens it
- **THEN** its output is shown

#### Scenario: Long output
- **WHEN** a command wrote more than 20 KB
- **THEN** the end of its output is shown, with a mark where it was cut

#### Scenario: Output longer than what Claude receives
- **WHEN** a command that succeeded wrote so much that Claude Code gives only the start of its output and the name of a file with the whole of it
- **THEN** the real end of the output is shown

#### Scenario: Long output of a command that failed
- **WHEN** a command failed and Claude Code cut its output
- **THEN** what it gave is shown, with a line that says that the end may be missing

#### Scenario: Command in the background
- **WHEN** Claude runs a command in the background
- **THEN** the page says that it went on in the background and that what it wrote there is not kept

#### Scenario: No output
- **WHEN** the command wrote nothing, is still running, or belongs to a run made before outputs were kept
- **THEN** the page says which of the three it is

### Requirement: Open the current action
The current action, shown beside its step on the map and under its name in the thread, SHALL open like any other action.

#### Scenario: Current file opened
- **WHEN** Claude edits `src/cart.ts` and the developer clicks it beside the step
- **THEN** `src/cart.ts` opens in place of the map

#### Scenario: Current command opened
- **WHEN** Claude runs `npm test` and the developer clicks it beside the step
- **THEN** the step is unfolded in the thread, with this command open

#### Scenario: Current command opened in the thread
- **WHEN** Claude runs `npm test`, its step is folded, and the developer clicks this command in the thread
- **THEN** the step is unfolded in the thread, with this command open

### Requirement: Stop a run
A run that is not over SHALL show a button named "Stop" next to the one that pauses it. It ends the run at once and for good.

#### Scenario: Run stopped
- **WHEN** the developer clicks Stop while Claude works
- **THEN** the run is shown as stopped, and Claude's next command or file change for it is refused
- **AND** the run can no longer be resumed

#### Scenario: Paused run stopped
- **WHEN** a run is paused or waits for its turn
- **THEN** Stop is there and ends it

#### Scenario: Another run in progress
- **WHEN** the developer stops a paused run while Claude works on another one
- **THEN** Claude goes on with the other one

#### Scenario: Stopped while Claude asks
- **WHEN** Claude waits for the answer to a question or to a command to accept, and the developer stops or deletes the run
- **THEN** Claude no longer waits, and is told that the run is stopped

#### Scenario: Run already over
- **WHEN** a run is finished or stopped
- **THEN** neither Pause, Stop nor the No limits switch is shown

#### Scenario: Stop in a narrow window
- **WHEN** the window is 720 pixels wide
- **THEN** the button is still there, named "Stop", and nothing goes past the width of the screen

### Requirement: Copy what Claude wrote
In a run, each text of Claude, the report, the output of a command and an open text file SHALL be copied in one click, exactly as received by the page. The page MUST say whether it was copied.

#### Scenario: Message copied
- **WHEN** the developer copies a message of Claude that contains a list and a word in bold
- **THEN** the clipboard has its Markdown, dashes and asterisks included
- **AND** the button says "Copied"

#### Scenario: Report copied
- **WHEN** the developer copies the report of a finished run
- **THEN** the clipboard has its Markdown

#### Scenario: Output copied
- **WHEN** the developer opens a command and copies its output
- **THEN** the clipboard has the output shown, without the command

#### Scenario: Open file copied
- **WHEN** the developer copies an open Markdown file, web page or source file
- **THEN** the clipboard has the source of the version shown

#### Scenario: Nothing to copy
- **WHEN** an image or a diff is open, or a command wrote nothing
- **THEN** no copy button is shown

#### Scenario: Copied with the keyboard
- **WHEN** the developer reaches the button of a message with the Tab key and presses Enter
- **THEN** the button is visible while it has the focus and the message is copied

#### Scenario: Copy refused by the browser
- **WHEN** the browser refuses access to the clipboard
- **THEN** the page says that it could not be copied

### Requirement: Sub-agents at work on the map
While sub-agents of a run work, the map SHALL show each one as a small node linked to the right of the current step, or of the folded group that holds it, with its name and what it does. It SHALL stay until the agent ends, is stopped or fails, also while the step waits. The name is the description given at its launch, or else its type.

#### Scenario: Sub-agents shown
- **WHEN** Claude launches the sub-agents "Find bugs" and "Check tests", which edit `src/cart.ts` and run `npm test`
- **THEN** the map shows beside the step a node "Find bugs" with `cart.ts` and a node "Check tests" with `npm test`
- **AND** the step, its links and the next steps have not moved

#### Scenario: Sub-agent without description
- **WHEN** a sub-agent of type `Explore` starts without a description
- **THEN** its node is named "Explore"

#### Scenario: Sub-agent between two actions
- **WHEN** a sub-agent has done nothing yet, or its command or edit has ended
- **THEN** its node shows "Thinking"

#### Scenario: Sub-agent reading
- **WHEN** the last action of a sub-agent is the reading of `src/price.ts`
- **THEN** its node shows a reading of `price.ts`

#### Scenario: Sub-agent finished
- **WHEN** one of two sub-agents ends
- **THEN** its node leaves the map and the other one stays

#### Scenario: Sub-agent told to go on
- **WHEN** a sub-agent is about to stop and is told to go on with its step
- **THEN** its node stays

#### Scenario: More than three sub-agents
- **WHEN** six sub-agents work at once
- **THEN** the map shows the three that started first, then "+3 agents"

#### Scenario: Sub-agent of a sub-agent
- **WHEN** a sub-agent launches another one
- **THEN** both have their node

#### Scenario: Step with its own agent
- **WHEN** a step with its own model is done by a separate agent
- **THEN** this agent has its node

#### Scenario: Run moves to the next step
- **WHEN** the run comes to the next step while a sub-agent still works
- **THEN** its node is beside the new current step
- **AND** its line stays in the history of the step that launched it

#### Scenario: Step waits while a sub-agent works
- **WHEN** the step asks the developer something while a sub-agent works
- **THEN** its node stays

#### Scenario: Sub-agents of a folded group
- **WHEN** a sub-agent works for a step inside a folded group
- **THEN** its node is beside the group

#### Scenario: Run started without waiting
- **WHEN** a step starts a run without waiting for it
- **THEN** the agent that follows that run has no node and no line in the first run

#### Scenario: Step agent of a run started without waiting
- **WHEN** a separate agent does a step of a run started without waiting
- **THEN** its node and its line are in that run, and not in the first run

#### Scenario: Sub-agent stopped without reporting it
- **WHEN** a sub-agent is stopped by Claude or by the developer, fails, or runs out of turns in the foreground
- **THEN** its node leaves the map, once the turn of Claude under way is over when the developer stops it in the list of tasks
- **AND** its line shows "Interrupted"

#### Scenario: Sub-agent launched during a pause
- **WHEN** a sub-agent is launched while the run is paused, and the run is then resumed
- **THEN** it has no node

#### Scenario: No sub-agent left after the end
- **WHEN** the run is ended, stopped or interrupted in the terminal while sub-agents work
- **THEN** the map shows no sub-agent

#### Scenario: Sub-agents after a reload
- **WHEN** the page is reloaded while sub-agents work
- **THEN** the same nodes are shown

### Requirement: Sub-agents kept in the history of a step
The history of a step SHALL keep, among its actions and in order of launch, one line for each sub-agent launched during the step, with its name and its state: in progress, done or interrupted. This line opens nothing. A sub-agent MUST NOT be counted as a command run.

#### Scenario: Sub-agent in the history
- **WHEN** a sub-agent "Find bugs" works, then ends
- **THEN** the history of the step shows "Find bugs" as in progress, then as done
- **AND** the line cannot be clicked

#### Scenario: Sub-agent interrupted
- **WHEN** the run is ended while a sub-agent "Find bugs" works and it never reports its end
- **THEN** its line shows "Interrupted"

#### Scenario: Sub-agent resumed
- **WHEN** a sub-agent that had ended is resumed
- **THEN** it has its node again, and its one line is back in progress

#### Scenario: Sub-agent not counted
- **WHEN** a step launched two sub-agents and ran one command
- **THEN** its card and the figures count one command

#### Scenario: Bubble unchanged by a launch
- **WHEN** Claude launches a sub-agent after running a command
- **THEN** the bubble and the row of last actions show no entry for the launch

### Requirement: Actions move smoothly on the map
The bubble of the current action SHALL stay in place from one action to the next: the old text slides out, the new one slides in, and the finished action moves into the row of last actions. Sub-agent nodes SHALL appear and leave with a movement. With reduced motion, nothing MUST move.

#### Scenario: Next action in the same bubble
- **WHEN** Claude goes from one action to the next
- **THEN** the bubble stays at the same place with the same width and shows the new action
- **AND** the previous action is in the row below

#### Scenario: Node leaving
- **WHEN** a sub-agent ends
- **THEN** its node fades out before it is gone

#### Scenario: Actions with reduced motion
- **WHEN** the system asks for reduced motion and actions and sub-agents change
- **THEN** nothing slides or grows on the map
