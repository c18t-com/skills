# Design

## Context

The page receives the whole run at each change (`WatchRun`). `DrawnLink.followed` says that the run went through a link at some point, so it does not change when a loop takes the same link again. The page already knows that the run reached a step, even the same one, from the number of visits (`arrival` in `run-map.tsx`), and centers the map on it in 600 ms. React Flow owns the `transform` of the nodes. The approved prototype is proposal 2, "L'onde", at the pace "Plus lente".

## Goals / Non-Goals

**Goals:**
- Look like the approved prototype, in light and dark themes.
- Declarative: a wave is drawn from what the server sent, and cleans up after itself.

**Non-Goals:**
- A general system of animations for the map.
- Playing the passages that the page missed.

## Decisions

**The server names the link.** A `latest` field on `DrawnLink` marks the link by which the run reached its current step: the output of the visit before last, when it leads to the step of the last visit. When the run comes back to an intersection without following a link, none is marked and there is no wave. `canvas.Draw` already merges the links of a folded group, and merges this mark the same way. Alternative: compare two drawings in the page. Rejected: it misses the second pass of a loop, and works out in the page what the server knows.

**The number of visits starts the wave.** The page keeps the number of visits that it had when it opened: no wave until it changes. This number is the React `key` of the elements of the wave, so a new passage replaces the one under way, and several steps received together give one wave.

**CSS keyframes, no library.** Every part is an element added on top of what exists, with one shared start and its own delay:

| Part | Drawn by | Start | Length |
| --- | --- | --- | --- |
| Green disc from the check mark, clipped to the card | step left | 0 ms | 1240 ms |
| Green line that draws itself and swells to 9 px | link | 260 ms | 1280 ms |
| Disc from the entry, clipped to the card | step reached | 940 ms | 1520 ms |
| Ring of brighter dots, 60 to 430 px around the card | map, below the steps | 940 ms | 2000 ms |

The discs use `transform` and `opacity`. The line uses `pathLength="1"`, so that a long way back takes the same time as a short link. The card dips by 3 px through an element inside the node, never the node itself, whose links must stay attached.

**The map moves with the wave.** Centering on the step reached takes 1400 ms instead of 600 ms when the run moves on, as in the prototype, or the view would be there before the wave. Any other centering keeps 600 ms.

**The state is never delayed.** Texts and icons change at once. Only the border and the turning light of the step reached fade in when the wave arrives, so that the light does not come before its cause.

**Reduced motion.** The existing rule in `index.css` stops every animation. The elements of the wave are invisible without their animation, so nothing else is needed.

## Risks / Trade-offs

- [The ring of dots animates a mask, which repaints] → One element of 960 px, for two seconds. Measure it in the speed tests; if it goes over 16 ms, replace the mask with a scaled ring over the dots.
- [The map moves while the wave plays] → Everything is drawn in the coordinates of the canvas, so it moves together. Look at it on a long way back.
- [The wave plays often in a fast run] → A new one replaces the previous one, and each passes only once.
- [`onlyRenderVisibleElements` leaves out a step far away] → Its part of the wave is not drawn. The others are.
