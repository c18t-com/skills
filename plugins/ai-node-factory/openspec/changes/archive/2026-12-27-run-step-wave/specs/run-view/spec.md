# Spec Delta

## ADDED Requirements

### Requirement: Passage from one step to the next
When a run moves on, the map SHALL show a wave that leaves the step done, runs through the link taken and spreads around the step reached, in the color of its state. The wave MUST last at most 3 seconds and MUST NOT delay the state of the steps or any action of the developer.

#### Scenario: Wave to the next step
- **WHEN** a step ends and the next one begins
- **THEN** a wave crosses the step left, the link between them and the step reached, and no other step or link
- **AND** it is gone 3 seconds later

#### Scenario: States shown at once
- **WHEN** the wave has just left a step
- **THEN** the step left already says that it is done, and the step reached that Claude is working

#### Scenario: Wave to a step that waits
- **WHEN** the run reaches a step that waits for the developer
- **THEN** the wave around this step has the color of what waits for the developer

#### Scenario: Wave back to an earlier step
- **WHEN** a failed check leads back, for the second time, to a step already done
- **THEN** the wave runs through the link that leads back

#### Scenario: Wave to a folded group
- **WHEN** the run goes from a step to another one inside a folded group
- **THEN** the wave runs through the link to the group and spreads around the group

#### Scenario: No wave on opening
- **WHEN** a run that has already passed several steps is opened or reloaded
- **THEN** the map shows the path followed without any wave

#### Scenario: Several steps at once
- **WHEN** the page finds its link with the system again after the run passed two steps
- **THEN** only the last passage is shown by a wave

#### Scenario: Reduced motion
- **WHEN** the system of the developer asks for reduced motion and the run moves on
- **THEN** the states and the link change without any wave

#### Scenario: Wave on a long run
- **WHEN** the run moves on in a workflow of 105 steps, on the reference machine
- **THEN** the median work per frame during the wave is at most 16 ms
