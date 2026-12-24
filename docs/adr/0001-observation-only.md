# CC Graph only observes

A visualization must never change the session it shows. So every hook awaits `next(e)`, updates state afterwards and returns that same result, and every gating hook ends with a pass-through `.catch`, so even a bug in the mod changes nothing Claude Code does.

The one exception is logging decisions (#35), which adds a tool and one instruction. It is off by default, and off means neither is registered.
