# Coding standards

What a review checks in `hooks/`, `tests/` and `fixtures/`. Rules a command already enforces name it in brackets.

## Modules

- Every `$` call and every `on(...)` lives in `hooks/register.tsx`, which holds no logic worth testing on its own. [`claude plugin validate` refuses `$` passed across files]
- `hooks/model`, `parse`, `layout` and `render` are pure: data in, data out, with no clock, no I/O and no unseeded randomness.
- `hooks/render/pointer.tsx` is the one module that runs on the drawing thread, without `$`, together with the pure helpers it imports. What it posts is input: `hooks/parse/post.ts` checks its shape, and the hook acts only on what the pane draws just then.
- Renderers take the element table from `$.ui.resolve(e)` as an argument and choose by what it holds: `Raster` on `terminal`, else `Svg`, else the list. The test kit's table has `Raster` on every surface, so `Raster` counts only where `e.surface` is `terminal`.
- The list carries every fact a graph shows (NFR-A3).
- A helper is declared once in `hooks/` and imported from there. [`check-calls.mjs`]
- `hooks/model` and `parse` import nothing from `layout`, `render` or `register.tsx`. [`check-calls.mjs`]
- What a module variable holds of the conversation, `resetState` lets go of (ADR 0003). [`check-calls.mjs`]

## Hooks

- A hook returns the object `next(e)` resolved to, and writes state only after `await next(e)`, so a denied, failed or staged call changes nothing (ADR 0001).
- Gating hooks end with `.catch(($, e, next) => next(e))`. [`check-calls.mjs`]
- Matchers are as narrow as the event allows, so the mod never runs for, or draws on, what isn't its own.
- A hook does work bounded by its own input plus one `update`. Anything that grows with the repository is enqueued (ADR 0004).
- State is written with `update`, never `get` then `set`, because Claude runs tools in parallel. One event is one write of `graph`. A key press writes only a UI key.
- `ui.render` only reads state. Of the module's variables it writes the records of what it drew, and no other. [`check-calls.mjs`]
- Only the `$` methods in NFR-S1 are called. `$.model.fork` runs only on an "Ask why" press, also one the pointer layer posts, and `$.process.run` only runs read-only `git` and the person's editor command, as an argument list. [`check-calls.mjs`]

## Tests

- A test's name starts with the ID it proves: `test('F03-AC4 a compacted node read whole again is read', …)`. [`trace.mjs`]
- A bug fix starts with a failing test, named after the criterion the bug broke.
- Time comes from `mock.clock(on)` and layout from a fixed seed, except in benchmarks, which measure through `expectUnder`, because the suite's own load makes a fixed number of runs fail at random. [`check-calls.mjs`]
- Tool output in fixtures is captured from real runs in a copy of `fixtures/sample-app`, never typed by hand. A result no session returns by itself (a `staged` flag, an error) may be derived from a recording or the type, and the test says so.
- Recordings hold nothing personal: record in a temporary folder and check the prose for connectors and account details.

## Mods API

The committed `.claude-plugin/types/claude-code/index.d.ts` is the authority on events and methods. It is the newest version's: update it by starting `claude --plugin-dir .` interactively, because `-p` doesn't write it. What the oldest supported version lacks shows in CI.
