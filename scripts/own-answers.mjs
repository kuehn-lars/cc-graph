// ADR 0001: a hook of `sources` answers with what `next(e)` resolved to. The hooks that never call it, or return an object of their own, as `event: file:line`. Pure, so check-calls.mjs and a test share it.
const ALLOWED = {
  'ui.render': "draws only this mod's pane",
  'command.run': "answers only this mod's command",
  'ui.scroll': "moves the rows of this mod's graph, which Claude Code would otherwise scroll as well",
}

export const ownAnswers = sources => sources.flatMap(({ file, src }) => [...src.matchAll(/^ *on\('([^']+)'[\s\S]*?^  \}\)/gm)]
  .filter(([hook, event]) => !(event in ALLOWED) && (!/\bnext\(e\)/.test(hook) || /\breturn \{/.test(hook)))
  .map(m => `${m[1]}: ${file}:${src.slice(0, m.index).split('\n').length}`))
