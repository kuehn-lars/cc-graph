import manyChanges from '../../fixtures/sessions/many-changes'
import reference from '../../fixtures/sessions/reference'
import wide from '../../fixtures/sessions/wide'
import { expect, mock, test } from 'claude-code/testing'
import { replayAll, written } from '../events/kit'

// NFR-P5: the 500-call fixture is the recorded tool calls of the wide, many-changes and reference sessions, cycled to
// 500. Each cycle moves `file_path` under its own folder (`c3/src/m01.ts`), so 500 calls touch hundreds of files
// (DERIVED: paths renamed, results as recorded). The cap is at its largest, 200, the state's worst case. So are 50 turns of
// 10 calls: more turns are folded into the base, which holds a file once, and so does a longer turn's snapshot.
const recorded = [wide, manyChanges, reference].flatMap(s => s.events.filter(e => e.event === 'tool.call'))
const cwd = (wide.events[0]!.input as any).cwd as string
const moved = (input: any, cycle: number) =>
  input.file_path ? { ...input, file_path: `${cwd}/c${cycle}/${input.file_path.split('/').slice(-2).join('/')}` } : input
const calls = Array.from({ length: 500 }, (_, i) => {
  const c = recorded[i % recorded.length]!
  return { event: 'tool.call', input: moved(c.input, Math.floor(i / recorded.length)), result: c.result }
})

const turns = Array.from({ length: 50 }, (_, i) => [wide.events[1]!, ...calls.slice(i * 10, (i + 1) * 10), { event: 'turn.complete' }])

test('NFR-P5 all of the state stays under 1 MB of JSON after the 500-call fixture, a timeline of 50 turns included', { options: { maxNodes: 200 }, timeoutMs: 60_000 }, async ($, on) => {
  const clock = mock.clock(on)
  // A layout pass over 200 files takes a quarter of a second, and the state holds only the last one's positions. So the passes of the first 45 turns fail: DERIVED, a read without a value.
  let ended = 0
  on('state.get', (_$, e, next) => (e.key === 'layout' && ended <= 45 ? ({ value: null } as any) : next(e)))
  on('ui.log', () => ({ value: undefined }))
  await replayAll($, on, { events: [wide.events[0]!, ...turns.flat()] }, () => (ended++, clock.advance(100)))
  expect(Object.keys(written.graph.files).length).toBeGreaterThanOrEqual(200)
  expect(Object.keys(written.layout)).toHaveLength(Object.keys(written.graph.files).length)
  expect(written.timeline.snapshots).toHaveLength(50)
  expect(JSON.stringify(written).length).toBeLessThan(1024 * 1024)
})
