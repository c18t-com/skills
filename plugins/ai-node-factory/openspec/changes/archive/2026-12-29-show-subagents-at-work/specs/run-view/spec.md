# Spec Delta

## ADDED Requirements

### Requirement: Sub-agents at work on the map
While sub-agents of a run work, the map SHALL show each one as a small node linked to the right of the current step, or of the folded group that holds it, with its name and what it does. It SHALL stay until the agent ends, is stopped or fails, also while the step waits. The name is the description given at its launch, or else its type.

#### Scenario: Sub-agents shown
- **WHEN** Claude launches the sub-agents "Find bugs" and "Check tests", which edit `src/cart.ts` and run `npm test`
- **THEN** the map shows beside the step a node "Find bugs" with `cart.ts` and a node "Check tests" with `npm test`
- **AND** the step, its links and the next steps have not moved

#### Scenario: Sub-agent without description
- **WHEN** a sub-agent of type `Explore` starts without a description
- **THEN** its node is named "Explore"

#### Scenario: Sub-agent between two actions
- **WHEN** a sub-agent has done nothing yet, or its command or edit has ended
- **THEN** its node shows "Thinking"

#### Scenario: Sub-agent reading
- **WHEN** the last action of a sub-agent is the reading of `src/price.ts`
- **THEN** its node shows a reading of `price.ts`

#### Scenario: Sub-agent finished
- **WHEN** one of two sub-agents ends
- **THEN** its node leaves the map and the other one stays

#### Scenario: Sub-agent told to go on
- **WHEN** a sub-agent is about to stop and is told to go on with its step
- **THEN** its node stays

#### Scenario: More than three sub-agents
- **WHEN** six sub-agents work at once
- **THEN** the map shows the three that started first, then "+3 agents"

#### Scenario: Sub-agent of a sub-agent
- **WHEN** a sub-agent launches another one
- **THEN** both have their node

#### Scenario: Step with its own agent
- **WHEN** a step with its own model is done by a separate agent
- **THEN** this agent has its node

#### Scenario: Run moves to the next step
- **WHEN** the run comes to the next step while a sub-agent still works
- **THEN** its node is beside the new current step
- **AND** its line stays in the history of the step that launched it

#### Scenario: Step waits while a sub-agent works
- **WHEN** the step asks the developer something while a sub-agent works
- **THEN** its node stays

#### Scenario: Sub-agents of a folded group
- **WHEN** a sub-agent works for a step inside a folded group
- **THEN** its node is beside the group

#### Scenario: Run started without waiting
- **WHEN** a step starts a run without waiting for it
- **THEN** the agent that follows that run has no node and no line in the first run

#### Scenario: Step agent of a run started without waiting
- **WHEN** a separate agent does a step of a run started without waiting
- **THEN** its node and its line are in that run, and not in the first run

#### Scenario: Sub-agent stopped without reporting it
- **WHEN** a sub-agent is stopped by Claude or by the developer, fails, or runs out of turns in the foreground
- **THEN** its node leaves the map, once the turn of Claude under way is over when the developer stops it in the list of tasks
- **AND** its line shows "Interrupted"

#### Scenario: Sub-agent launched during a pause
- **WHEN** a sub-agent is launched while the run is paused, and the run is then resumed
- **THEN** it has no node

#### Scenario: No sub-agent left after the end
- **WHEN** the run is ended, stopped or interrupted in the terminal while sub-agents work
- **THEN** the map shows no sub-agent

#### Scenario: Sub-agents after a reload
- **WHEN** the page is reloaded while sub-agents work
- **THEN** the same nodes are shown

### Requirement: Sub-agents kept in the history of a step
The history of a step SHALL keep, among its actions and in order of launch, one line for each sub-agent launched during the step, with its name and its state: in progress, done or interrupted. This line opens nothing. A sub-agent MUST NOT be counted as a command run.

#### Scenario: Sub-agent in the history
- **WHEN** a sub-agent "Find bugs" works, then ends
- **THEN** the history of the step shows "Find bugs" as in progress, then as done
- **AND** the line cannot be clicked

#### Scenario: Sub-agent interrupted
- **WHEN** the run is ended while a sub-agent "Find bugs" works and it never reports its end
- **THEN** its line shows "Interrupted"

#### Scenario: Sub-agent resumed
- **WHEN** a sub-agent that had ended is resumed
- **THEN** it has its node again, and its one line is back in progress

#### Scenario: Sub-agent not counted
- **WHEN** a step launched two sub-agents and ran one command
- **THEN** its card and the figures count one command

#### Scenario: Bubble unchanged by a launch
- **WHEN** Claude launches a sub-agent after running a command
- **THEN** the bubble and the row of last actions show no entry for the launch

### Requirement: Actions move smoothly on the map
The bubble of the current action SHALL stay in place from one action to the next: the old text slides out, the new one slides in, and the finished action moves into the row of last actions. Sub-agent nodes SHALL appear and leave with a movement. With reduced motion, nothing MUST move.

#### Scenario: Next action in the same bubble
- **WHEN** Claude goes from one action to the next
- **THEN** the bubble stays at the same place with the same width and shows the new action
- **AND** the previous action is in the row below

#### Scenario: Node leaving
- **WHEN** a sub-agent ends
- **THEN** its node fades out before it is gone

#### Scenario: Actions with reduced motion
- **WHEN** the system asks for reduced motion and actions and sub-agents change
- **THEN** nothing slides or grows on the map
