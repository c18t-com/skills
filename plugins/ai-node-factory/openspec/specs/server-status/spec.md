# server-status Specification

## Purpose

Shows the developer, on every screen, that the server is there, how it is doing and what the session is busy with.

## Requirements

### Requirement: Status bar on every screen
Every screen SHALL end with a status bar that shows the state of the link with the server, what Claude is doing, how many sessions are open on the machine, how long the server has been running and its version.

#### Scenario: Bar on every screen
- **WHEN** the developer opens home, the workflows, the editor, a run, then the address of a run that does not exist
- **THEN** each of these screens shows the status bar with "Connected", the number of sessions, the running time and the version

#### Scenario: Claude in the bar
- **WHEN** Claude waits for the page, then a run is started
- **THEN** the bar shows "Claude is ready", then "Claude is working", without reloading the page

### Requirement: Runs that wait in the bar
The status bar SHALL show how many runs of the page wait for the developer, and nothing about it when none does. A run that only waits for the one it started MUST NOT be counted. The sidebar and the title of the tab SHALL give the same number.

#### Scenario: Wait shown in the bar
- **WHEN** Claude asks a question in a run, then the developer answers it
- **THEN** the bar shows "1 waiting for you", then no longer shows it

#### Scenario: Question of a run inside a run
- **WHEN** a run started by another run asks a question
- **THEN** the bar, the sidebar and the title of the tab all count 1

### Requirement: Details of the server
The status bar SHALL open a panel with the running time, the memory, the address and the version of the server. Only one panel of the bar MUST be open at a time.

#### Scenario: Server panel opened
- **WHEN** the developer clicks "Connected" in the bar
- **THEN** a panel shows the running time, the memory in MB, the address of the page without its secret, and the version

#### Scenario: One panel of the bar at a time
- **WHEN** the panel of the server is open and the developer opens the one of the last 7 days
- **THEN** the panel of the server closes

#### Scenario: Panel closed with the keyboard
- **WHEN** a panel of the bar is open and the developer presses Escape
- **THEN** the panel closes and the button that opened it has the focus
- **AND** a file that is open stays open, until Escape is pressed again

### Requirement: Server on home
Home SHALL show, next to the request box, the state of the link, what Claude is doing, the running time, the number of open sessions, the memory and the version.

#### Scenario: Server block on home
- **WHEN** the developer opens home
- **THEN** a block named "Server" shows these six facts, with the same values as the status bar

### Requirement: Facts that stay current
The running time and the memory SHALL be updated every minute while the page is open, without reloading it.

#### Scenario: Time goes by
- **WHEN** the page stays open for one more minute and nothing else happens
- **THEN** it receives a running time one minute longer

### Requirement: State of the link
The status bar and home SHALL say when the link with the server is cut and when the session has ended, and MUST NOT show "Connected" then, nor the last known state as if it were the current one.

#### Scenario: Server gone
- **WHEN** the session ends while the page is open
- **THEN** the bar and home show "Session ended" in place of "Connected"
- **AND** the running time, the sessions, the memory and the state of Claude show "–" on home and in the panel, and the bar leaves out these facts and the runs that wait

#### Scenario: Link found again
- **WHEN** the link is cut, then comes back
- **THEN** the bar shows "Reconnecting", then "Connected"
