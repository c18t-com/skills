## MODIFIED Requirements

### Requirement: Rules of Claude Code still apply
Accepting a command in the page SHALL NOT override what Claude Code forbids. When Claude Code asks for a confirmation in the terminal, the page MUST say so. When it is about to ask about a removal that the step allows, the removal MUST be refused without asking the developer, and Claude told how to write it safely.

#### Scenario: Forbidden by the settings
- **WHEN** the settings of Claude Code forbid a command and the developer accepts it in the page
- **THEN** the command does not run

#### Scenario: Confirmation in the terminal
- **WHEN** Claude Code waits for a confirmation in the terminal
- **THEN** the page says to answer in the terminal, with the same signals as a request

#### Scenario: Risky removal that the step allows
- **WHEN** a step runs commands without asking and Claude Code is about to ask about `rm -rf $T/$name/node_modules`
- **THEN** the removal is refused and Claude receives how to write it safely
- **AND** the run does not wait for the developer
- **AND** the page shows this command as failed

#### Scenario: Other confirmation about an allowed command
- **WHEN** a step runs commands without asking and Claude Code asks about `npm publish`
- **THEN** the page says to answer in the terminal
