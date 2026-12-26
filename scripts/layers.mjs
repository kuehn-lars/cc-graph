// Neither the model nor the parsers import from the layers that place or draw the graph, and no renderer the layout pass, which runs in the queue (NFR-P4). The imports of `sources` that do, as `file:line imports layer`. Pure, so check-calls.mjs and a test share it.
export const upward = sources => sources.flatMap(({ file, src }) =>
  /[\\/]hooks[\\/](model|parse)[\\/]/.test(`/${file}`)
    ? [...src.matchAll(/^import .*from '\.\.\/(layout|render|register)\b/gm)].map(m => `${file}:${src.slice(0, m.index).split('\n').length} imports ${m[1]}`)
    : /[\\/]hooks[\\/]render[\\/]/.test(`/${file}`) ? [...src.matchAll(/^import .*from '\.\.\/layout'/gm)].map(m => `${file}:${src.slice(0, m.index).split('\n').length} imports the layout pass`)
      : [])

// Nor does the wiring work anything out: what can be computed without `$` is a function of a layer, with a test through the kit. The lines of register.tsx that use `Math`, as `file:line`.
export const wiringMath = sources => sources.filter(({ file }) => /register\.tsx$/.test(file)).flatMap(({ file, src }) => src.split('\n').flatMap((line, i) => (/\bMath\./.test(line) ? [`${file}:${i + 1}`] : [])))
