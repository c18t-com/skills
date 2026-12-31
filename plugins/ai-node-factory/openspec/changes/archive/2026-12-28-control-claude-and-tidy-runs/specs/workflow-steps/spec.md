# Spec Delta

## MODIFIED Requirements

### Requirement: Commands during a Claude step
A Claude step SHALL say what happens when Claude wants to run a command: ask the developer, run it, or refuse it. Commands listed as always allowed MUST run without asking. A step that runs commands without asking and may change any file MUST also start separate agents without asking. In a run without limits, every Claude step runs commands and starts agents without asking.

#### Scenario: Ask me each time
- **WHEN** the setting is to ask and Claude wants to run `npm install`
- **THEN** `npm install` runs only once the developer has accepted it

#### Scenario: Always allowed
- **WHEN** `npm test` is listed as always allowed and the setting is to ask
- **THEN** `npm test` runs without asking

#### Scenario: Allowed command with something added
- **WHEN** `npm test` is listed as always allowed and Claude wants to run `npm test && rm -rf dist`
- **THEN** the developer is asked

#### Scenario: Run without asking
- **WHEN** the setting is to run without asking and any file may be changed
- **THEN** the command runs without asking

#### Scenario: Never run any
- **WHEN** the setting is to never run any
- **THEN** the command is refused and Claude is told why

#### Scenario: Agent started without asking
- **WHEN** the setting is to run without asking, any file may be changed, and Claude starts a separate agent
- **THEN** it starts without asking

#### Scenario: Agent started at a stricter step
- **WHEN** the setting is to ask, or only some files may be changed, and Claude starts a separate agent
- **THEN** Claude Code decides, as in any session

#### Scenario: Agent started in a run without limits
- **WHEN** the setting is to ask, the run is without limits, and Claude starts a separate agent
- **THEN** it starts without asking
