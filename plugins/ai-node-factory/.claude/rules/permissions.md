---
paths:
  - "server/run/allow.go"
  - "server/hook*.go"
  - "server/web.go"
  - "server/sessions.go"
  - "server/tools.go"
  - "plugin/hooks/**"
---

# What Claude or a page may do

These files decide which commands run, which files change and who reaches the server. The tests can all pass while a hole is open.

- Compare exact text. Never work out what a command or a path means to a shell: it will understand it another way.
- When in doubt, ask the developer again.
- For each thing newly allowed, write the tests that try to get around it: something hidden before, after or inside (`;`, `$( )`, backquotes, line breaks, quotes, `..`, links), another folder, another step, another run, another agent.
- Before opening the PR, have the change reviewed for security (`/security-review`) and deal with each finding. Only then turn on auto-merge.
