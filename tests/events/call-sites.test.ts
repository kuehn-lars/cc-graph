import { expect, test } from 'claude-code/testing'
import { callSites } from '../../scripts/call-sites.mjs'

// `check-calls.mjs` runs this scan over every file of hooks/ and allows one call site in all, of `$.model.fork` and of `$.ui.invalidate`.
test('F11-AC4 the scan counts the call sites of all files together, however they are written', () => {
  const a = { file: 'hooks/a.ts', src: 'const one = 1\nawait $.model.fork({ prompt })' }
  expect(callSites([a], 'model', 'fork')).toEqual(['hooks/a.ts:2'])
  expect(callSites([a, { file: 'hooks/b.ts', src: 'await $.model.fork({ prompt })' }], 'model', 'fork')).toEqual(['hooks/a.ts:2', 'hooks/b.ts:1'])
  expect(callSites([{ file: 'hooks/c.ts', src: 'const { model } = $\nmodel\n  .fork({ prompt }) // not $.model.fork itself' }], 'model', 'fork')).toEqual(['hooks/c.ts:2'])
})

test('NFR-P4 the scan names each place that asks for a redraw', () => {
  expect(callSites([{ file: 'hooks/a.ts', src: "$.ui.log('x')\n$.ui.invalidate('ui.render')\n$.ui.invalidate('ui.render')" }], 'ui', 'invalidate')).toEqual(['hooks/a.ts:2', 'hooks/a.ts:3'])
})
