import { expect, test } from 'claude-code/testing'
import { constantParameters } from '../../scripts/parameters.mjs'

// `check-calls.mjs` runs this scan over hooks/. `most` is what a review found: every caller gave it MAX_ROWS.
const found = (call: string) => constantParameters([{ file: 'hooks/a.ts', src: '// a\nexport function bring(path: string, at: { a: number; b: number }, most: number): number {\n  return most\n}' }, { file: 'hooks/b.ts', src: call }])

test('F17 the scan names a parameter that every caller gives the same constant, and none that one of them gives something else', () => {
  expect(found('bring(path, { a, b }, MAX_ROWS)')).toEqual(['bring(most) is always MAX_ROWS: hooks/a.ts:2'])
  expect(found('bring(path, at, MAX_ROWS)\nbring(path, at, rows)')).toEqual([])
  expect(found('bring(path, at, rows)')).toEqual([])
  expect(found('')).toEqual([])
})
