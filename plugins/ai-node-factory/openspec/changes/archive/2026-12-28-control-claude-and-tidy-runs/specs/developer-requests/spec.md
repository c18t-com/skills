# Spec Delta

## MODIFIED Requirements

### Requirement: Command to accept
A request for a command SHALL show the exact command and why Claude needs it. The command MUST NOT run before it is accepted, unless the run is without limits. A command that only differs by going first to the folder where Claude already is SHALL count as the same.

#### Scenario: Allow once
- **WHEN** the developer allows it once
- **THEN** the command runs
- **AND** the same command is asked again the next time

#### Scenario: Always allow
- **WHEN** the developer always allows `npm install`
- **THEN** `npm install` runs, and later runs of it in the same step of the same run are not asked

#### Scenario: Slightly different command
- **WHEN** `npm install` is always allowed and Claude runs `npm install left-pad`
- **THEN** the developer is asked

#### Scenario: Folder where Claude already is
- **WHEN** `cd <folder> && npm install` is accepted and Claude, already in that folder, runs `npm install`
- **THEN** it runs without asking again
- **AND** the developer is asked when Claude is in another folder

#### Scenario: Limited to the step and the run
- **WHEN** `npm install` was always allowed in a step
- **THEN** it is asked in another step and in another run
- **AND** the workflow is unchanged

#### Scenario: Refuse
- **WHEN** the developer refuses
- **THEN** the command does not run and Claude is told so

#### Scenario: Something else instead
- **WHEN** the developer writes what to do instead
- **THEN** the command does not run and Claude receives the text
