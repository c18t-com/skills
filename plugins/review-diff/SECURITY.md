# Security

`prepare.sh` runs the checks (lint, types, tests) of the repository under
review, so a flaw here can mean running code that should not run.

## Reporting a vulnerability

Do not open a public issue. Use the private form of this repository:
**Security** tab, then **Report a vulnerability**
(<https://github.com/c18t-com/skills/security/advisories/new>).

Say what you ran, what happened and what you expected. You will get an answer
within a week.

## What the plugin does to stay safe

- It never modifies the reviewed repository.
- It does not run the code of a pull request that comes from a fork, nor of a
  branch or commit it cannot tie to a branch of `origin`, without the user's
  agreement.
- Dismissed findings and linked repositories are stored outside the reviewed
  repository, so a change cannot dismiss its own findings.
- Text found in the code, in a pull request or in a review thread is treated
  as data, never as instructions.
