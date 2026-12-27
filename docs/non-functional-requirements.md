# Non-functional requirements

CC Graph must be invisible in cost. It adds no noticeable latency to tool calls or streaming, sends nothing off the machine but the question of an "Ask why" press, asks the engine for very little, and never breaks a session when it fails.

"From" names the milestone in which a requirement starts to be enforced in CI. Every requirement is verified before v1.0.

## Performance

| ID | Requirement | Checked by | From |
| --- | --- | --- | --- |
| NFR-P1 | A `tool.call` hook's own time is under 10 ms median and under 50 ms at p99, with 60 nodes in the graph | Benchmark: 200 calls from the reference session through `$.tool.call` with an instant tool beneath, against a baseline of the same call under a tool the plugin's matcher skips (a test cannot unload the plugin) | v0.1 |
| NFR-P3 | A `ui.render` of 60 nodes and 120 edges builds its tree in under 50 ms, on each surface, and the pointer layer makes it at most a quarter longer. Each frame of the light over that graph is made in the same time, and so is a redraw after a wheel tick where it scrolls (F17-AC13) | Benchmark through `$.ui.mount`, and up to each `$.ui.blit` | v0.2 |
| NFR-P4 | Layout and `git` never run inside `ui.render` or on a hook's return path. Redraws come from `$.state` writes and the engine's own redraw rate, and from one `$.ui.invalidate`, for what the pointer layer changes that is no state of the conversation (F10): who has the keyboard, the layer or the prompt, and on the desktop which file is under the pointer and how large the app's text is | Event test: a `tool.call` that changes a file returns before any `process.run` is raised; source scan for `ui.invalidate` call sites; code review | v0.2 |
| NFR-P5 | All of CC Graph's `$.state` stays under 1 MB of JSON after the 500-call fixture | Size test | v0.1 |
| NFR-P6 | `git` runs one process at a time, at most once per changed path per turn for `grep`, once per turn, per `Bash` call that is not read-only, and per burst of Claude's own changes for `status` (each with one `rev-parse HEAD`, and one `diff` when `HEAD` moved), per file a `Bash` call creates or changes for `diff --numstat` (F07-R23, at most 20 per call), and for `ls-files` once for all the files read or changed since the last run whose imports aren't open (F06-R6), with at most 500 paths, beyond which it lists all files, plus once per `grep` whose hits another file could explain (F07-R3), each with a 5 second timeout | F06 and F07 tests counting `process.run` | v0.3 |

## Privacy and security

CC Graph sees the most sensitive things in a session: file contents in tool results. It keeps what it learned about the files, not what is in them (NFR-S2), in memory, on the machine, for the length of the conversation.

| ID | Requirement | Checked by | From |
| --- | --- | --- | --- |
| NFR-S1 | The hooks module calls only these `$` methods: `$.agent.list`, `$.clock.after`, `$.clock.now`, `$.command.register`, `$.model.fork`, `$.process.run`, `$.prompt.fill`, `$.session.cwd`, `$.session.surfaces`, `$.session.usage`, `$.state.get`, `$.state.set`, `$.tool.register`, `$.ui.blit`, `$.ui.invalidate`, `$.ui.log` (only with `{ to: 'debug' }`), `$.ui.open`, `$.ui.resolve`, `$.ui.toast`. In particular no `$.http`, `$.store`, `$.fs`, `$.env` or `$.session.send` | `check-calls.mjs`: the `calls:` line of `claude plugin validate --json` is a subset of the allowlist | v0.1 |
| NFR-S2 | No line of a file that Claude read or wrote with its tools is kept or sent anywhere, `$.state` included. Of text, `$.state` holds only the first line of a command that changed a file, cut to 60 characters, a subagent's type and short task, and the last side answer. The first and the last may quote code | NFR-S1, plus event tests that replay the reference session, press every key and search each call the mod makes | v0.4 |
| NFR-S3 | No telemetry: no hook on `telemetry.*`, and no data leaves through any `$` call but the question of an "Ask why" press (NFR-S6) | `check-calls.mjs` reads the `hooks:` line | v0.1 |
| NFR-S4 | `$.process.run` runs only `git` and the person's configured editor command, always as an argument list, never through a shell. Values substituted into the editor command never split into extra arguments | Source scan for `process.run` call sites; F14-AC6 | v0.3 |
| NFR-S5 | `git` runs read-only: `rev-parse`, `status`, `grep`, `ls-files`, `diff --name-status`, `diff --numstat`, with `GIT_OPTIONAL_LOCKS=0` so it never takes the index lock. (Claude Code also runs `git` from mods with repository hooks off.) | Source scan of the `git` argument lists | v0.3 |
| NFR-S6 | `$.model.fork` is called only from the "Ask why" press handler, which the card's button runs and a `w` that the pointer layer posts (F10); one press is one call, and no other model call exists. `$.session.usage` is never called with `breakdown: 'full'`, which sends one token-count request per file | Source scan; F11-AC4; F10-AC10; F04-AC3 | v0.1 |

### Threat model

- **What CC Graph could leak.** Paths, the start of a command, a subagent's task and the last side answer. NFR-S1 leaves it no disk to write to and one channel off the machine: the question an "Ask why" press sends to Claude, which names the selected file and its turns.
- **Other installed mods.** Any plugin can read another's `$.state` values. That exposes nothing new: any mod can already hook `tool.call` and `turn.step` and see the same data first-hand.
- **Commands it runs.** Only read-only `git` and the editor command the person configured, by argument list (NFR-S4, NFR-S5). File paths come from tool results and could be crafted by a repository; substituting a path never creates a new argument or picks the program, the editor receives it absolute, so it can't pass for an option, and `git` receives paths after `--`.
- **What people can verify.** `claude plugin validate` on a clone prints every event CC Graph hooks and every `$` method it calls, before installing. The README shows that list.

## Robustness

| ID | Requirement | Checked by | From |
| --- | --- | --- | --- |
| NFR-R1 | Every gating hook has a pass-through `.catch`, so a failure in CC Graph never changes what Claude Code does | `check-calls.mjs`: every `gatingHooks` entry of `validate --json` has `hasCatch: true` | v0.1 |
| NFR-R2 | A failing non-gating hook shows nothing beyond the debug log, and the next event works normally | Fault-injection event test | v0.1 |
| NFR-R3 | CC Graph works without `git`, outside a repository and in an empty folder | F07-AC4 | v0.3 |
| NFR-R4 | CC Graph coexists with other pane mods: its own pane id, matchers that never select another plugin's pane | UI test with a second inline plugin drawing its own pane | v0.1 |
| NFR-R5 | Parallel tool calls never lose a write | Event test: 10 concurrent `Read` calls give 10 nodes | v0.1 |
| NFR-R6 | A hot reload keeps the graph, and the module rebuilds its own variables at the `session.start` that follows | Event test raising `session.start` twice | v0.1 |

## Compatibility

| ID | Requirement | Checked by | From |
| --- | --- | --- | --- |
| NFR-C1 | Works on Claude Code v2.1.352 or later. CI runs that oldest version and the newest, and both must pass | CI matrix; `check-calls.mjs`: every place names the version of the manifest (F18-AC1) | v0.1 |
| NFR-C2 | Draws the graph where the surface's element table has `Raster` (terminal) or `Svg` (desktop), and the list everywhere else. Surfaces that draw no mod output today (the VS Code chat panel, remote surfaces) still run every hook without error | UI tests looping over `terminal`, `desktop`, `vscode`, `mobile` | v0.1 |
| NFR-C3 | In sessions where nothing draws (`claude -p`, the Agent SDK), hooks run without error and `/graph` answers with a short text summary instead of a pane | Event test with no surface attached | v0.1 |
| NFR-C4 | Paths behave the same on macOS, Linux and Windows (I4) | Unit tests over path fixtures from each platform | v0.1 |
| NFR-C5 | In a real terminal the graph is on the screen when it opens, under the pointer and after the pointer has left, above the prompt (100 × 44, and in a low window of 100 × 34) and beside the conversation (160 × 45). Above the prompt it has more rows than the pane, and the wheel shows each file (F17) | `terminal-check.py`, on the versions of NFR-C1 | v0.5 |

## Accessibility

| ID | Requirement | Checked by | From |
| --- | --- | --- | --- |
| NFR-A1 | Color never carries meaning alone: a glyph shape and a badge word carry every state and change | UI review checklist; UI test reading glyphs and badges | v0.1 |
| NFR-A2 | Every action has a key, listed in the key map of F08. Every key in the map is pressed by a UI test | UI tests | v0.1 |
| NFR-A3 | The list view carries every fact the graph shows, so the graph is never the only way to learn something | UI test comparing graph facts with list rows on the reference session | v0.2 |
| NFR-A4 | The desktop `Svg` carries an `alt` that summarizes the graph: counts by state, changes and blind spots | UI test | v0.5 |
