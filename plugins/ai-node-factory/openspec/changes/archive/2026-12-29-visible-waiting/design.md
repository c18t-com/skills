# Design

## Context

See proposal.md - Why. `Arrangement.notifications` is a proto3 `bool` saved with `protojson`, which omits `false`. `surroundings()` counts the runs that wait by themselves (`Waiting`) without saying which. `RunLine.state` alone also includes parents. `Banner` (`web/src/components/frame.tsx`) pushes the content and has `role="status"`. The request card is `ask-card.tsx`, the terminal one `InTerminal` in `conversation.tsx`. `--you` is the colour of requests. The content policy allows `img-src data:`. There is no tab icon.

## Goals / Non-Goals

**Goals:** the server says which runs wait, the page shows it.

**Non-Goals:** changes to the status bar, the sidebar, the map or the title of the tab; restyling of the existing buttons, beyond the text of the orange ones taking `--on-you`; a looping animation.

## Decisions

**On by default: `optional bool notifications = 4`, filled by the server.** `settings.arrangement()` sets it to `true` when absent. A turned-off choice is then saved as `"notifications": false`, which every earlier version reads as off. Rejected: an inverted `notifications_off` field, which earlier versions do not know.

**Which runs wait: `bool waits = 12` on `RunLine`**, set in `line()` for a waiting run without a child it waits for, and counted into `Waiting` by `surroundings()`. The banner and `notify()` use it, so count, banner and notification agree.

**Permission on Start.** `start()` calls `Notification.requestPermission()` before its first `await`, without awaiting it, when notifications are on and the permission is `default`. The bell currently reads the permission once: it must follow its changes, whoever asked. An answer other than `granted` (refused, or closed: `default`) saves `notifications: false`, from Start as from the bell, so nobody is asked twice and there is a way to say no.

**Banner.** Next to `LinkState` in `app.tsx`, above the screen. It shows the first line of `runs` with `waits` that is not the run on screen; "+N" counts the other such lines. The run name is the title, the question is `status`. Answer and the notification click share one function, `openRequest`: `go` to the run, and its request card takes the focus once it is there, however long the run takes to show; a run shown without any request is forgotten. Not shown when `link` is not `open`. `Banner` keeps what it last said while it folds back, and that content is `inert`.

**Tab icon.** A `<link rel="icon">` of `index.html`, to which `App` gives an inline SVG `data:` URI once the theme is applied. Orange while `waiting > 0` and `link` is `open`. Colours are those of the theme of the page.

**Look (design C, "orange thread").** New token `--on-you`: black in the dark theme, white in the light one. All text and icons on solid `--you` below use it.

- Banner: 4px `--you` top edge; background `--you` at 10% over the page background; 1px `--border` bottom edge; 10px right padding; 12px gaps; no left padding.
  - Left: solid `--you` label with the hand icon (7px gap) and "Claude needs you", weight 600, no wrap, padding 4px 14px 8px 12px, stuck under the top edge, only its bottom-right corner rounded (12px).
  - Middle, vertically centred, 8px vertical padding: run name in bold, " · ", start of the question, one truncated line taking the remaining width. Then "+N" at 12px when other runs wait.
  - Right: "Answer", transparent with a 1.5px `--you` border and `--you` text, 13px, weight 600, radius 7px, padding 4px 12px.
- Request card: 2px `--you` border, radius 12px, `--card` background, 12px top margin. The label does not span the width: a solid `--you` tag straddling the top border, 10px from the left, hand icon (7px gap) and "Claude needs you", 12px, weight 600, radius 7px, padding 3px 10px, pulled up by 13px. It replaces the small hand beside the title; title, details and answers below are unchanged. Every kind of request uses it. `overflow-hidden` goes so the tag is not clipped; the rounded corners must still clip the hover of the options.
- Terminal card: the same, with the terminal icon. Its "Answer in the terminal" heading and text stay.
- Run top bar: the words "waiting for you" become a solid `--you` pill, radius 6px, padding 2px 9px, weight 600. Its colour and padding transition in 300ms.
- Tab icon, 24x24 view box: waiting is a `--you` disc (radius 11) with a centre dot (radius 4) in `--on-you`. At rest it is a `--work` square (corner radius 6) with the app logo in the page background colour: `translate(3 3) scale(.75)`, stroke width 2.4, rect (3,3,8x8,r2), path `M7 11v4a2 2 0 0 0 2 2h4`, rect (13,13,8x8,r2).
- Motion: the banner and card keep their existing entrance; nothing loops; with reduced motion, neither slides.

**Links of the editor reached with the keyboard.** The banner pushes the canvas down, so a focused link could end up out of it. The view glides to a link that is not whole in the canvas, on any side, and to any link reached during such a glide.

## Risks / Trade-offs

- A session still running the previous version may turn notifications back on, as long as it stays open → accepted.

- Old "off" choices are lost at upgrade → stated in the proposal; one click on the bell.
- Without the permission, or with the page closed, there is no system notification → the icon and banner remain while the page is open.
- The permission holds for one address: a second session open at once has its own.
- Only runs of this session have a banner; other sessions keep their count in the sidebar.
- Runs started from Claude Code do not ask for the permission → the bell does.
- The calmest of the three designs, so the least visible from afar → accepted.

## Migration Plan

Nothing to migrate. **Going back to the previous version works:** the settings file keeps the same key and type. A saved `false` reads as off, `true` as on, and `RunLine.waits` is never saved. The one loss: an earlier version that saves the arrangement drops the `false` of a user who turned notifications off, so upgrading again turns them on.
