# Tests go through the engine's test kit

`claude-code/testing` runs the real hooks under the real engine without a session, so one seam covers wiring, reducers and renderers, and a refactoring breaks no test. No test imports `model` or `render`. Only `parse` and `layout` are tested directly, because their input space is large.

One exception: the kit paints nothing, so 1,100 tests stayed green while Claude Code hid the graph in a small window (#67). What only a terminal shows is checked in a terminal, by `scripts/terminal-check.py` (NFR-C5). It stays one script with few cases, because each one is slow and reads the screen by its characters.
