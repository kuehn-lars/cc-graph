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
