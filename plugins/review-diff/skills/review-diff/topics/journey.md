# Topic: user journey

Question: can a user **get to what the change brings**, and does the journey
hold **from end to end**, step by step?

The other topics look at whether the code is correct. You put yourself in the
place of the person using it: correct code that nobody can reach, or that
leaves the user stuck at the third step, is useless.

## Method

1. **List what the change brings or modifies for a user**: screen, button,
   form, route, command, option, message, notification. "User" means the
   repository's user: a person in front of an interface, someone typing a
   command, an API client.
2. **Reachable?** For each one, trace back from the code to a real entry
   point: a link or a menu that leads to it, a registered route, a declared
   command, an event actually emitted. Note the path:
   `file:line → file:line → …`. Also check what stands in the way:
   permission, role, setting, feature flag, required prior state. Code that
   no path connects to an entry point is a finding; internal code, which
   nothing exposes to a user and which does not have to be exposed, is "not
   applicable", to be said in the verdict.
3. **Walk through the journey step by step**, in the new version, from the
   entry point to the result: what the person does, what the code does, what
   they see, and what lets them move on to the next step. The nominal journey
   first, then those of a beginner (nothing created yet, empty list), of an
   error (rejected input, network, missing permission) and of giving up along
   the way (back, reload, cancel).
4. **At each step, look for the dead end**: no possible next step (button
   missing or never enabled, redirect to a page that does not exist, endless
   wait), error without a message or without a way to correct it, state you
   cannot get out of, step that requires something the journey never allowed
   the person to provide.
5. **And the inconsistency**: the screen says one thing and the code does
   another, two steps contradict each other (label, unit, order, value
   displayed then saved), a confirmation announces what did not happen, the
   same action gives two results depending on the path taken, the journey
   differs for no reason from its neighbors in the repository.
6. **The existing journeys that go through the modified code**: do they still
   work to the end?

## What you return

Add to your report, before the findings, a "Journeys followed" section: one
line per journey, with its entry point, its steps and "sound" or the number
of the finding. A journey followed without a defect is a result, not a gap.

The use case of a finding says which step the person is at, what they do,
what they see, and what they should see. The evidence gives the path read,
from the entry point to the step that breaks. Severity: **blocking** if the
nominal journey cannot succeed or if what the change brings is unreachable;
**important** for a dead end on a realistic but less common journey, or an
inconsistency that misleads the user; **minor** otherwise.

You read, you do not launch the application: what only an execution would
show (rendering, delay, browser behavior) goes in "Unverified". What you
leave to the others: a wrong computation (bugs), a behavior changed without
being announced (behavior), data that gets lost along the way (dataflow),
documentation to update (surfaces). One line in "Off topic" is enough.
