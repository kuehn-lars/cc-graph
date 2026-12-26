// Every text that is drawn goes through `withDrawable`, as one control character costs the whole pane: where `sources` take an element table as it comes, as `file:line`. Pure, so check-calls.mjs and a test share it.
// A `Wire` may: what it draws are the graph's own line characters.
const TABLE = /\$\.ui\.resolve\(|\bsurface\.elements\b/g

export function rawElements(sources) {
  return sources.flatMap(({ file, src }) => src.split('\n').flatMap((line, i) =>
    line.replace(/\/\/.*/, '').replace(/withDrawable\((?:\$\.ui\.resolve\(e\)|surface\.elements)\)|\bWire = surface\.elements\.Text\b/g, '').match(TABLE) ? [`${file}:${i + 1}`] : []))
}
