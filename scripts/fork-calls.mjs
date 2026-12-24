// F11-AC4 / NFR-S6: where `$.model.fork` is called, as `file:line`, over all of `sources` together. Pure, so check-calls.mjs and a test share it.
export const forkCalls = sources => sources.flatMap(({ file, src }) =>
  [...src.matchAll(/\bmodel\s*\??\.\s*fork\s*\(/g)].map(m => `${file}:${src.slice(0, m.index).split('\n').length}`))
