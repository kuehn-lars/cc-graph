# Slow work runs after the hook returned

Claude waits for a tool call's hooks, so a hook that awaits `git` or a layout pass slows Claude down. Hooks only enqueue. One coalesced `$.clock.after` callback drains the queue, one job at a time, and writes results through `update`. A job that fails is dropped and logged to the debug log.

That a callback may still call `$.process.run` and write state after its hook returned was not documented. [Spike S0](https://github.com/kuehn-lars/cc-graph/issues/20#issuecomment-8025576373) confirmed it.
