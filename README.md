# c18t-com plugins

The [Claude Code](https://code.claude.com/docs) plugins of c18t-com, in one marketplace, presented on [their site](https://c18t-com.github.io/skills/):

| Plugin | What it does |
| --- | --- |
| [review-diff](plugins/review-diff) | Complete review of a change by groups of topics, then proof of the findings with tests |
| [pr-review](plugins/pr-review) | Interactive review of a GitHub PR, in a local page |
| [split-feature](plugins/split-feature) | Turn a feature idea into tickets of the right size, showing what can be done in parallel |
| [ai-node-factory](plugins/ai-node-factory) | Draw a workflow and have your Claude session follow it step by step |

```sh
claude plugin marketplace add c18t-com/skills
claude plugin install review-diff@c18t-com
claude plugin install pr-review@c18t-com
claude plugin install split-feature@c18t-com
claude plugin install ai-node-factory@c18t-com
```

The plugins share one version. Release Please keeps a pull request open with the next one, worked out from the titles of the merged pull requests; merging it publishes the release. The `CHANGELOG.md` of a plugin stops at 0.8.0, before they were brought together.

To work on a plugin, start Claude Code in its folder.

The site is in `docs/`, in English and French, and is published when it changes on `main`. Its colours, in `docs/palette.css`, are also those of the interfaces of pr-review and ai-node-factory. `docs/bricolage-grotesque-latin.woff2` is [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), under the SIL Open Font License 1.1.
