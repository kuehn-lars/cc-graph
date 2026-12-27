# CC Graph only observes

A visualization must never change the session it shows. So every hook awaits `next(e)`, updates state afterwards and returns that same result, and every gating hook ends with a pass-through `.catch`, so even a bug in the mod changes nothing Claude Code does.

So Claude gets no tool to log its decisions (#35): the tool and its instruction would change what Claude sees, also as a setting that is off by default.

Three hooks answer for themselves, each only for what is this mod's own. Two draw its pane and run its command. The third moves the graph in that pane (`ui.scroll`): where the terminal's graph scrolls, it moves its own rows and answers `{}` without `next(e)`, as the API asks of a hook that draws its own window, or Claude Code would scroll the pane as well. Every other scroll goes on to `next(e)`.
