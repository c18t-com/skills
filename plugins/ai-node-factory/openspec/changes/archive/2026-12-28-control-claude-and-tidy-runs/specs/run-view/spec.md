# Spec Delta

## ADDED Requirements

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
