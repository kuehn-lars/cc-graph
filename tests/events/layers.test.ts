import { expect, test } from 'claude-code/testing'
import { upward, wiringMath } from '../../scripts/layers.mjs'

// `check-calls.mjs` runs this scan over hooks/. The import is one a review found: the timeline took the key of an edge from the layout.
const src = "// Pure\nimport { edgeKey } from '../layout'\nimport { cut } from '../parse/shell'\n"

test('F13 the scan names a model that imports from the layout, and not a layout or a renderer that imports from the model', () => {
  expect(upward([{ file: 'hooks/model/timeline.ts', src }])).toEqual(['hooks/model/timeline.ts:2 imports layout'])
  expect(upward([{ file: 'hooks/render/place.ts', src: src.replace('../layout', '../layout/route') }, { file: 'hooks/model/x.ts', src: src.replace('../layout', './edge') }])).toEqual([])
})

test('NFR-P4 the scan names a renderer that imports the layout pass, and not one that imports how a path is taken apart', () => {
  const at = (line: string) => upward([{ file: 'hooks/render/welcome.tsx', src: `// Pure\n${line}\n` }])
  expect(at("import { layout } from '../layout'")).toEqual(['hooks/render/welcome.tsx:2 imports the layout pass'])
  expect(at("import { fileName } from '../layout/seed'")).toEqual([])
})

// What a review found in the wiring: how many rows a page key moves.
test('F17 the scan names a line of register.tsx that works something out, and none of a layer', () => {
  const src = "import { page } from './render/scroll'\nawait scroll($, Math.sign(e.by) * Math.min(Math.abs(e.by), pageOf(drawn.rows)), drawn)\n"
  expect(wiringMath([{ file: 'hooks/register.tsx', src }])).toEqual(['hooks/register.tsx:2'])
  expect(wiringMath([{ file: 'hooks/render/scroll.ts', src }])).toEqual([])
})
