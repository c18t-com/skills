# c18t-com plugins

The [Claude Code](https://code.claude.com/docs) plugins of c18t-com, in one marketplace:

| Plugin | What it does |
| --- | --- |
| [review-diff](plugins/review-diff) | Complete review of a change by groups of topics, then proof of the findings with tests |
| [pr-review](plugins/pr-review) | Interactive review of a GitHub PR, in a local page |
| [ai-node-factory](plugins/ai-node-factory) | Draw a workflow and have your Claude session follow it step by step |

```sh
claude plugin marketplace add c18t-com/skills
claude plugin install review-diff@c18t-com
claude plugin install pr-review@c18t-com
claude plugin install ai-node-factory@c18t-com
```

The three plugins share one version. Release Please keeps a pull request open with the next one, worked out from the titles of the merged pull requests; merging it publishes the release. The `CHANGELOG.md` of a plugin stops at 0.8.0, before they were brought together.

To work on a plugin, start Claude Code in its folder.
