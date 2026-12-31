# run-usage Specification

## Purpose

Keeps, for each step of a run, the tokens that Claude used on it and what they cost by the estimate of Claude Code.

## Requirements

### Requirement: Count tokens and cost by step
The system SHALL add the tokens (input, output, cache read, cache write) and the estimated cost of each request of Claude made for a run, by the session or by one of its agents, to the step the run is on. What is spent outside a run, or answering a message about a workflow, MUST NOT count.

#### Scenario: Tokens of a step
- **WHEN** Claude makes two requests on a step of a run
- **THEN** the figures of that step are the sum of both, tokens and cost

#### Scenario: Agent of a step
- **WHEN** a separate agent does a step and makes a request
- **THEN** its tokens and cost are counted on that step

#### Scenario: Outside a run
- **WHEN** Claude makes a request while no run is in progress, or answering a message about a workflow
- **THEN** no run gets these tokens or this cost

#### Scenario: Cost spent before the first request seen
- **WHEN** the session has already spent money at the first request the system hears of
- **THEN** no step gets that earlier amount

### Requirement: Earlier versions read the runs
Tokens and cost MUST be kept apart from the file of the run, so that an earlier version reads the run as before.

#### Scenario: File of a run
- **WHEN** a run has counted tokens and cost
- **THEN** its run file holds no field about them
- **AND** deleting the run then restoring it keeps its figures
