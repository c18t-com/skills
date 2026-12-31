## MODIFIED Requirements

### Requirement: Requests are answered in the page
When Claude needs the developer during a run, the run SHALL stop and a request appears in its conversation. It MUST stay until it is answered. The conversation SHALL move to it when it arrives, wherever the developer reads.

#### Scenario: Request shown
- **WHEN** Claude asks a question
- **THEN** the run waits and the question is in the conversation

#### Scenario: Brought into view
- **WHEN** Claude asks something while the developer has scrolled up, or while its step is unfolded on many actions
- **THEN** the conversation moves until the start of the request is visible

#### Scenario: Question of several lines
- **WHEN** Claude asks a question whose first line is followed by a list
- **THEN** the conversation shows it whole, and the map only its first line

#### Scenario: Page closed meanwhile
- **WHEN** a request is waiting and the page is closed then opened again
- **THEN** the request is still there and can be answered

#### Scenario: One request at a time
- **WHEN** a separate agent and Claude both ask something in the same run
- **THEN** the second request appears once the first one is answered

### Requirement: Notify outside the page
The developer SHALL be able to turn on a system notification for requests. It SHALL still work in the sessions that follow, without asking the browser again when no other session is open. It is off at first and MUST be sent only when the page is not in front.

#### Scenario: Off at first
- **WHEN** the developer never turned it on and Claude asks something
- **THEN** no notification is sent

#### Scenario: Page not in front
- **WHEN** it is on, another window is in front and Claude asks something
- **THEN** one notification names the run and what is asked

#### Scenario: Notification clicked
- **WHEN** the developer clicks the notification
- **THEN** the page comes to the front on that request

#### Scenario: Page in front
- **WHEN** it is on and the page is in front
- **THEN** no notification is sent

#### Scenario: Refused by the browser
- **WHEN** the browser refuses notifications
- **THEN** the page says so and how to allow them

#### Scenario: Next session
- **WHEN** a session is closed and another one opens its page
- **THEN** the page has the same address, for which the browser already allows notifications

#### Scenario: Not allowed at this address
- **WHEN** notifications are on but the browser does not allow them at the address of the page
- **THEN** the page shows them as off, and a click asks the browser again
