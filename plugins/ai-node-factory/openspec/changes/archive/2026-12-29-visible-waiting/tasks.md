# Tasks

Each browser test is titled `developer-requests: <scenario name>`.

## 1. Notifications on by default

- [x] 1.1 Make `Arrangement.notifications` `optional`, regenerate the types and fill `true` in `settings.arrangement()`; a Go test checks the default, and that a turned-off choice is saved as `false` and read back
- [x] 1.2 Add `RunLine.waits`, set where `Waiting` is counted, and use it in `notify()`; a Go test checks that a parent waiting for its child has it unset
- [x] 1.3 Requirement "Notify outside the page": in `e2e/notifications.spec.ts` replace "Off at first", adapt the tests that click the bell to turn it on, add "On at first", "Turned off", "Still off in the next session" and "Run inside a run notified once"; all its scenarios pass
- [x] 1.4 Requirement "Permission asked on Start": ask in `start()`, make the bell follow the permission; tests for its six scenarios pass

## 2. Waiting seen from anywhere

- [x] 2.1 Requirement "Tab icon": render the icon as in design.md; tests for its three scenarios pass
- [x] 2.2 Requirement "Banner for a waiting run": add `--on-you` and the banner, share the Answer action with the notification click; tests for its eight scenarios pass, including Answer on a terminal confirmation reaching its card
- [x] 2.3 Update `README.md` about notifications, the banner and the tab icon; check the text against the behavior

## 3. The run that waits

- [x] 3.1 Requirement "Request stands out on its run": restyle the request card, terminal card and top bar as in design.md; tests for its three scenarios pass, as do the existing "waiting for you" tests

- [x] 3.2 Bring a link of the editor reached with the keyboard into view when the canvas does not show it whole; "navigation: Focus always visible" and the test of a link out on the side pass

## 4. Integration

- [ ] 4.1 Check both themes, reduced motion and a narrow window in the browser, then `mise run check` passes
