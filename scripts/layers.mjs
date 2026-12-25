// CODING_STANDARDS.md, Modules: neither the model nor the parsers import from the layers that place or draw the graph. The imports of `sources` that do, as `file:line imports layer`. Pure, so check-calls.mjs and a test share it.
export const upward = sources => sources.flatMap(({ file, src }) =>
  /[\\/]hooks[\\/](model|parse)[\\/]/.test(`/${file}`)
    ? [...src.matchAll(/^import .*from '\.\.\/(layout|render|register)\b/gm)].map(m => `${file}:${src.slice(0, m.index).split('\n').length} imports ${m[1]}`)
    : [])
