// A parameter that every caller gives the same constant is no parameter: the function can name the constant itself. Those of the functions `sources` declare at the top level, as `name(parameter) is always CONSTANT: file:line`. Pure, so check-calls.mjs and a test share it.
// ponytail: counts brackets, knows no strings; a bracket in one would need a parser.
const ALLOWED = ['mix'] // a mix of two colours names both
const OPEN = '([{', CLOSE = ')]}'

/** The parts of the list that starts with the bracket at `from`, by its commas; null where it doesn't end. */
function partsAt(src, from) {
  const parts = ['']
  let depth = 0
  for (let i = from; i < src.length; i++) {
    const c = src[i]
    if (CLOSE.includes(c) && --depth === 0) return parts.map(p => p.trim()).filter(Boolean)
    if (depth === 1 && c === ',') parts.push('')
    else if (depth) parts[parts.length - 1] += c
    if (OPEN.includes(c)) depth++
  }
  return null
}

export function constantParameters(sources) {
  return sources.flatMap(({ file, src }) => [...src.matchAll(/^(?:export )?(?:async )?(?:function (\w+)|const (\w+) = (?:async )?)(?:<[^>\n]*>)?\(/gm)].flatMap(m => {
    const name = m[1] ?? m[2], declaredAt = m.index + m[0].length - 1, names = partsAt(src, declaredAt) ?? []
    if (ALLOWED.includes(name)) return []
    const calls = sources.flatMap(s => [...s.src.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, 'g'))].filter(c => s.src !== src || c.index + c[0].length - 1 !== declaredAt).map(c => partsAt(s.src, c.index + c[0].length - 1) ?? []))
    return names.flatMap((parameter, i) => {
      const given = new Set(calls.map(c => c[i])), [only] = given
      return given.size === 1 && /^[A-Z][A-Z\d_]+$/.test(only ?? '') ? [`${name}(${parameter.split(':')[0]}) is always ${only}: ${file}:${src.slice(0, m.index).split('\n').length}`] : []
    })
  }))
}
