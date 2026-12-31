// F19-AC1: people look in the README for their language, so it lists exactly those the entries in `hooks/parse/imports.ts` name. Pure, so check-calls.mjs and a test share it.
export function languages(readme, imports) {
  const known = [...imports.matchAll(/^ {2}names: \[([^\]]+)\]/gm)].flatMap(m => [...m[1].matchAll(/'([^']+)'/g)].map(n => n[1]))
  const list = /Import lines and blind spots \([^)]*\) work in ([^.]+)\./.exec(readme)?.[1]
  if (!known.length) return ['hooks/parse/imports.ts: no language entry has `names`']
  if (!list) return ['README.md: "Import lines and blind spots (…) work in …" is missing']
  const listed = list.split(/, | and /)
  return [
    ...known.filter(l => !listed.includes(l)).map(l => `README.md leaves out ${l}, which the code knows`),
    ...listed.filter(l => !known.includes(l)).map(l => `README.md lists ${l}, which the code doesn't know`),
  ]
}
