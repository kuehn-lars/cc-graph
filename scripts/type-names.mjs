// A type a module exports has a name of its own in its folder: the names that `sources` declare a second time beside it, as `Name: file:line, file:line`. Pure, so check-calls.mjs and a test share it.
export function sharedTypeNames(sources) {
  const places = new Map()
  for (const { file, src } of sources)
    for (const [text, isExported, name] of src.matchAll(/^(export )?type (\w+)\b/gm)) {
      const key = `${file.replace(/[^\\/]*$/, '')} ${name}`, at = places.get(key) ?? { name, isExported: false, all: [] }
      at.isExported ||= !!isExported
      at.all.push(`${file}:${src.slice(0, src.indexOf(text)).split('\n').length}`)
      places.set(key, at)
    }
  return [...places.values()].filter(p => p.isExported && p.all.length > 1).map(p => `${p.name}: ${p.all.join(', ')}`)
}
