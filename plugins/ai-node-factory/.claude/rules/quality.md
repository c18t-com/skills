# Quality: a check decides, not a sentence

- Run the right checks at the right time, each one once, and again only after a change:
  - while working, only the tests of what you are changing, by name: `mise exec -- go -C server test . -run '<Test>/<scenario>'`, `mise run e2e e2e/<file>.spec.ts -g '<scenario>'`;
  - once a task is done, `mise run check` (less than a minute): everything but the tests in a browser. If the page or what it receives changed, add the files of `e2e` about it;
  - once, on the final code before a PR, `mise run check:all` (about 3 minutes): everything that ci runs.
- After a failure, run again only what failed, then go on. The git hooks run the fast checks before a push, and ci runs everything on the PR.
- A test never writes a program or a script to run it: macOS looks for viruses in each new one, one after the other, and the tests wait. Share one, like `server/fakeclaude/browser.sh`.
- A check that fails is right until proven otherwise: fix the code. Never lower a limit, add an exception, silence a line (`eslint-disable`, `@ts-ignore`, `//nolint`) or skip a hook (`--no-verify`) to get through. If the check itself is wrong, say why and let the developer decide.
- When a mistake comes back, turn it into a check, whose message says what to do instead. Write a rule here only when no tool can decide.
- The tests go through at least 95 % of the logic of each Go package, and `mise run test:server` lists the lines left out. The number is only a net: a line that runs without anything being checked is not tested.
- A test must fail when the code is wrong. Do not break the code by hand to prove it, and do not run `mise run mutation` while working: ci runs it every Monday, never on a PR, and lists on the page of the run the changes that no test sees.
- The linters limit the length of files (600 lines) and the size, nesting and complexity of functions. Past a limit, split by topic, one reason to change per file, never at an arbitrary line: a cut that forces the reader to open both halves is worse than a long file.
- `mise run fuzz` tries random commands, files and changes on the server; ci does it every Monday, never on a PR. What it finds is written in `testdata/fuzz`: commit it with the fix, every run of the tests then tries it again. New code that reads what comes from outside gets its own `Fuzz` test, added to this task.
