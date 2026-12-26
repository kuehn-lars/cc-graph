# Coding standards

What a review checks in `hooks/`, `tests/` and `fixtures/`. What a script enforces isn't here: `scripts/check.sh` says what is wrong and why.

## Modules

- `hooks/register.tsx` holds every hook, and no logic worth testing on its own.
- `hooks/model`, `parse`, `layout` and `render` are pure: data in, data out, with no clock, no I/O and no unseeded randomness. The one exception is `render/acts.ts`, which only the two modules below use: each instance of a layer gives itself a random name, because nothing else tells it from the next one, and a timer of the drawing thread lets go of what was told.
- `hooks/render/pointer.tsx` (over the terminal's graph) and `pointerPicture.tsx` (over the desktop's pictures) are the only modules that run on the drawing thread, without `$`, together with the pure helpers they import. What they post is input: `hooks/parse/post.ts` checks its shape, and the hook acts only on what the pane draws just then.
- Renderers take the element table from `$.ui.resolve(e)` as an argument and choose by what it holds: `Raster` on `terminal`, else `Svg`, else the list. The test kit's table has `Raster` on every surface, so `Raster` counts only where `e.surface` is `terminal`.
- The list carries every fact a graph shows (NFR-A3).

## Hooks

- A hook returns the object `next(e)` resolved to, and writes state only after `await next(e)`, so a denied, failed or staged call changes nothing (ADR 0001). ADR 0001 names the three that answer for themselves; of those `ui.scroll` does so only while it moves the terminal's graph.
- Matchers are as narrow as the event allows, so the mod never runs for, or draws on, what isn't its own.
- A hook does work bounded by its own input plus one `update`. Anything that grows with the repository is enqueued (ADR 0004).
- State is written with `update`, never `get` then `set`, because Claude runs tools in parallel. One event is one write of `graph`. A key press writes only a UI key.
- `ui.render` only reads state.

## Tests

- A bug fix starts with a failing test, named after the criterion the bug broke.
- Time comes from `mock.clock(on)` and layout from a fixed seed, except in benchmarks.
- Tool output in fixtures is captured from real runs in a copy of `fixtures/sample-app`, never typed by hand. A result no session returns by itself (a `staged` flag, an error) may be derived from a recording or the type, and the test says so.
- Recordings hold nothing personal: record in a temporary folder and check the prose for connectors and account details.

## Mods API

The committed `.claude-plugin/types/claude-code/index.d.ts` is the authority on events and methods. It is the newest version's: update it by starting `claude --plugin-dir .` interactively, because `-p` doesn't write it. What the oldest supported version lacks shows in CI.
