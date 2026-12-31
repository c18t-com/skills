# Spec Delta

## REMOVED Requirements

### Requirement: Notify outside the page
**Reason**: Notifications were off at first; they are now on at first.
**Migration**: Replaced by "Notify when the page is not in front". The scenario "Off at first" becomes "On at first" and "Turned off".

## ADDED Requirements

### Requirement: Notify when the page is not in front
System notifications for requests SHALL be on at first, and the developer SHALL be able to turn them off. The choice and the permission of the browser SHALL still hold in the sessions that follow. A notification MUST be sent only when the page is not in front, and once per request.

#### Scenario: On at first
- **WHEN** the developer never used the bell, the browser allows notifications, another window is in front and Claude asks something
- **THEN** one notification names the run and what is asked

#### Scenario: Turned off
- **WHEN** the developer turns notifications off, then Claude asks something while another window is in front
- **THEN** no notification is sent

#### Scenario: Still off in the next session
- **WHEN** the developer turns notifications off and another session opens its page
- **THEN** the bell shows them as off

#### Scenario: Page not in front
- **WHEN** it is on, another window is in front and Claude asks something
- **THEN** one notification names the run and what is asked

#### Scenario: Run inside a run notified once
- **WHEN** it is on, another window is in front and a run started by another run asks something
- **THEN** one notification is sent, naming the run that asks

#### Scenario: Notification clicked
- **WHEN** the developer clicks the notification
- **THEN** the page comes to the front on that request

#### Scenario: Page in front
- **WHEN** it is on and the page is in front
- **THEN** no notification is sent

#### Scenario: Refused by the browser
- **WHEN** the developer clicks the bell to turn them on and the browser refuses notifications
- **THEN** the page says so and how to allow them
- **AND** notifications are saved as turned off

#### Scenario: Next session
- **WHEN** a session is closed and another one opens its page
- **THEN** the page has the same address, for which the browser already allows notifications

#### Scenario: Not allowed at this address
- **WHEN** notifications are on but the browser does not allow them at the address of the page
- **THEN** the page shows them as off, and a click asks the browser again

### Requirement: Permission asked on Start
When the developer starts a run with Start, the page SHALL ask the browser to allow notifications if they are on and the browser was never answered. It MUST NOT delay or block the run, and a refusal there MUST NOT show a message. Any answer that does not allow them, a refusal or a question closed without an answer, SHALL turn notifications off in every session, until the bell turns them on again.

#### Scenario: Asked on Start
- **WHEN** the browser was never answered and the developer clicks Start
- **THEN** the browser is asked once and the run starts without waiting for the answer

#### Scenario: Allowed on Start
- **WHEN** the developer allows notifications when asked on Start
- **THEN** the bell shows them as on, without reloading the page

#### Scenario: Refused on Start
- **WHEN** the developer refuses notifications when asked on Start
- **THEN** the run starts, the bell shows them as off and no message is shown
- **AND** the next Start does not ask

#### Scenario: Dismissed on Start
- **WHEN** the developer closes the question asked on Start without answering it
- **THEN** the run starts, the bell shows them as off and no message is shown
- **AND** the next Start does not ask

#### Scenario: Already answered
- **WHEN** the browser already allows or refuses notifications and the developer clicks Start
- **THEN** the browser is not asked

#### Scenario: Turned off before Start
- **WHEN** notifications are turned off, the browser was never answered and the developer clicks Start
- **THEN** the browser is not asked

### Requirement: Tab icon
The tab of the page SHALL have an icon: the one of the app at rest, and an orange one while a run of the page waits for the developer. While the link is cut or the session has ended, it MUST be the one at rest.

#### Scenario: Icon while a run waits
- **WHEN** Claude asks something
- **THEN** the icon of the tab is the orange one

#### Scenario: Icon after the answer
- **WHEN** the developer answers the last waiting request
- **THEN** the icon of the tab is the one of the app again

#### Scenario: Icon without the server
- **WHEN** the session ends while a run waits
- **THEN** the icon of the tab is the one of the app

### Requirement: Banner for a waiting run
Every screen but the one of the waiting run SHALL be topped by a banner until the answer: "Claude needs you", the name of the run, the start of what is asked and an Answer button. A run that only waits for the one it started MUST NOT have it. It MUST push the screen down, and is absent while the link is cut or ended.

#### Scenario: Banner on another screen
- **WHEN** Claude asks a question while the developer is on the workflows
- **THEN** a banner at the top shows "Claude needs you", the name of the run, the start of the question and Answer

#### Scenario: No banner on the waiting run
- **WHEN** the developer is on the only run that waits
- **THEN** there is no banner

#### Scenario: Answer from the banner
- **WHEN** the developer activates Answer with the keyboard
- **THEN** the run is open on its request, ready to be answered

#### Scenario: Banner gone once answered
- **WHEN** the request shown by the banner is answered in another tab
- **THEN** the banner disappears

#### Scenario: Several runs wait
- **WHEN** two runs wait and the developer is on home
- **THEN** one banner shows the most recently started one and "+1"

#### Scenario: Another run waits
- **WHEN** the developer is on a waiting run and another run waits too
- **THEN** the banner shows the other run, without "+1"

#### Scenario: Banner for a run inside a run
- **WHEN** a run started by another run asks a question
- **THEN** the banner shows the run that asks, without "+1"

#### Scenario: Banner without the server
- **WHEN** the session ends while a banner is shown
- **THEN** the banner of the waiting run disappears and the page says that the session has ended

### Requirement: Request stands out on its run
On the run that waits, the request and "Answer in the terminal" SHALL have an orange border and a solid orange label sitting on it, and "waiting for you" in the top bar SHALL be a solid orange pill. Text on solid orange MUST be black in the dark theme and white in the light one.

#### Scenario: Card of a request
- **WHEN** Claude asks a question on the run on screen
- **THEN** its card has an orange border and an orange "Claude needs you" label with a hand
- **AND** "waiting for you" in the top bar is an orange pill

#### Scenario: Card of a terminal confirmation
- **WHEN** Claude Code waits for a confirmation in the terminal
- **THEN** the card has an orange border and an orange "Claude needs you" label with a terminal icon

#### Scenario: Text on orange in each theme
- **WHEN** a request is shown in the dark theme, then in the light theme
- **THEN** the text of its label is black, then white
