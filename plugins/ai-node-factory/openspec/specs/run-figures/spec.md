# run-figures Specification

## Purpose

Gives the developer a measure of what the runs of a folder, and of the other worktrees of its repository, have achieved lately, computed from the runs already saved.

## Requirements

### Requirement: Figures of the last 7 days
The system SHALL compute its figures from the saved runs of the folder of the page and of the other worktrees of its repository, whichever session followed them, over today and the 6 days before, in the time zone of the machine.

#### Scenario: Older than 7 days
- **WHEN** one run finished 6 days ago and another one 7 days ago
- **THEN** only the first one is counted

#### Scenario: Figures of another folder
- **WHEN** a run finished today in another folder
- **THEN** it is not counted

#### Scenario: Figures of the worktrees
- **WHEN** one run finished in a repository and another one in one of its worktrees
- **THEN** both are counted, from either folder
- **AND** only the first one is once the worktree is removed

#### Scenario: Runs of an earlier version
- **WHEN** runs were saved by the version that came before the figures
- **THEN** they are counted like the others

#### Scenario: Run deleted
- **WHEN** the developer deletes a counted run, then undoes it
- **THEN** the figures go down, then come back, without reloading the page

### Requirement: Runs finished
The system SHALL count the runs that reached their end, and apart from them those that the developer stopped. A run started by another run MUST NOT be counted as one more run.

#### Scenario: Stopped apart
- **WHEN** three runs reached their end and the developer stopped two others
- **THEN** the figures show 3 runs finished and 2 stopped

#### Scenario: Run inside a run
- **WHEN** a run that started another one has finished, and the other one too
- **THEN** one run is counted

### Requirement: Usual duration
The usual duration SHALL be the median time between the start and the end of the runs finished, waits included, so that one very long run does not distort it.

#### Scenario: One very long run
- **WHEN** three runs took 10 minutes, 24 minutes and 9 hours
- **THEN** the usual duration is 24 min

### Requirement: Lines and commands
The system SHALL count the lines that Claude added and removed with its edits, and the commands run by Claude or by a check with those that failed, on the day each one happened, whatever the state of the run. What the developer has Claude do in the terminal during a run SHALL count too. The tools of MCP servers and those of Claude Code itself are not commands. What Claude began before the run MUST NOT count.

#### Scenario: Run still in progress
- **WHEN** a run in progress has an edit of 12 lines added and 3 removed, a command that passed and another that failed
- **THEN** the figures show 15 lines changed, +12 and −3, and 2 commands run of which 1 failed

#### Scenario: Refused or failed edit
- **WHEN** an edit fails
- **THEN** its lines are not counted

#### Scenario: Done from the terminal
- **WHEN** the developer writes in the terminal during a run, and Claude then changes a file and runs a command
- **THEN** the lines and the command are counted

#### Scenario: Tool of an MCP server
- **WHEN** Claude uses a tool of an MCP server at a step
- **THEN** it is not counted among the commands

#### Scenario: Begun before the run
- **WHEN** Claude began a command before the run started, and it ends during the run
- **THEN** it is neither in the history of the run nor counted

#### Scenario: Check interrupted
- **WHEN** the developer ends the run while a command of a check is running
- **THEN** this command is counted neither as run nor as failed

### Requirement: Runs per day
The system SHALL give the number of runs finished on each of the 7 days, the oldest first and today last, the days without any included.

#### Scenario: Day without a run
- **WHEN** two runs finished today and none on the 6 days before
- **THEN** seven days are given, six with 0 and the last one with 2

### Requirement: Figures on home
Home SHALL show above the runs, under the name "Last 7 days", the runs finished, the usual duration, the lines changed, the commands run and the runs per day.

#### Scenario: Figures shown on home
- **WHEN** the folder has runs finished in the last 7 days and the developer opens home
- **THEN** the five figures are shown, with the stopped runs, the lines added and removed and the failed commands
- **AND** a screen reader gets the number of runs of each day

#### Scenario: Figures follow a run
- **WHEN** a run finishes while home is open
- **THEN** the runs finished go up by one without reloading the page

#### Scenario: Nothing to count yet
- **WHEN** nothing happened in the folder for 7 days
- **THEN** home does not show the figures

### Requirement: Figures in the status bar
The status bar SHALL show the number of runs finished in the last 7 days, and open a panel with the runs per day, the usual duration, the lines changed and the commands run.

#### Scenario: Figures opened from the bar
- **WHEN** 3 runs finished in the last 7 days and the developer clicks "3 runs in 7 days" in the bar of the editor
- **THEN** a panel shows the same figures as home
