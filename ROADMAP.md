# Roadmap

<img src=".github/assets/roadmap.svg" alt="v0.1 to v0.4 have shipped. Next is v0.5 with the desktop app, the pointer and the timeline, then v1.0, ready for everyone" width="100%">

Each release answers one more question about what Claude is doing. There are no dates. What is being worked on right now is in [#18](https://github.com/kuehn-lars/cc-graph/issues/18).

## Next

**v0.5: What happened, and can I click it?** Everything in it is built. What is left is the release.

- [x] Step back through the conversation turn by turn
- [x] Point at a file to light it up, click it to open its card, in the fullscreen terminal and in the desktop app
- [x] The graph in the desktop app
- [x] A graph that scrolls when the terminal window is too small for it

**v1.0: Ready for everyone.** It brings no new features.

- [ ] Every [requirement](docs/non-functional-requirements.md) checked once more
- [ ] CC Graph in [Anthropic's plugin directory](https://claude.ai/directory), where people find it without knowing this repository

## Shipped

| Release | The question it answers | How |
| --- | --- | --- |
| **v0.4** | Why did Claude touch this file? | A card for each file, with a key to ask |
| **v0.3** | What did Claude miss? | Files that import a change and were never opened, and changes made behind its back |
| **v0.2** | How do the files hang together? | The graph, with the imports between files |
| **v0.1** | What does Claude still know? | The list of files in context, and what compaction took |

The details are in the [changelog](CHANGELOG.md).

## Maybe later

- Only the files of the subagent you are looking at
- A sharper graph in terminals that can show images
- Imports for more languages than TypeScript, JavaScript and Python

Not planned: code intelligence, network access, exact token counts, history across conversations, and anything that changes what Claude sees, such as a tool to log its decisions.
