// NFR-C1: people install by what these places say of the oldest supported Claude Code, so all of them name the one of the manifest. `texts`: file → text. Pure, so check-calls.mjs and a test share it.
const MANIFEST = '.claude-plugin/plugin.json'
const VERSION = /(?<![\d.])[2-9]\.\d+\.\d+/g
// Where a version has to be. Any other version of Claude Code in these files has to be the same one; CC Graph's own are below 2.
const PLACES = {
  'README.md': { 'the badge': /Claude_Code-%E2%89%A5_\d+\.\d+\.\d+-/, 'the text': /Needs Claude Code v\d+\.\d+\.\d+ or later/ },
  'docs/non-functional-requirements.md': { 'NFR-C1': /^\| NFR-C1 \|.*Claude Code v\d+\.\d+\.\d+ or later/m },
  'docs/architecture.md': { 'the text': /needs Claude Code v\d+\.\d+\.\d+/ },
  '.github/workflows/ci.yml': { 'the matrix': /claude: \['\d+\.\d+\.\d+'/ },
}
export const oldestFiles = [MANIFEST, ...Object.keys(PLACES)]

export function oldestVersion(texts) {
  const oldest = /^>=(\d+\.\d+\.\d+)$/.exec(JSON.parse(texts[MANIFEST]).engines?.['claude-code'])?.[1]
  if (!oldest) return [`${MANIFEST}: engines["claude-code"] is not ">=" and a version`]
  return Object.entries(PLACES).flatMap(([file, places]) => [
    ...Object.entries(places).filter(([, at]) => !at.test(texts[file])).map(([place]) => `${file}: ${place} names no version`),
    ...[...texts[file].matchAll(VERSION)].filter(([v]) => v !== oldest).map(([v]) => `${file} names ${v}, and the manifest ${oldest}`),
  ])
}
