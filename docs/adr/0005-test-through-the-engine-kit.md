# Tests go through the engine's test kit

`claude-code/testing` runs the real hooks under the real engine without a session, so one seam covers wiring, reducers and renderers, and a refactoring breaks no test. No test imports `model` or `render`. Only `parse` and `layout` are tested directly, because their input space is large.
