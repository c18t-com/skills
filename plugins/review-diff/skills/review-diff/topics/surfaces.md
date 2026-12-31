# Topic: forgotten surfaces

Question: what **should have changed at the same time** and did not move?

A diff shows what was done. This topic looks for what is not in it: the
client that does not have the new method, the documentation that still
describes the old behavior, the command that does not offer the new option.

## Method

1. **List what the change adds or modifies that is visible**: route,
   parameter, field, command, option, setting, behavior described somewhere.
2. **Find the precedent.** Take a neighboring capability already in place (a
   sibling route, a field added earlier) and search for its name **in the
   whole repository** (`grep -r`). The list of files where it appears is the
   list of surfaces that a capability of this kind touches here: client, CLI,
   interface, MCP server, mocks and fixtures, documentation, help, API
   schema, configuration examples, migrations, translations, changelog, CI.
3. **Compare.** For each surface of the precedent, is the new capability
   there? Missing: it is a finding, unless the intent in the brief says it is
   intended.
4. **What has become false.** Look for the texts that describe what the
   change modified: README, comments, help messages, examples. A sentence
   that is no longer true is a finding.
5. **Settings and generated files.** A new and mandatory environment
   variable: is it in the configuration example, the CI and the deployment,
   and what happens without it? A generated file changed without its source,
   or the reverse?
6. **The callers.** A signature changed: do all the callers pass a real
   value, or an empty value put there so that it compiles?
7. **Repository rules** that tie surfaces together ("each route has a client
   method and a line in the README"): cite them.

## What you return

Each finding names the surface, the precedent that shows it was expected
(`file:line` of the precedent) and what is missing. The line cited at the top
of the finding is the place where the addition should be. Severity:
**important** when a repository rule requires it, when a text has become
false, or when the capability is unusable by one of the clients; **minor**
otherwise.

You do not judge what was written, only what is missing around it.
