## MODIFIED Requirements

### Requirement: History of a step
Each step SHALL unfold in the thread on what Claude did there, in order: files read and edited with lines added and removed, and commands with their outcome. A click on a step of the map SHALL unfold it in the thread and bring it into view, even when the run has not reached it.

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

## ADDED Requirements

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
