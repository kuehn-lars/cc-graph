import reference from '../../fixtures/sessions/reference'
import { expect, mock, test } from 'claude-code/testing'
import { ui } from '../ui/kit'
import { replay, written, writes } from './kit'

const layoutWrites = () => writes.filter(k => k === 'layout').length
const sorted = (o: object) => Object.keys(o).sort()

test('NFR-P4 a Read returns before layout is written; advancing mock.clock writes it', async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  await replay($, on, 1)
  expect(written.graph).toBeDefined()
  expect(written.layout).toBeUndefined()
  await clock.advance(1000)
  expect(sorted(written.layout)).toEqual(sorted(written.graph.files))
})

test('NFR-P4 two Reads before the clock advances give one pass', async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  await replay($, on, 3)
  expect(layoutWrites()).toBe(0)
  await clock.advance(1000)
  expect(layoutWrites()).toBe(1)
  expect(sorted(written.layout)).toEqual(sorted(written.graph.files))
})

test('F03-R7 /clear empties layout', async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  on('classic.SessionStart', () => ({}))
  await replay($, on, 1)
  await clock.advance(1000)
  expect(sorted(written.layout)).not.toHaveLength(0)
  await $.classic.SessionStart({ source: 'clear' })
  expect(written.layout).toEqual({})
})

test('F09-AC12 an evicted node has no position after the next pass', async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  // The positions held from an earlier pass include a node the graph no longer has.
  on('state.get', async (_$, e: any, next) => (e.key === 'layout' ? ({ value: { value: { 'gone.ts': { x: 1, y: 1 } }, version: 0 } } as any) : next(e)))
  await replay($, on, 1)
  await clock.advance(1000)
  expect(sorted(written.layout)).toEqual(sorted(written.graph.files))
  expect(written.layout['gone.ts']).toBeUndefined()
})

test('F09-R4 a pass that fails is dropped, the debug log says why, and the next Read gets a pass', async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  const logs: { text: string; to: string }[] = []
  on('ui.log', (_$: any, e: any) => (logs.push({ text: e.text, to: e.to }), { value: undefined }))
  let failed = false
  let armed = false
  // A hook that throws is skipped, so the pass itself has to fail: DERIVED, the first graph it reads holds a broken edge.
  on('state.get', async (_$, e: any, next) => {
    const read: any = await next(e)
    if (e.key !== 'graph' || !armed || failed) return read
    failed = true
    return { value: { ...read.value, value: { ...read.value.value, edges: [null] } } } as any
  })
  await replay($, on, 1)
  armed = true
  await clock.advance(1000)
  expect(failed).toBe(true)
  expect(written.layout).toBeUndefined()
  expect(logs).toEqual([{ text: expect.stringMatching(/^queued job dropped: /), to: 'debug' }])
  // DERIVED: the recorded step 4 input, answered with step 1's result (the replay's bottom hook keeps the last answer): a Read that adds a node.
  await $.tool.call(reference.events.find(c => c.event === 'tool.call' && c.process === 1 && c.step === 4)!.input as any)
  await clock.advance(1000)
  expect(sorted(written.layout)).toEqual(sorted(written.graph.files))
})
