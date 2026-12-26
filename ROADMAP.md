# Roadmap

<img src=".github/assets/roadmap.svg" alt="v0.1 to v0.4 have shipped. Next is v0.5 with the desktop app, the pointer and the timeline, then v0.6 with decisions, then v1.0, ready for everyone" width="100%">

Each release answers one more question about what Claude is doing. There are no dates. What is being worked on right now is in [#18](https://github.com/kuehn-lars/cc-graph/issues/18).

## Next

**v0.5: What happened, and can I click it?**

- [x] Step back through the conversation turn by turn
- [x] Point at a file in the terminal to light it up, click it to open its card
- [ ] The graph in the desktop app, with the same pointer and click ([#33](https://github.com/kuehn-lars/cc-graph/issues/33))

**After that**

- A graph that scrolls when the window is too small for it ([#68](https://github.com/kuehn-lars/cc-graph/issues/68))
- **v0.6: What did Claude decide?** Its decisions, next to the files they shaped. Off unless you turn it on ([#35](https://github.com/kuehn-lars/cc-graph/issues/35))
- **v1.0: Ready for everyone.** Every [requirement](docs/non-functional-requirements.md) checked, and CC Graph in [Anthropic's plugin directory](https://claude.ai/directory), where people find it without knowing this repository

## Shipped

| Release | The question it answers | How |
| --- | --- | --- |
| **v0.4** | Why did Claude touch this file? | A card for each file, with its thinking, and a key to ask |
| **v0.3** | What did Claude miss? | Files that import a change and were never opened, and changes made behind its back |
| **v0.2** | How do the files hang together? | The graph, with the imports between files |
| **v0.1** | What does Claude still know? | The list of files in context, and what compaction took |

The details are in the [changelog](CHANGELOG.md).

## Maybe later

- Only the files of the subagent you are looking at
- A sharper graph in terminals that can show images
- Imports for more languages than TypeScript, JavaScript and Python

Not planned: code intelligence, network access, exact token counts, and history across conversations.
