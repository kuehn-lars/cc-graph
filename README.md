<div align="center">

<img src=".github/assets/header.svg" alt="cc-graph: see what Claude knows" width="100%">

<br><br>

[![Version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fkuehn-lars%2Fcc-graph%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version&prefix=v&style=plastic&color=D97757&logo=semver&logoColor=white)](CHANGELOG.md)
[![Claude Code](https://img.shields.io/badge/Claude_Code-%E2%89%A5_2.1.352-D97757?style=plastic&logo=claude&logoColor=white)](https://code.claude.com/docs/en/plugins/mods/overview)
[![CI](https://img.shields.io/github/actions/workflow/status/kuehn-lars/cc-graph/ci.yml?branch=main&style=plastic&label=CI&logo=githubactions&logoColor=white)](https://github.com/kuehn-lars/cc-graph/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/kuehn-lars/cc-graph?style=plastic&color=8c8b86&logo=opensourceinitiative&logoColor=white)](LICENSE)

</div>

<br>

<samp>After a long turn, what does Claude still know, what did it change, and what did it miss? **cc-graph** is a [Claude Code mod](https://code.claude.com/docs/en/plugins/mods/overview) that draws the answer beside your conversation, live.</samp>

<br>
<img src=".github/assets/h-install.svg" alt="install" width="100%">

```text
/plugin install cc-graph --marketplace kuehn-lars/cc-graph
```

<samp>Then type **/cc-graph**, in the terminal or the desktop app's Code tab.</samp>

<samp>**Supported versions:** Needs Claude Code v2.1.352 or later. Every change is tested on that version and on the newest one. An older Claude Code isn't supported: run `claude update` first.</samp>

<samp>**Supported languages:** Import lines and blind spots (files that import a change and were never opened) work in TypeScript, JavaScript and Python. [More are planned](ROADMAP.md#next). Everything else, such as what Claude read and changed, works in every language. C# and Swift can't have import lines, because their imports never name a file.</samp>

<br>
<img src=".github/assets/h-the-pane.svg" alt="the pane" width="100%">

<img src=".github/assets/showcase.svg" alt="The cc-graph pane in the terminal, annotated: the timeline, the context window meter, files in context as filled boxes with size bars, partly read and never opened files, imports as arrows, a blind spot, a new, an edited and an unseen change, the now line and the legend" width="100%">

| <samp>key</samp> | <samp>what it does</samp> |
| :-- | :-- |
| <kbd>g</kbd>&nbsp;<kbd>l</kbd> | <samp>graph or list</samp> |
| <kbd>p</kbd>&nbsp;<kbd>n</kbd>&nbsp;<kbd>0</kbd> | <samp>a turn back, a turn forward, live again</samp> |
| <samp>click</samp> | <samp>open a file's card (desktop app and fullscreen terminal); in the list, press <kbd>1</kbd> to <kbd>9</kbd></samp> |
| <samp>wheel</samp> <kbd>page&nbsp;up</kbd>&nbsp;<kbd>page&nbsp;down</kbd> | <samp>scroll a graph that is higher than the pane; until you do, it follows Claude, and <kbd>/cc-graph</kbd> makes it follow again</samp> |
| <kbd>m</kbd>&nbsp;<kbd>w</kbd>&nbsp;<kbd>o</kbd>&nbsp;<kbd>x</kbd> | <samp>on the card: put the file into your prompt, ask Claude why it touched it, open it in your editor, close the card</samp> |
| <kbd>ctrl+x</kbd>&nbsp;<kbd>tab</kbd> | <samp>from the prompt back to the pane; <kbd>esc</kbd> closes it</samp> |

<samp>The settings are in **/config**.</samp>

<br>
<img src=".github/assets/h-privacy.svg" alt="privacy" width="100%">

- <samp>**It only watches.** It changes nothing Claude does and writes no file.</samp>
- <samp>**Nothing leaves your machine** unless you press <kbd>w</kbd>, which asks Claude one question.</samp>
- <samp>**It keeps no file contents**, only paths, sizes, counts, the start of a command that changed a file, what a subagent was asked to do, and the last answer to <kbd>w</kbd>. All of it is gone when the conversation ends.</samp>
- <samp>**It runs two programs:** read-only git, and your editor when you press <kbd>o</kbd>.</samp>

<samp>CI fails if the code does [more than that](docs/non-functional-requirements.md#privacy-and-security).</samp>

<br>
<img src=".github/assets/h-roadmap.svg" alt="roadmap" width="100%">

<img src=".github/assets/roadmap.svg" alt="Roadmap: v0.1 to v0.5 have shipped, the latest with the desktop app, the pointer and the timeline. Next is v1.0, ready for everyone" width="100%">

<samp>What each release brings is in [ROADMAP.md](ROADMAP.md).</samp>

<details>
<summary><samp><b>develop</b></samp></summary>

<br>

<samp>Specs are GitHub issues, and [#18](https://github.com/kuehn-lars/cc-graph/issues/18) says what is next. Agents start at [AGENTS.md](AGENTS.md).</samp>

```sh
git config core.hooksPath .githooks # once per clone: no commits on main, no private text pushed
claude --plugin-dir .          # run with the mod loaded (use a copy of fixtures/sample-app)
scripts/check.sh               # every check a pull request has to pass (needs Python 3, and gh, signed in)
scripts/check.sh 2.1.352       # the same on the oldest supported version
```

</details>

<br>

<div align="center">
<samp><a href="LICENSE">MIT</a> © 2026 Lars Kühn · built with and for <a href="https://claude.com/claude-code">Claude Code</a></samp>
</div>
