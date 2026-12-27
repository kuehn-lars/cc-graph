import { expect, test } from 'claude-code/testing'
import { beneath, observe, start, writes, written } from './kit'

// DERIVED: what 0.4.0 left in state, which outlives the reload that an update of the mod brings.
const HIDDEN = 'Thinking is hidden: turn on showThinkingSummaries to see it.'
const seed = (on: any, held: Record<string, unknown>) =>
  on('state.get', async (_$: any, e: any, next: any) => (e.key in held ? { value: { value: held[e.key], version: 0 } } : next(e)))

test('after an update in the middle of a conversation the thinking that 0.4.0 kept is dropped, and its footer note goes', async ($, on) => {
  seed(on, { thinking: [{ turn: 1, step: 0, text: 'Check the limiter.', chars: 18, files: [] }], notes: ['blind spots need git', HIDDEN] })
  beneath(on)
  observe(on)
  await start($)
  expect(written.thinking).toEqual([])
  expect(written.notes).toEqual(['blind spots need git'])
})

test('where 0.4.0 left nothing, neither key is written', async ($, on) => {
  seed(on, { notes: ['blind spots need git'] })
  beneath(on)
  observe(on)
  await start($)
  expect(writes.filter(key => key === 'thinking' || key === 'notes')).toEqual([])
})
