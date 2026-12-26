# Data model

The graph is a handful of small records held in `$.state` for the conversation. A file node moves through six states, a separate change mark survives every move, and every reducer keeps the invariants below true at every version a reader can see.

## Entities

| Entity | What it is | Written by |
| --- | --- | --- |
| `FileNode` | One file and what Claude saw of it | F01, F02, F03, F06, F07, F15 |
| `Edge` | An import between two files, or a decision linked to a file | F06, F07, F12 |
| `Decision` | A choice Claude logged with `log_decision` | F12 |
| `CompactMark` | One main-loop compaction | F03 |
| `ThinkingNote` | An excerpt of one step's visible thinking and the files that step named | F05 |
| `MemoryNote` | One memory file in the context | F04 |
| `Fill` | The context window's real fill | F03 |
| `Agent` | A subagent's type and task, kept after the engine forgets it | F15 |
| `Snapshot` | What changed in the graph during one turn | F13 |
| `Why` | The side answer to "Ask why" about the selected file: on its way, its text, or why there is none | F11 |

## `$.state` contract

[`types/index.d.ts`](../types/index.d.ts) declares the contract; `plugin.json` names it under `types`, and `claude plugin validate` holds every key the module reads or writes to it. Every value is plain JSON. Each key is written on its own, so a key press never rewrites the graph and a layout pass never rewrites anything but positions.

## Node states

| State | Meaning | In context | Graph | List glyph |
| --- | --- | --- | --- | --- |
| `ghost` | Known to the graph, never opened (an import's other end, a decision's file, a mentioned PDF) | no | Dashed tag with three dots | `⋯` |
| `search` | Claude saw only search hits | the hit lines | Dotted outline, dotted ring | `◌` |
| `partial` | Read with a range, cut by the token cap, or edited without a read | part | Half-strength fill, half disc | `◐` |
| `read` | Read whole, written by Claude, mentioned by the person, or kept or re-attached by compaction | yes | Filled, disc | `●` |
| `compacted` | Was in context before a compaction and was not kept | summary only | Dashed outline without fill, ring, name dimmed | `○` |
| `unread` | Changed outside Claude's tools and never read | no | Dashed outline without fill, red ring with `!` | `!` |

`read`, `partial` and `search` form the in-context group. The Graph column is the vector graph's (F10): its sign, a shape of its own for each state, stands before the name, under it are the state in words and the size, along the bottom the size as a bar, and the change is on a chip in the terminal's words. The terminal graph (F09) draws a file in context as a filled box and any other as a dashed outline, each with its list glyph, its name, a word for its change and its size as a bar along the bottom; the fill, or the outline's colour, is the change's, and Claude's orange is the file it is working on. A ghost is a tag without a box. A node no main-loop event touched is drawn in the vector graph with a second, dotted outline, and its list row says "agent" ("subagent only", F15). Decisions are violet diamonds `◆` (F12); memory files are squares `■` in their own cluster (F04).

## Changes

`change` is its own field and survives every state transition.

| Change | Meaning | Ring | Badge |
| --- | --- | --- | --- |
| `edited` | Changed by `Edit`, `NotebookEdit`, or a `Write` over an existing file | amber | `edited +3 −1` |
| `created` | Created by a `Write` whose result was `type: 'create'`, or by a shell command (`git` shows it new) | green | `created +12` |
| `deleted` | Deleted by a shell command (`git` shows it deleted, or an untracked file gone) | red | `deleted` |
| `external` | Changed outside Claude's tools, and Claude Code showed Claude the change | grey | `changed` |
| `blind` | Changed outside Claude's tools, and Claude was not shown it | red | `changed unseen` |

## Transitions

| Event | From | To | Spec |
| --- | --- | --- | --- |
| Whole text `Read`; image, PDF or notebook `Read`; `Write`; whole `@` mention; file re-attached after compaction | any | `read` | F01, F03 |
| Ranged or token-capped text `Read`; `@` mention of a line range | any but `read` | `partial` | F01 |
| `Read` answered `file_unchanged` | any | unchanged | F01 |
| `Edit`, `NotebookEdit` | any | unchanged (a new node starts `partial`) | F01 |
| Search hit | new, `ghost`, `compacted`, `unread` | `search`, hits and tokens from this call | F02 |
| Search hit | `read`, `partial`, `search` | unchanged, hits added (a `search` node's tokens too) | F02 |
| Main-loop compaction that stands | `read`, `partial`, `search` touched by the main loop, whose read was not kept | `compacted` | F03, F15 |
| Shell change seen by `git` | new, `ghost` | `unread` | F07 |
| Shell change seen by `git` | any other | unchanged; `change` `created`, `deleted` or `blind` (F07-R6), `edited` when the command names the file (F07-R17) | F07 |
| Shell read: `cat`, `bat`, `nl` of a whole file | any | `read` | F07-R19 |
| Shell read: `head`, `tail`, `sed -n`, or a persisted output | any but `read` | `partial` | F07-R19 |
| Import found; decision names a file; `@` mention of a PDF by reference | new | `ghost` | F06, F07, F12, F01 |
| The last import of a file nobody opened is gone, or led to another file | `ghost` | removed | F06 |
| `/clear`, `/resume`, `/branch` | any | removed (the graph starts empty) | F03 |

## Invariants

Every reducer keeps these true. Each has a test, named by its ID, in the event tests.

1. **I1** The meter sums `tokens` over main-loop nodes in the in-context group. Nodes with `tokens: null` are counted ("+3 unknown"), never summed as zero. Memory files are shown beside it, not in it.
2. **I2** `change` is `created` only after a `Write` whose result was `type: 'create'`, or a shell command that created the file (F07-R6). Later edits keep `created`.
3. **I3** Every edge's endpoints exist: a file node or a decision. A missing file endpoint is added as a `ghost`.
4. **I4** One node per normalized path. Paths inside the conversation's working directory (from `session.start`) are stored relative to it; others stay absolute. Normalization is lexical: `\` becomes `/`, `.` and `..` segments are resolved, repeated separators collapse, a Windows drive letter is lower-cased. Symbolic links are not resolved, because the mod reads no file system ([ADR 0002](adr/0002-no-file-reads.md)). A path under `.claude/worktrees/‹name›/` inside the working directory names the file after that prefix (F15-R9).
5. **I5** The graph holds at most `maxNodes` file nodes (F14, default 60). When a write would exceed it, nodes are evicted oldest `lastTurn` first, in this order: `ghost`, `search`, `compacted`, `partial`, `read`. A node with a change, and any node with an edge to or from one, is never evicted. If nothing can be evicted, the cap is exceeded and the footer says by how much.
6. **I6** `ui.render` hooks only read state. Every write comes from another event, a press or the off-path queue.
7. **I7** A compaction with `agentId` set never changes a node.
8. **I8** Thinking text lives only in `$.state`. Nothing is written to `$.store`, to disk, or into the conversation.
9. **I9** One event changes `graph` with one `update`, so every version a reader sees satisfies I1 to I5.

## Estimates

- File, search and memory sizes are estimates, `ceil(characters / 4)`, always shown with "≈". Claude reads a file with line numbers added, so the estimate runs low; the window fill beside it is the engine's own figure.
- Search tokens add up per call, because Claude's context holds every search output. Claude Code 2.1.296 has two ways to clear old tool results before a compaction, a keep-recent microcompact and a clearing after 65 minutes idle. Both are behind remote flags, off, and no event reports them, so the graph does not model them: with either on, old search tokens are overstated ([F02 research](https://github.com/kuehn-lars/cc-graph/issues/25#issuecomment-8025579292)).
- The window fill is not an estimate. It is what `session.measure` reports: `context.tokens` over `context.window`. Before the first response it is unknown and shown as "–".

## Limits

| What | Limit | Why |
| --- | --- | --- |
| File nodes | `maxNodes`, 20 to 200, default 60 | Readability and state size (I5, F14) |
| Thinking notes | Newest 20, at most 400 characters each | NFR-P5; thinking is the most sensitive data held |
| Snapshots | Newest 50 over a base graph | NFR-P5; the base keeps replay exact (F13) |
| Footer notes | Newest 5 shown | One line each |
| Whole state | Under 1 MB on the 500-call fixture | NFR-P5 |

## Reset

On `/clear`, `/resume` and `/branch` (F03-R7) every key returns to its empty value except `view`, which is the person's preference. `turn` starts again at 0.
