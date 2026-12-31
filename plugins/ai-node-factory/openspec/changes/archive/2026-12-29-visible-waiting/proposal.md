# Proposal

## Why

Developers miss requests from Claude: when they are in another application, on another screen of the page, or even on the run, where the question does not stand out. A missed request leaves the run stopped.

## What Changes

- System notifications are on by default. The browser is asked for its permission on **Start**, only if it was never granted or refused. The bell turns them off, and so does refusing or closing the question of the browser. Nothing is sent while the page is in front, as today.
- The page gets a tab icon, orange while a run waits.
- An orange banner tops every screen except the run that waits, with an **Answer** button that leads to the request.
- On the run, the request card and "Answer in the terminal" get a solid orange label and border, and "waiting for you" in the top bar becomes an orange pill.
- A run that only waits for the run it started no longer sends a notification of its own: one request, one notification.
- In the editor, a link reached with the keyboard that is out of the canvas comes into view, which the banner made necessary.
- **Behavior change at upgrade**: the old "off" choice was saved the same way as "never chosen", so notifications are on for everyone after the upgrade, including those who had turned them off. They click the bell once.

Left out: a sound, a window over the page, a clickable status bar count, a new setting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `developer-requests`: notifications are on at first and asked for on Start; a waiting run is announced by a tab icon and a banner; the request stands out on its run.

## Impact

- `proto/factory/v1/session_service.proto`: `Arrangement.notifications` gets explicit presence, `RunLine` says which runs wait by themselves. Generated types follow.
- `server/settings.go`, `server/sessionservice.go`.
- `web/`: banner, tab icon, request card, terminal card, run top bar, bell, request box.
- `e2e/requests.spec.ts`, `e2e/notifications.spec.ts`, `e2e/waiting.spec.ts`, server tests, `README.md`.
- No new dependency.
