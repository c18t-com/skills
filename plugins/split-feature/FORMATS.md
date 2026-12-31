# Format of the files

`sf.py next` checks all of this and names each error. A complete example is in
`example/`.

| File | Written by |
|---|---|
| `workflow.json` | you, with the user's answers |
| `scan.json`, `impact.json` | the program; you add the note on each file |
| `spec.json`, `plan.json` | you |
| `state.json` | the program only |
| `spec.md`, `tickets.md`, `tickets.html`, `tickets.csv`, `tickets.json` | the program only, overwritten at each run |

## workflow.json

- `answers`: one value per question of the interview.
- `history`: at least 5 shipped tickets to replace the guessed speed,
  `[{"weight": 9, "days": 3}]`. Weigh them with the rules below; days include
  the fixed cost.
- `override`: to impose `cap`, `min` or `group`, with `because`.
- `effort`: to change the points of an effort code, `{"data_migration": 8}`.

## spec.json

```json
{
  "feature": "Approve a batch",
  "answers": {
    "T2.1": {"status": "ok", "source": "user", "text": "Quality managers"},
    "T6.3": {"status": "ok", "source": "code", "text": "Orders are approved the same way", "refs": ["src/orders.py:42"]},
    "T7.2": {"status": "n/a", "source": "user", "text": "Ten batches a day, no constraint"},
    "T8.3": {"status": "open", "text": "Training plan unknown", "who": "QA"}
  },
  "more_questions": [{"question": "...", "who": "...", "answer": "...", "source": "user"}],
  "actors": ["quality manager"],
  "data": [{"name": "batch", "new": false}, {"name": "audit entry", "new": true}],
  "rules": [
    {"id": "R1", "title": "Approve", "text": "A quality manager approves a finished batch.",
     "criteria": [{"id": "AC1.1", "given": "a finished batch", "when": "the manager approves it", "then": "its status is Approved"}]}
  ]
}
```

- `source`: `user`, `document`, `code` (with `refs`), `assumed`. The step says
  which ones each question accepts.
- `data`: the groups of information the feature handles. One name per thing,
  the same everywhere: the weights depend on it. `new`: does not exist yet.
- A criterion with a vague word ("fast", "several", "correctly") is refused.
  Give the number or the visible fact. If the word is exact here, say why in
  `exact_because`.

## plan.json

```json
{
  "pieces": [
    {"id": "D", "title": "Approve the batch", "covers": ["AC1.1"],
     "moves": [{"move": "E", "data": "decision"}, {"move": "R", "data": "batch"}, {"move": "W", "data": "batch"}, {"move": "X", "data": "message"}],
     "effort": ["concurrency"],
     "creates": ["approval service"], "uses": ["batch screen"],
     "files": ["src/batch.py", "new:src/approval.py"],
     "keeps": {"what": "A finished batch that nobody decided on still shows as Finished", "where": "src/batch.py:2"},
     "test": {"actor": "quality manager", "place": "batch screen"}}
  ],
  "contracts": {"approval API": "docs/api.md, section Approval"},
  "existing": {"batch screen": "ui/batch.tsx:12"},
  "titles": {"D+E": "Approve a batch with its audit trail"},
  "fields": {"D+E": {"Component": "Batches"}}
}
```

- **`moves`** (COSMIC, ISO/IEC 19761). `E`: data comes in from a person or
  another system. `X`: data goes out to them. `R`: read from storage. `W`:
  written to storage. The program counts 1 point per different (move, data).
  - Count groups of data, not fields. A batch and its test results are two.
  - Errors and confirmations: a single `X` of `message`, always available.
  - Nothing for data passed inside the program.
  - On something that exists, only the moves added, changed or removed.
- **`effort`**: what costs without moving data. Codes and points are in
  `data/effort.json`; never invent points.
- **`creates` / `uses`**: names of results (a service, a screen, a table). The
  program deduces the dependencies. `contracts`: results whose interface is
  already written, so that both sides can start. `existing`: results already
  in the code.
- **`test`**: who checks it, and where. Pieces with the same actor and place
  are proven in one session, and grouped if the workflow gains from it.
- **`files`**: existing files it changes, `new:` before those to be created.
- **`keeps`, `hidden`, `widens`, `removes`**: see below.
- **`cannot_cut`**: on a piece over the cap, why it cannot be cut.
- **`titles`, `fields`**: by ticket key, shown in `tickets.md` (`D+E`). A ticket
  of several pieces needs its title: what they give together.

## A ticket shipped alone breaks nothing

Every ticket may reach the users before the next one is started. Three ways to
make that true, per piece:

- **`keeps`**: required on a piece that changes an existing file or writes
  data that exists. `what`: one fact a tester can check, that was true before
  and is still true once this piece ships alone: "the list still shows every
  note". `where`: the line of the code, or of the test, that shows it today
  (`path/file:line`). It becomes a line and a test step of the ticket. Write
  the test that fixes what the code does today before changing it.
- **`hidden: true`**: the piece ships with nothing a user can reach (no
  button, no menu entry, no public route). Use it when the piece alone would
  mislead or put the users at risk, for example a refund without its limits.
  A visible piece must need it: that one opens the feature, last. Prefer this
  to a switch, which needs a tool and a ticket to remove it.
- **`widens` / `removes`**: when something that exists must change form (a
  column, a route, a function others call). One piece `widens` it: the old and
  the new form both work. The pieces that move to the new form use what it
  creates. A last piece `removes` the old form, under the same name: the
  program places it after, and refuses a plan where it is missing. It may
  cover no criterion.

A piece that only adds new files and new data needs none of these.

## impact.json

Once the plan holds, the program looks in the repository for the files that
hold the name of a file the plan changes, and that no piece changes. It lists
them in `impact.json`; you read each one and write beside it why it keeps
working as it is:

```json
{"files": {"src/contacts.py": {"src/export.py": "reads id, name and email: the three stay"}}}
```

A file that would stop working, or whose output would change (an order, a
column, a format), goes in the `files` of the piece that changes it, with its
`keeps`: the program then takes it off the list.
