// Where `sources` call `$.<noun>.<method>`, as `file:line`, over all of them together, for the calls a requirement gives one place. Pure, so check-calls.mjs and a test share it.
export const callSites = (sources, noun, method) => sources.flatMap(({ file, src }) =>
  [...src.matchAll(new RegExp(`\\b${noun}\\s*\\??\\.\\s*${method}\\s*\\(`, 'g'))].map(m => `${file}:${src.slice(0, m.index).split('\n').length}`))
