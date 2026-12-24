// NFR-S4: where `$.process.run` takes anything but a `git` list written out at the call or `editorArgs(…)`, as `file:line`, over all of `sources` together. Pure, so check-calls.mjs and a test share it.
// An allowlist, not a list of shells: `/bin/sh`, `env sh`, a variable or a command split in place would each get past one.
export const refusedRuns = sources => sources.flatMap(({ file, src }) =>
  [...src.matchAll(/\bprocess\s*\??\.\s*run\b(?!\(\s*(\[\s*(['"`])git\2\s*,\s*['"`]|editorArgs\())/g)].map(m => `${file}:${src.slice(0, m.index).split('\n').length}`))
