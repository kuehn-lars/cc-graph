import { expect, test } from 'claude-code/testing'
import { sharedTypeNames } from '../../scripts/type-names.mjs'

// `check-calls.mjs` runs this scan over hooks/. `Shown` is what a review found: a box in cells.ts, and what the pane shows in shown.ts.
const found = (a: string, b: string, folder = 'render') => sharedTypeNames([{ file: 'hooks/render/cells.ts', src: a }, { file: `hooks/${folder}/shown.ts`, src: `// b\n${b}` }])

test('F17 the scan names an exported type whose name another module of its folder declares too', () => {
  expect(found('export type Shown = 1', 'type Shown = 2')).toEqual(['Shown: hooks/render/cells.ts:1, hooks/render/shown.ts:2'])
  expect(found('type Table = 1', 'type Table = 2')).toEqual([]) // nobody else sees either
  expect(found('export type Frame = 1', 'type Frame = 2', 'layout')).toEqual([])
  expect(found('export type Shown = 1', "import type { Shown } from './cells'")).toEqual([])
})
