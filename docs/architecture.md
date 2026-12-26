# Architecture

One module talks to Claude Code, and everything else is a pure function. The rules for each module are in [`CODING_STANDARDS.md`](../CODING_STANDARDS.md), the reasons in [`adr/`](adr/).

```text
write path (inside a hook, bounded work)
  event ──▶ wiring: await next(e) ──▶ action ──▶ model reducer (pure) ──▶ update($.state 'cc-graph'.graph)
                                         │                                        │
                                         └──▶ enqueue: layout, git (status, grep, ls-files)   the write redraws readers
  turn.complete ──▶ the graph the turn left ──▶ snapshot (pure) ──▶ update(timeline) │
                                                                                   ▼
off the return path (coalesced, one at a time)                         ui.render on Pane 'cc-graph'
  $.clock.after ──▶ $.process.run(git …) ──▶ parse (pure) ──▶ action ──▶ update(graph) │
                      and into the snapshot of each turn that ended     └▶ update(timeline) │
                      after the job was queued                                         │
                ──▶ layout (pure, seeded) ──────────────────────────────▶ update(layout) │
                                                                                   ▼
read path (inside ui.render, reads only)                         render (pure): state + the element
  $.ui.resolve(e) ──▶ element table ──────────────────────────────▶ table from $.ui.resolve(e) ──▶ tree
```

A press of `m` on the card puts the selected path into the prompt (`$.prompt.fill`). A press of `w` asks the model one question (`$.model.fork`), the only call that leaves the machine (NFR-S6). A press of `o` starts the person's editor command (`$.process.run`, NFR-S4).

Where the surface draws vectors, the graph is two pictures of one size, one over the other: the graph, and what changes over it (a veil over all that the selected file, or the one under the pointer, has nothing to do with, their lines lit, the halo of the selected file, and what plays once: the flash of a touched file, the light along its imports, the band over a graph just opened), so that the first stays as it was. No timer runs for what plays: the hook notes when a file was touched, and each animation is told its age as a negative delay, so that a picture drawn again goes on where it was. The card is a popover at its file, and past the graph's foot it makes the pane longer. A graph that fits the pane has its files in the terminal's cells (`place.ts`). A higher one, over which the pane scrolls, is arranged for its width (`tall.ts`): each folder a grid of boxes of one width, the folders in centred shelves, the importing ones above. A picture is at most 4096 pixels high, so past that folders become tags, and last the files are tags in rows without folders. The import lines are not the terminal's: `curves.ts` works them out in pixels, as curves that go round the boxes, each with its own ends and its own lane. The more lines there are, the fainter they are at rest. Where the source would be too long, details leave in a set order. What a picture was placed on and written as is kept until something changes, and a layout pass that moves no box works out no line again.

In the fullscreen terminal and on the desktop the pointer layer, a transparent `Client`, lies between the graph and the card. It draws the hover itself, from what its props hold, so no state is written; in the terminal that is an excerpt of the painted graph, and the pane isn't drawn again. Over the pictures it can't draw the import lines, so it posts which file it is on, once the pointer has stayed there for a moment, and the pane is drawn again with those lines lit in the second picture. It posts what it hears: the file that was clicked or is under the pointer, or a key. A surface delivers one post of a layer per frame, the last, so each post brings along what the person did in the half second before it, numbered by each layer for itself, and the mod does each once and in order. `ui.message` runs the same press for it as the pane's button, so a `w` posted by the layer is an "Ask why" press too. If the layer fails, `ui.fault` leaves it out for the rest of the conversation.

Nothing else is reached: no network, no file reads or writes, no persistent store (NFR-S1).

## What the platform allows

- The Mods API is early access and can change between releases. CC Graph needs Claude Code v2.1.352, which was the stable version when this was last raised, and nothing in it works around older ones.
- Hooks run in every session that loads the plugin, but only the terminal and the desktop app's Code tab show what a mod draws.
- `Raster` and `Image` exist only in the terminal; `Svg` on the desktop, VS Code and mobile; `Client` in the terminal and on the desktop. A `Client` module can't draw any of the other three, and neither `Raster` nor `Svg` takes clicks.
- An `Svg` takes no height from its markup: without one the desktop app draws it 150 pixels high. Width and height are at most 4096 pixels, the source at most 131,072 characters. A column of the pane is 8.8 pixels wide and a row 20 high (measured on the desktop at its first text size). Nothing tells what they are at another one; a `Client` as wide as a picture of known pixels finds out how many columns that is.
- An `Svg` without `isInteractive` is a picture: it doesn't flash when its source changes, and it has no hover and no titles.
- A `Client` that listens for keys gets the keyboard on a click, also from the prompt. The pane's `isFocused` is false then, and nothing reports that Escape gave the keyboard back. A click on a `Button` gives it to the prompt, and so does a drawing without the `Client`.
- In the terminal a click on what is drawn over a `Client` doesn't reach the `Client`, and the pointer that moves onto it leaves the `Client`. A pointer that leaves the window is reported by nobody.
- The layer counts in cells and an `Svg` in pixels. A `Client` with a height of 100%, or one that grows, is one row high on the desktop: it needs a number of rows.
- A `Client` whose props or whose drawing take more than 100,000 characters is refused or removed, and so is one that sets its state on each draw.
- A control character in a text, a label or an `alt` costs the whole pane or the `Client`, and a `Raster` takes only characters one column wide.
- When a `Client` fails, Claude Code itself adds a line with the reason to the transcript, before the mod hears of it.
- A `Button` hotkey is one digit or one lowercase letter.
- A pane opened by the person's own command is placed at any width. One a mod opens unasked needs 144 columns.
- Native builds register no `Grep` or `Glob` tool. Search runs through `Bash`.
- A plugin's own tool may answer only a string, an array or `undefined`.

## Releasing

1. Raise the oldest supported version to what is stable now (`npm view @anthropic-ai/claude-code dist-tags`): change the range in `plugin.json`, and `check-calls.mjs` names the other places.
2. Bump `version` in `plugin.json` and add a CHANGELOG entry. Without a new version, people keep the cached copy.
3. Test the install from the folder: `claude plugin marketplace add ./`, `claude plugin install cc-graph@cc-graph`, a fresh session.
4. After the merge, a GitHub release on the merge commit creates the tag `cc-graph--v<version>`, with the CHANGELOG entry as its notes.

The plugin's name `cc-graph` is permanent. Only `displayName` can change.
