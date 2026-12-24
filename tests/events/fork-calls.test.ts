import { expect, test } from 'claude-code/testing'
import { forkCalls } from '../../scripts/fork-calls.mjs'

// `check-calls.mjs` runs this scan over every file of hooks/ and allows one call site in all.
test('F11-AC4 the scan counts the call sites of all files together, however they are written', () => {
  const a = { file: 'hooks/a.ts', src: 'const one = 1\nawait $.model.fork({ prompt })' }
  expect(forkCalls([a])).toEqual(['hooks/a.ts:2'])
  expect(forkCalls([a, { file: 'hooks/b.ts', src: 'await $.model.fork({ prompt })' }])).toEqual(['hooks/a.ts:2', 'hooks/b.ts:1'])
  expect(forkCalls([{ file: 'hooks/c.ts', src: 'const { model } = $\nmodel\n  .fork({ prompt }) // not $.model.fork itself' }])).toEqual(['hooks/c.ts:2'])
})
