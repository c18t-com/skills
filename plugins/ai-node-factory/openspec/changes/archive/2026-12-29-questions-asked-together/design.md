# Design

## Context

See proposal.md - Why. `claudeText` in `server/run/give.go` gives the rules of a step, with "To ask the developer something, call ask." when questions are allowed.

## Goals / Non-Goals

**Goals:** fewer interruptions in every workflow, without editing each step.

**Non-Goals:** changing how a request is shown or answered.

## Decisions

**One more sentence in the rules of the step.** Rejected: writing it in the instructions of each step of each workflow, which would be repeated and forgotten in new ones.

## Risks / Trade-offs

- It is an instruction, not a guarantee: Claude may still ask in the middle.
- An answer that comes late may undo some work → only what does not depend on it is done before.

## Migration Plan

Nothing to migrate, nothing new is saved.
