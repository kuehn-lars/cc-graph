// A render only reads, and records what it drew: the module variables a `ui.render` hook of `sources` writes, as `name: file:line`, but for its records of what it drew. Pure, so check-calls.mjs and a test share it.
const RECORDS = ['pulses', 'drawn', 'pointer', 'cardAt']

export function renderWrites(sources) {
  return sources.flatMap(({ file, src }) => {
    const names = [...src.matchAll(/^let (\w+)/gm)].map(m => m[1]).filter(name => !RECORDS.includes(name))
    if (!names.length) return []
    return [...src.matchAll(/^  on\('ui\.render'[\s\S]*?^  \}\)/gm)].flatMap(hook =>
      [...hook[0].matchAll(new RegExp(`(?<![\\w.])(${names.join('|')})(?:\\+\\+|--| [-+*/|&?]*= )`, 'g'))].map(m => `${m[1]}: ${file}:${src.slice(0, hook.index + m.index).split('\n').length}`))
  })
}
