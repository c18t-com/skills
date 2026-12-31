## ADDED Requirements

### Requirement: Questions asked together
At a step where Claude may ask questions, it SHALL be told to group them, so that the developer is disturbed as few times as possible.

#### Scenario: Told when to ask
- **WHEN** Claude receives a step that allows questions
- **THEN** it is told to ask at once what it cannot begin without, and to ask the rest one after the other, once everything that does not depend on the answers is done

#### Scenario: Step without questions
- **WHEN** Claude receives a step that allows no question
- **THEN** it is told to decide by itself, and nothing about when to ask
