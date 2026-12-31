# AI Node Factory

Draw a workflow, and have your Claude Code session follow it step by step.

Steps written in a `CLAUDE.md` or a skill are advice that Claude may drift from. Here the workflow is a drawing that the session has to follow: it receives one step at a time, and what a step does not allow is refused.

- **Draw it** by hand, or describe it to Claude, which adds the steps in front of you.
- **Run it** on a request. The page shows where Claude is, what it does, and what it waits for from you.
- **Answer in the page**: questions, commands to allow, files to read, approvals.

## Installing

You need [Claude Code](https://code.claude.com/docs) 2.1.336 or later (tried with 2.1.358), on macOS, Linux or Windows. In a terminal:

```sh
claude plugin marketplace add c18t-com/skills
claude plugin install ai-node-factory@c18t-com
```

To get a new version later: `claude plugin update ai-node-factory@c18t-com`.

## First workflow

1. In Claude Code, type `/ai-node-factory:start`. The page opens in your browser.
2. Open **Workflows**, then create one, or open one of the examples.
3. Describe it in the conversation, for example "Write a plan, wait for my approval, then build the feature and run the tests". Claude can change everything there, groups and places included, or create another workflow: one click undoes what it changed in the open one, and a new one is deleted from the list. You can also add steps by hand, and undo anything. The trash button of the conversation empties it, with 8 seconds to undo, and Claude starts over on this workflow. The emptied messages stay on your disk for at least a day, and in the Claude Code session until `/clear`.
4. Go back to **Home**, choose the workflow, write your request and start it.

Click a step, on the map or in the conversation, to see its settings and everything Claude did there: open a file it read, the changes of an edit, or the output of a command.

While sub-agents of Claude work, each one has a small node beside the step, with its name and what it does: the first three, then how many others. The step keeps one line for each in the conversation: in progress, done or interrupted.

During a run, ask for a document whenever you want one, for example "Show me the results in a web page": it appears in the conversation, and opens in place of the map.

Once a run of a workflow has ended, **Improve from runs**, in the editor, asks Claude for improvements: it reads the last 10 ended runs from every project, with their times, failures, what you said there, and the tokens and estimated cost of each step. It proposes at most 3, and changes nothing until you say which ones.

**Stop** ends a run, or an answer of Claude about a workflow: what is being done ends, and nothing more is. The button next to what Claude wrote, or to the output of a command, copies it. Delete the runs you no longer need one by one, or all those that are over with **Delete all**: you can undo it.

**No limits**, next to **Start** and at the top of a run, lets Claude run any command and change any file without asking you, whatever the steps say. It is for this run only, and ends with the session. Your approvals and the questions of Claude still wait for you.

Keep the terminal open: the session works there, and the page stops with it. While Claude waits for the page, you can still write in the terminal.

Nothing runs in a session until you start the skill there. **Sessions**, in the sidebar, lists those where you did: what each one is on, which ones wait for you, a click to go to its page, and a button to stop one.

When a run waits for you, the icon of the tab turns orange, and every screen but that of the run gets an orange banner whose **Answer** button leads to the request. When the page is not in front, you also get a system notification: they are on at first, your browser asks to allow them when you click **Start**, and the bell in the sidebar turns them off. Refusing or closing the question of the browser turns them off too.

The bar at the bottom of every screen tells whether the server is there, what Claude is doing and how many runs wait for you. Click **Connected** for the details of the server, or the number of runs for the last 7 days. **Home** shows both. These figures come from the runs saved on your machine for the folder where you started Claude Code, and for the other worktrees of its repository: a run you delete no longer counts, nor do those of a worktree you remove, and nothing is sent anywhere.

| Step         | What it does                                                                            |
| ------------ | --------------------------------------------------------------------------------------- |
| Claude       | Works from your instructions, with the files, commands, model and memory that you allow |
| Check        | Runs commands, and goes one way or the other on their result                            |
| Intersection | Claude chooses a path from your conditions, and asks when in doubt                      |
| Approval     | Waits for you                                                                           |
| Run workflow | Runs another workflow                                                                   |

**Settings**, next to the name of a workflow, holds what all its Claude steps follow: model, permissions, skills. A step can still choose otherwise.

Workflows and runs are kept in `~/.ai-node-factory`, on your machine only. A run keeps the changes of each edit and the end of what each command wrote, up to 20 KB: secrets that a command prints are kept too. It also keeps the tokens and the estimated cost of each step. A deleted run leaves the disk for good when a later session opens, once it is more than a day old. Share a workflow by exporting its file. The commands of an imported one wait for you to accept them.

## Limits

- It works with Claude Code only, and needs its [mods](https://code.claude.com/docs/en/plugins/mods/overview): an organization can turn them off.
- A session does one run at a time. Open another session to do two at once.
- The path is enforced on what Claude does with its tools. The quality of the work inside a step is still up to Claude.
- An accepted command can write any file. When a step limits its files, each command is put to you first, except those that you listed.
- With **No limits**, a command can reach your whole disk. What the settings of Claude Code forbid stays forbidden, its sandbox still applies, and a removal that worries it is refused.
- The page only answers on your machine, at the first free port from 47600: the next session finds the same address, where your browser already allows notifications. Each session open at the same time has its own, which the browser asks about once.

## Working on it

[mise](https://mise.jdx.dev) brings the right versions of everything. Run it from `plugins/ai-node-factory`.

```sh
mise trust && mise install
mise run install   # packages, and the browser of the tests
mise run hooks     # once per clone: keep main safe, and run the fast checks before a push
mise run check     # every check but the tests in a browser, in less than a minute
mise run check:all # every check, as in CI
mise run trial     # a real Claude follows a path and draws a dozen workflows, on your account
```

To use the plugin as built from the source, run `mise run build:here`, then start Claude Code in a project with `claude --plugin-dir /path/to/skills/plugins/ai-node-factory/plugin`.

Releases are made by [Release Please](https://github.com/googleapis/release-please). It keeps a pull request open with the next version and its changelog, worked out from the titles merged since the last one: `fix:` for a patch, `feat:` for a minor. Merging it publishes the version.

Dependabot updates the packages every week, and its pull requests merge by themselves once the checks pass. The `tools` workflow does the same for the tools in `mise.toml`, except that a person merges their major versions.

`mise tasks` lists the others. What the product does is written in `openspec/specs`, and every scenario there has its test.

## License

[MIT](LICENSE)
