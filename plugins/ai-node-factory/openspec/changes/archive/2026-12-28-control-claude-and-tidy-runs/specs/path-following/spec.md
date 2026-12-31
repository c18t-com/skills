# Spec Delta

## MODIFIED Requirements

### Requirement: Refuse what the step does not allow
While a run is in progress, the system SHALL refuse file changes and commands that the current step does not allow, and tell Claude why and what to do instead. In a run without limits, a Claude step allows them all.

#### Scenario: Outside the step
- **WHEN** Claude changes a file that the step does not allow
- **THEN** the file is unchanged and Claude is told why

#### Scenario: Before the first step
- **WHEN** a run has started and Claude changes a file before receiving a step
- **THEN** the change is refused

#### Scenario: While waiting for the developer
- **WHEN** the run waits for an answer and Claude changes a file or runs a command
- **THEN** it is refused

#### Scenario: Reading stays free
- **WHEN** Claude reads or searches files during any step
- **THEN** it is not refused

### Requirement: Commands of a step with limited files
When a step limits the files Claude may change, its commands SHALL be put to the developer, even when they may run without asking, except those always allowed or when none may run. This does not apply to a run without limits.

#### Scenario: Limited files
- **WHEN** a step may change some files and run commands without asking, and Claude runs `sed -i` on a file
- **THEN** the developer is asked before it runs

#### Scenario: Always allowed with limited files
- **WHEN** a step may change no file and lists `npm test` as always allowed
- **THEN** `npm test` runs without asking
