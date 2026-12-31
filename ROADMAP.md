# Roadmap

<img src=".github/assets/roadmap.svg" alt="v0.1 to v0.5 have shipped, the latest with the desktop app, the pointer and the timeline. Next is v1.0, ready for everyone" width="100%">

Each release answers one more question about what Claude is doing. There are no dates. What is being worked on right now is in [#18](https://github.com/kuehn-lars/cc-graph/issues/18).

## Next

**v1.0: Ready for everyone.** It brings no new features.

- [ ] Every [requirement](docs/non-functional-requirements.md) checked once more
- [ ] CC Graph in [Anthropic's plugin directory](https://claude.ai/directory), where people find it without knowing this repository

**v1.1: More languages.** Import lines, and the files that import a change and were never opened, also in Vue, Svelte, Java, Kotlin, C, C++, Rust and Go ([#81](https://github.com/kuehn-lars/cc-graph/issues/81)). Today they work in TypeScript, JavaScript and Python.

## Shipped

| Release | The question it answers | How |
| --- | --- | --- |
| **v0.5** | What happened, and can I click it? | A step back turn by turn, files to point at and click, the graph in the desktop app, and scrolling in a small terminal window |
| **v0.4** | Why did Claude touch this file? | A card for each file, with a key to ask |
| **v0.3** | What did Claude miss? | Files that import a change and were never opened, and changes made behind its back |
| **v0.2** | How do the files hang together? | The graph, with the imports between files |
| **v0.1** | What does Claude still know? | The list of files in context, and what compaction took |

The details are in the [changelog](CHANGELOG.md).

## Maybe later

- Only the files of the subagent you are looking at
- A sharper graph in terminals that can show images

Not planned: code intelligence, network access, exact token counts, history across conversations, and anything that changes what Claude sees, such as a tool to log its decisions.
