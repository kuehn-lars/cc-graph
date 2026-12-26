// ADR 0003: the module variables of `sources` that hold something and that `resetState` doesn't empty, as `name: file:line`. Pure, so check-calls.mjs and a test share it.
// What may outlive a conversation, because it is about the folder or the pane.
const OUTLIVES = ['jobs', 'drawn', 'root', 'bases', 'refreshQueued', 'heard', 'scales']
const HOLDER = /^(?:let|const) (\w+)(?:: .+)? = (?:null|\[\]|\{\}|new (?:Map|Set)(?:<.*>)?\(\))/gm

export function leftovers(sources) {
  const reset = sources.map(({ src }) => src.match(/^const resetState = [\s\S]*?^}/m)?.[0] ?? '').join('')
  return sources.flatMap(({ file, src }) => [...src.matchAll(HOLDER)]
    .filter(([, name]) => !OUTLIVES.includes(name) && !new RegExp(`\\b${name}\\b`).test(reset))
    .map(m => `${m[1]}: ${file}:${src.slice(0, m.index).split('\n').length}`))
}
