## MODIFIED Requirements

### Requirement: Say when the session has ended
When the session ends, the page SHALL say so, keep what it shows readable, and MUST NOT let the developer start or change anything. A page MUST NOT become that of another session.

#### Scenario: Session closed
- **WHEN** the developer closes the Claude session while the page is open
- **THEN** the page says that the session has ended
- **AND** the actions that start or change something are unavailable

#### Scenario: Address taken by another session
- **WHEN** a session is closed or killed while its page shows a run, and a session of another folder opens at the same address
- **THEN** the first page says that its session has ended, and still shows its run
