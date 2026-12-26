// A helper is declared once in hooks/ and imported from there: what `sources` declare or spell out in more than one place, as `text: file:line, file:line`. Pure, so check-calls.mjs and a test share it.
// Any one-line top-level declaration, and what a review found copied inside other code: the text of an error, the folder of the worktrees.
const PATTERNS = [/^(?:export )?((?:const|(?:async )?function) \w+.*)$/gm, /\b(instanceof Error)\b/g, /(\.claude\/worktrees\/)[\w-]*\$\{/g]

export function copies(sources) {
  const places = new Map()
  for (const { file, src } of sources)
    for (const pattern of PATTERNS)
      for (const m of src.matchAll(pattern)) places.set(m[1], [...(places.get(m[1]) ?? []), `${file}:${src.slice(0, m.index).split('\n').length}`])
  return [...places].filter(([, at]) => at.length > 1).map(([text, at]) => `${text}: ${at.join(', ')}`)
}

// A helper of the UI tests has its place in their kit: the one-line functions that `sources` declare more than once, whatever each is called and whether its types are written out.
export function helperCopies(sources) {
  const places = new Map()
  for (const { file, src } of sources)
    for (const m of src.matchAll(/^(?:export )?const \w+ = ((?:async )?\(.*=>.*[^{\n])$/gm)) {
      const body = m[1].replace(/\): [^=]*? =>/, ') =>')
      places.set(body, [...(places.get(body) ?? []), `${file}:${src.slice(0, m.index).split('\n').length}`])
    }
  return [...places].filter(([, at]) => at.length > 1).map(([text, at]) => `${text}: ${at.join(', ')}`)
}
