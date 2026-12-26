# CC Graph

A live pane beside a Claude Code conversation that shows what Claude read, searched, changed and still holds in context.

## Language

**Node**:
A file, a memory file or a decision in the graph.

**Edge**:
An import from one file to another, or a link from a decision to a file.

**Node state**:
What Claude saw of a file: `ghost`, `search`, `partial`, `read`, `compacted` or `unread`.

**In-context group**:
The `read`, `partial` and `search` states: what the main conversation still holds.

**Change**:
What happened to a file, kept apart from its state: `edited`, `created`, `deleted`, `external` or `blind`.

**Ghost**:
A file known to the graph that Claude never opened, typically one end of an import edge.

**Blind spot**:
A ghost that imports a file Claude changed, or a file changed outside Claude's tools that Claude was never shown.

**Layer**:
One kind of knowledge drawn on the graph: context, memory, thinking, decisions.

**Pointer layer**:
What lies unseen over the graph in the fullscreen terminal and in the desktop app, hears the pointer and the keys, and lights up the file under the pointer. It is not a Layer, which is a kind of knowledge.

**Card**:
Everything known about the selected file, with the keys that act on it. It floats over the graph or stands above the list.
_Avoid_: popover

**Box**:
A file in the graph: filled when it is in context, an outline when it is not.
_Avoid_: filled card, hollow card, file card

**Now node**:
The file Claude touched last, in Claude's colour.

**Follow**:
What a graph that scrolls does in the terminal until the person scrolls it: it shows the now node, and moves when that is out of view. Picking a file in the list counts as scrolling, and so does a click on a file whose card had no room beside it.
_Avoid_: auto-scroll

**Side answer**:
Claude's answer to "Ask why" about the selected file. It is shown in the card and never joins the conversation.

**Main loop**:
The conversation itself, as opposed to a subagent. Its events carry no `agentId`.

**Subagent only**:
A file only subagents touched. It is in their context, not the main conversation's.

**Turn**:
One prompt and everything until its `turn.complete`. Numbered from 1 per conversation.

**Step**:
One model request inside a turn (`turn.step`).

**Compaction**:
Claude Code replacing the conversation with a summary plus what it keeps (`session.compact`).

**Snapshot**:
What changed in the graph during one turn, kept for the timeline.

**Live**:
The graph as it is now, which Claude's work keeps changing, and the pane while it shows that.

**Earlier turn**:
A turn before the current one that the pane shows as it ended, until the person goes back to live.
_Avoid_: scrub, past turn

**Surface**:
Where a drawing is shown: `terminal`, `desktop`, `vscode` or `mobile`.

**Reference session**:
The scripted rate-limit story every check replays.
