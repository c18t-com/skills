# Spec Delta

## MODIFIED Requirements

### Requirement: Bring a waiting step into view
A waiting step that is not visible SHALL still be noticed: the map moves to it when it follows the run, and otherwise shows where it is. Nothing MUST cover a file that is open in place of the map.

#### Scenario: Map follows the run
- **WHEN** the map follows the run and a step out of view starts waiting
- **THEN** the map moves until the step is entirely visible

#### Scenario: Developer looks elsewhere
- **WHEN** the developer has moved the map elsewhere and a step starts waiting
- **THEN** the map does not move
- **AND** a signal at its edge points to the step and leads to it when clicked

#### Scenario: Inside a folded group
- **WHEN** the step is in a folded group
- **THEN** the card of the group stands out in the same way

#### Scenario: File open in place of the map
- **WHEN** a web page with a button at its very bottom is shown in place of the map and a step starts waiting
- **THEN** nothing is added over the file and this button can be clicked
- **AND** the request is in the conversation next to the file, and the status bar shows "1 waiting for you"
