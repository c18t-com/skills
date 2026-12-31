# Spec Delta

## MODIFIED Requirements

### Requirement: History of a step
Each step SHALL give access to what it did: files read and edited with lines added and removed, and commands with their outcome. A command that was stopped before its end MUST NOT be shown as in progress nor as failed. Ending a run does not stop a command that Claude has begun: it SHALL be followed until its own end.

#### Scenario: History opened
- **WHEN** a step edited a file, adding 12 lines and removing 3, and ran a command that failed
- **THEN** its history shows the file with +12 and -3, and the command as failed

#### Scenario: Several visits
- **WHEN** a step was done twice
- **THEN** its history contains the actions of both visits

#### Scenario: Nothing done
- **WHEN** a step did nothing yet
- **THEN** its history says so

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
