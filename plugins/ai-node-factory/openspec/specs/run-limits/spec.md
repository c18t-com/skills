# run-limits Specification

## Purpose

Lets the developer lift, for one run they trust, the limits and permission requests that interrupt Claude, without lifting what protects the machine nor the decisions that are theirs.

## Requirements

### Requirement: Lift the limits of one run
The developer SHALL be able to turn on "No limits" for a run, when starting it and at any time until it ends. It MUST be off for each new run, and MUST NOT change the workflow. Only the page can turn it on, never Claude.

#### Scenario: Off for a new run
- **WHEN** a run was started with No limits and the developer comes back home
- **THEN** the switch is off, and a second run started as it is asks as usual

#### Scenario: Started without limits
- **WHEN** the developer turns the switch on, starts a run whose step asks for each command, and Claude runs `npm install`
- **THEN** it runs without a request
- **AND** the workflow still asks for each command

#### Scenario: Turned on during the run
- **WHEN** the developer turns it on in a run in progress and Claude then changes a file that the step does not allow
- **THEN** the file is changed

#### Scenario: Turned off during the run
- **WHEN** the developer turns it off and Claude runs a command that the step puts to the developer
- **THEN** the command does not run before it is accepted

#### Scenario: Request already waiting
- **WHEN** a command waits to be accepted and the developer turns the switch on
- **THEN** this request still waits for its answer
- **AND** the next command runs without a request

#### Scenario: Another run
- **WHEN** a run is without limits and another run of the session is not
- **THEN** the other run is held to its steps

#### Scenario: Run of a past session
- **WHEN** a paused run belongs to a session that is over
- **THEN** it has no switch until it is resumed, and turning it on is refused

#### Scenario: Helper that may be of another run
- **WHEN** a run held to its steps goes on beside a run without limits, and an agent that neither of them named runs a command
- **THEN** the command is held to the steps

### Requirement: Say what is allowed
While a run is without limits, the page SHALL say in the run what Claude may do. Home SHALL say it before the run starts.

#### Scenario: Explained in the run
- **WHEN** the switch is on in a run
- **THEN** "No limits. Claude runs any command and changes any file without asking you." is above the message box
- **AND** it disappears when the switch is turned off

#### Scenario: Explained on home
- **WHEN** the developer turns the switch on next to Start
- **THEN** "Claude runs any command and changes any file without asking you." is under the request box

#### Scenario: Page reloaded without limits
- **WHEN** the page of a run without limits is reloaded
- **THEN** the switch is still on

### Requirement: What a run without limits allows
At a Claude step of a run without limits, every command and every file change SHALL be allowed whatever the step sets, outside the project included.

#### Scenario: Step that runs no command
- **WHEN** the step never runs any command and Claude runs `npm test`
- **THEN** `npm test` runs

#### Scenario: Step limited to some files
- **WHEN** the step may only change `src/` and Claude changes `README.md` and a file outside the project
- **THEN** both are changed without a request

#### Scenario: Claude asks to run a command
- **WHEN** Claude asks the developer to accept a command
- **THEN** no request is shown and Claude is told to run it

#### Scenario: What Claude is told
- **WHEN** Claude receives a step that asks for each command and limits the files
- **THEN** what it receives says that any command may run and any file may change

### Requirement: Confirmations of Claude Code accepted
When Claude Code is about to ask in the terminal about an action of a run without limits, the system SHALL accept it for the developer. When Claude Code asks all the same, the page MUST still say to answer in the terminal.

#### Scenario: Command that Claude Code asks about
- **WHEN** Claude Code is about to ask about `npm publish`
- **THEN** it is accepted and the run does not wait

#### Scenario: Protected file
- **WHEN** Claude Code is about to ask about a change to `.claude/settings.json`, to `.git/config` or to a file outside the project
- **THEN** it is accepted and the run does not wait

#### Scenario: Command outside the sandbox
- **WHEN** Claude Code is about to ask about a command that leaves its sandbox
- **THEN** it is accepted and the run does not wait

### Requirement: Dangerous removals stay refused
In a run without limits, a removal that Claude Code is about to ask about MUST be refused, inside or outside its sandbox, and Claude told how to write it safely.

#### Scenario: Removal that could reach too far
- **WHEN** Claude Code is about to ask about `rm -rf $T/$name/node_modules`
- **THEN** it is refused, Claude receives how to write it safely, and the run does not wait

#### Scenario: Removal outside the sandbox
- **WHEN** Claude Code is about to ask about a command that contains `rm -rf /` and leaves the sandbox
- **THEN** it is refused

#### Scenario: Removal hidden in a longer command
- **WHEN** Claude Code is about to ask about `npm test; $(rm -rf $HOME/x)`
- **THEN** it is refused

#### Scenario: Word that is not a removal
- **WHEN** Claude Code is about to ask about `docker run --rm app` or `git rm old.txt`
- **THEN** it is accepted
- **AND** it is refused when the same command also contains `rm -rf $T/x`

### Requirement: What No limits never lifts
No limits SHALL NOT answer in the place of the developer, nor act outside the Claude step in progress.

#### Scenario: Forbidden by Claude Code
- **WHEN** the settings of Claude Code forbid a command and Claude runs it
- **THEN** it does not run

#### Scenario: Decisions of the developer
- **WHEN** the run reaches an approval, or Claude asks a question or hesitates between two paths
- **THEN** the run waits for the developer

#### Scenario: Plan shown in the terminal
- **WHEN** Claude Code shows a plan to approve in the terminal
- **THEN** the developer answers there, and the page says so

#### Scenario: While the run waits without limits
- **WHEN** the run waits for the developer or is paused from the page, and Claude changes a file or runs a command
- **THEN** it is refused

#### Scenario: Step of another kind
- **WHEN** Claude changes a file while it chooses a path at an intersection
- **THEN** it is refused

#### Scenario: Change asked on one file
- **WHEN** the developer asks for a change to a file of a step already done, and Claude changes another file
- **THEN** it is refused

#### Scenario: Imported workflow
- **WHEN** the developer starts an imported workflow with No limits for the first time
- **THEN** its commands are still shown for acceptance before anything runs

### Requirement: Runs started by a run without limits
A run started by a step SHALL follow the switch of the run that started it, at any depth.

#### Scenario: Run inside a run without limits
- **WHEN** a step of a run without limits starts another workflow, and Claude runs a command there
- **THEN** it runs without a request

#### Scenario: Turned off for both
- **WHEN** the developer turns the switch off in either of the two runs
- **THEN** both are held to their steps again

#### Scenario: Run that started it deleted
- **WHEN** a run without limits is over and deleted while the run that it started goes on
- **THEN** the one that goes on is still without limits

### Requirement: No limits ends with the session
No limits SHALL last as long as the session of the run, and MUST NOT be saved. A run resumed in another session, or by another version, is held to its steps again.

#### Scenario: Resumed in another session
- **WHEN** a run without limits is paused, its session ends and the developer resumes it in a new one
- **THEN** the switch is off and commands are asked again

#### Scenario: Nothing written about it
- **WHEN** a run without limits is saved
- **THEN** its file holds only fields that version 0.3.0 can read
