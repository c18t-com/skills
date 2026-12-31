# developer-requests Specification

## Purpose

Puts what Claude needs from the developer in the page, makes it impossible to miss, and brings the answer back to Claude exactly as given.

## Requirements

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

### Requirement: Show on the map that Claude waits
While a request waits, its step on the map SHALL stand out from every other step with the colour of requests, a moving signal and a short text of what is asked.

#### Scenario: Step stands out
- **WHEN** Claude asks a question on a step
- **THEN** that step has the colour of requests, a moving signal and the start of the question
- **AND** no other step has them

#### Scenario: Click on the step
- **WHEN** the developer clicks the step that waits
- **THEN** the request is brought into view in the conversation and can be answered at once

#### Scenario: Answered
- **WHEN** the developer answers
- **THEN** the signal leaves the step at once

#### Scenario: Less motion
- **WHEN** the system of the developer asks for less motion
- **THEN** the step still stands out by its colour, its icon and its text, without moving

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

### Requirement: Question
A question SHALL show the answers Claude proposes and accept the developer's own words.

#### Scenario: Proposed answer
- **WHEN** the developer picks a proposed answer
- **THEN** Claude receives that answer

#### Scenario: Own words
- **WHEN** the developer writes another answer
- **THEN** Claude receives exactly what was written

### Requirement: Command to accept
A request for a command SHALL show the exact command and why Claude needs it. The command MUST NOT run before it is accepted, unless the run is without limits. A command that only differs by going first to the folder where Claude already is SHALL count as the same.

#### Scenario: Allow once
- **WHEN** the developer allows it once
- **THEN** the command runs
- **AND** the same command is asked again the next time

#### Scenario: Always allow
- **WHEN** the developer always allows `npm install`
- **THEN** `npm install` runs, and later runs of it in the same step of the same run are not asked

#### Scenario: Slightly different command
- **WHEN** `npm install` is always allowed and Claude runs `npm install left-pad`
- **THEN** the developer is asked

#### Scenario: Folder where Claude already is
- **WHEN** `cd <folder> && npm install` is accepted and Claude, already in that folder, runs `npm install`
- **THEN** it runs without asking again
- **AND** the developer is asked when Claude is in another folder

#### Scenario: Limited to the step and the run
- **WHEN** `npm install` was always allowed in a step
- **THEN** it is asked in another step and in another run
- **AND** the workflow is unchanged

#### Scenario: Refuse
- **WHEN** the developer refuses
- **THEN** the command does not run and Claude is told so

#### Scenario: Something else instead
- **WHEN** the developer writes what to do instead
- **THEN** the command does not run and Claude receives the text

### Requirement: Hesitation between paths
A hesitation SHALL show why Claude hesitates and every path with its condition.

#### Scenario: Path picked
- **WHEN** the developer picks a path
- **THEN** the run follows it

#### Scenario: Explained
- **WHEN** the developer writes an explanation instead
- **THEN** Claude receives it and has to choose again

### Requirement: Approval request
An approval SHALL be given only by the Approve action. A message sent while it waits MUST count as asking for changes.

#### Scenario: Approve
- **WHEN** the developer clicks Approve
- **THEN** the run follows Approved

#### Scenario: Message to an approval
- **WHEN** the developer writes "looks good" in the message box and sends it
- **THEN** the run follows Changes requested, with that message as the reason

### Requirement: Step that is stuck
When a check has used all its attempts, the request SHALL show what failed and how many times, and offer to try again with advice, go on anyway, or end the run.

#### Scenario: Try again with advice
- **WHEN** the developer writes advice
- **THEN** the run follows Fails with the advice, and the attempts start again from zero

#### Scenario: Go on although it failed
- **WHEN** the developer chooses to go on
- **THEN** the run follows Passes and the failure stays visible

#### Scenario: End the stuck run
- **WHEN** the developer chooses to end the run
- **THEN** the run ends, marked as stopped by the developer

### Requirement: Change a choice of path
After choosing a path, the developer SHALL be able to come back to the intersection until the run ends. The page MUST say that files already changed stay as they are.

#### Scenario: Another path
- **WHEN** the developer comes back to the intersection and picks another path
- **THEN** the run continues from there on the new path

#### Scenario: Files kept
- **WHEN** files were changed since the choice
- **THEN** the page says that they are kept as they are, before the developer confirms

### Requirement: Speak without being asked
The developer SHALL be able to write to Claude at any time during a run. The message reaches Claude at its next action, without leaving the step, and the page shows whether it has been received.

#### Scenario: Sent during a step
- **WHEN** the developer writes while Claude works
- **THEN** the message is shown as sent, then as received once Claude has it
- **AND** the run stays on the same step

#### Scenario: Request and free message
- **WHEN** the developer writes while a request waits
- **THEN** the message is the answer to that request

### Requirement: Answer counted once
A request SHALL accept one answer, whatever the number of clicks or pages.

#### Scenario: Double click
- **WHEN** the developer clicks Approve twice
- **THEN** one answer is kept and the run moves once

#### Scenario: Two tabs
- **WHEN** the request is answered in one tab and then in another one opened on the same page
- **THEN** the first answer is kept and the second tab shows it

### Requirement: Show how many runs wait
The title of the page and the sidebar SHALL show how many runs wait for the developer.

#### Scenario: Two runs wait
- **WHEN** two runs of the page wait for the developer
- **THEN** the title and the sidebar show 2

#### Scenario: None waits
- **WHEN** the last request is answered
- **THEN** the number disappears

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

### Requirement: Answer with the keyboard
Every request SHALL be answerable with the keyboard alone.

#### Scenario: Keyboard only
- **WHEN** a request of each kind is answered without the mouse
- **THEN** Claude receives the same answers as with the mouse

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

### Requirement: Questions asked together
At a step where Claude may ask questions, it SHALL be told to group them, so that the developer is disturbed as few times as possible.

#### Scenario: Told when to ask
- **WHEN** Claude receives a step that allows questions
- **THEN** it is told to ask at once what it cannot begin without, and to ask the rest one after the other, once everything that does not depend on the answers is done

#### Scenario: Step without questions
- **WHEN** Claude receives a step that allows no question
- **THEN** it is told to decide by itself, and nothing about when to ask
