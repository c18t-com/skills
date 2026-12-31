## Context

An action keeps its kind, its target, its outcome and its counts of lines. The hook after each tool already receives the output of a command and the changed lines of an edit, and drops both. The whole run is sent to the page at each change, and a run can have 500 actions.

The design that the developer chose, tried with the real library: the steps unfold in the thread, and files open in place of the map.

## Decisions

- **Outputs and changes are kept apart from the run**, as copies in its folder, like the versions of files. Sent within the run, 500 outputs of 20 KB would travel at each change. The page asks for one when the developer opens it, with a call `ReadAction`.
- **The page names an action, never a path.** The server looks the action up in the run, then opens its file through `os.Root` on the folder of the project. A page can therefore only read the files of its runs, and a link cannot lead outside.
- **An edit without kept changes gives the file as it is now**: an edit in progress, one that failed, or one of an older run. One rule covers the three.
- **The changes come from Claude Code** (`structuredPatch`), written as a unified diff. A new file, which has none, is a diff of added lines. Rejected: copying each file before and after, much heavier for the same result.
- **The output comes from two fields.** `tool_response` has `stdout` and `stderr` when a command succeeds. `error` has both, mixed, after a line `Exit code N`, when it fails. The documentation gives no complete example: the first task is to record both with a real Claude.
- **`@pierre/diffs` draws the files and the diffs.** It takes a patch as it is, follows light and dark, and loads each language on demand. It is loaded with the first file opened, not with the page. Rejected: `highlight.js` with our own diff, lighter (it would avoid most of the 13 MB) but with the drawing, the numbers and the changed words to write and maintain.
- **The view of a file stays in place from one file to the next.** Only its content is replaced, once the next one is read and highlighted: no `key` that builds the view again, no opening animation, no empty moment.
- **HTML and Markdown read by Claude are shown as text**, highlighted: the developer looks at code there. Files written for the developer keep their own view.
- **The settings are drawn as text, not as disabled fields.** They reuse the words of the editor. A run already keeps its workflow with what each step uses once it follows the workflow: nothing more is sent.
- **What is open survives a reload** as it does today: the open action in the address, the unfolded steps with the folded groups in the history of the browser.
- **The page takes the first free port from 47600**, instead of any port. A browser allows notifications for one address, port included: with a new port at each session, they were on in the settings and never shown. Sessions open at the same time take the next ports, each allowed once.
- **A server that refuses the secret of a hook is that of another session**, which took the address of one that was killed. The hook then acts as when nothing answers: changes stay refused, until the developer writes or resumes the session.

- **The run does not name its copies.** The versions before refuse a run with a field that they do not know, and would hide it: the name of a copy is worked out from the identifier of the action.
- **The end of a long output comes from the file that Claude Code names** (`persistedOutputPath`), since `stdout` stops after 30,000 characters. This name is only trusted from the tools that run commands, since another tool, such as that of an MCP server, answers what it wants, and only when it leads to where Claude Code keeps its outputs.
- **A page knows its session by its identifier.** When another one answers at its address, the page stops there and keeps what it shows.

## Risks

- A long output or a large file can slow the page: outputs are cut at 20 KB, and a file over 1 MB is refused with a message.
- The library draws in a shadow DOM: the automatic accessibility check covers a file and a diff, in light and dark.
- A thread with an unfolded step of 500 actions must stay within the limits of `e2e/speed.spec.ts`.
