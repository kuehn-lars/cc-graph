import reference from '../../fixtures/sessions/reference'
import thinking from '../../fixtures/sessions/thinking'
import { expect, mock, test } from 'claude-code/testing'
import { decode, mount, start, ui } from '../ui/kit'
import { complete, observe, turn, written } from './kit'

const COLUMNS = 64
const ROWS = 24 // a 30-row pane less the two header rows, the meter line, the now line and two legend lines
const read = reference.events.find(c => c.event === 'tool.call' && c.process === 1 && c.step === 1)!

/**
 * The test's hooks beneath the mod: `view` is `view`, the recorded first Read is what a `tool.call` answers, `ui.blit` records its args and the render count at that moment (every render reads `view`) and answers `deny` when given; `selected`, when given, is the selected file.
 * Returns the Read: send it after the pane is mounted. `reads` are the keys of state read. With `late` set, a read of its `key`, after `skip` others, answers only once `until` resolves, with the value of the moment it asked.
 */
function setup(on: any, view: 'list' | 'graph', deny?: string, selected?: string) {
  const seen: { args: any; renders: number }[] = []
  let renders = 0
  ui(on)
  on('tool.call', () => read.result)
  on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  observe(on)
  on('state.get', async (_$: any, e: any, next: any) => {
    if (e.key === 'view') renders++
    const seeded = e.key === 'view' ? view : e.key === 'selected' ? selected : undefined
    const answer = seeded ? ({ value: { value: seeded, version: 0 } } as any) : await next(e)
    b.reads.push(e.key)
    const until = e.key === b.late?.key && !b.late!.skip-- ? b.late!.until : null
    if (until) b.late = null
    await until
    return answer
  })
  on('ui.blit', (_$: any, e: any) => (seen.push({ args: e, renders }), { value: deny ? { deny } : {} }))
  on('process.run', (_$: any, e: any) => ({ value: { exitCode: 0, stdout: e.argv[1] === 'rev-parse' ? '/w\n' : '', stderr: '' } }) as any) // a repository: no footer note takes a row
  const b = { seen, late: null as { key: string; skip: number; until: Promise<void> } | null, reads: [] as string[], renders: () => renders, read: ($: any) => $.tool.call(read.input) }
  return b
}

test('F09-AC36 a Read while the graph is mounted: four blits for graph at 0, 120, 240 and 400 ms, the border white, shimmer, Claude\'s colour, then plain; no render pass added', async ($, on) => {
  const clock = mock.clock(on)
  const b = setup(on, 'graph')
  await start($)
  const first = await mount($, 'terminal', COLUMNS, 30)
  await b.read($)
  const at: number[] = [] // the millisecond each blit shows up in, stepping the clock by 1
  for (let ms = 0; ms < 600; ms++) {
    await clock.advance(1)
    while (at.length < b.seen.length) at.push(ms)
  }
  expect(b.seen).toHaveLength(4)
  expect(b.seen[0]!.args).toMatchObject({ requestId: 'cc-graph', key: 'graph', columns: COLUMNS, rows: ROWS })
  expect(at[0]).toBeGreaterThanOrEqual(20) // after the queue's delay, not on the Read
  expect(at.map(t => t - at[0]!)).toEqual([0, 120, 240, 400])
  // The read file's box is the only one: its top-left corner carries the border's colour in each frame.
  const corner = (cells: string) => decode({ props: { cells } }).find(c => c.char === '╭' && c.fg !== 0x505050)!.fg // not its folder's frame
  expect(b.seen.map(s => corner(s.args.cells))).toEqual([0xffffff, 0xeb9f7f, 0xd77757, 0xd77757]) // the plain frame: the now node's border is Claude's colour
  expect(b.renders()).toBe(b.seen[3]!.renders)
  await first.unmount()
  const pane = await mount($, 'terminal', COLUMNS, 30)
  expect(b.seen[3]!.args.cells).toBe((await pane.find({ type: 'Raster' })).props.cells) // the last frame is the one a render draws
  expect(b.seen[0]!.renders).toBe(b.seen[3]!.renders)
})

test('F09-R27 a render between the blits ends the pulse: no further blit', async ($, on) => {
  const clock = mock.clock(on)
  const b = setup(on, 'graph')
  on('classic.SessionStart', () => ({}))
  await start($)
  await mount($, 'terminal', COLUMNS, 30)
  await b.read($)
  await clock.advance(100)
  expect(b.seen).toHaveLength(1)
  await clock.advance(80) // the second blit is out, the third is not
  expect(b.seen).toHaveLength(2)
  const before = b.renders()
  await $.classic.SessionStart({ source: 'clear' }) // empties the graph: the pane draws again
  await clock.advance(1)
  expect(b.renders()).toBeGreaterThan(before)
  await clock.advance(1000)
  expect(b.seen).toHaveLength(2)
})

test('F09-AC36 with view list a Read blits nothing and nothing throws', async ($, on) => {
  const clock = mock.clock(on)
  const b = setup(on, 'list')
  await start($)
  await mount($, 'terminal', COLUMNS, 30)
  await b.read($)
  await clock.advance(1100)
  expect(b.seen).toHaveLength(0)
})

test('F09-AC36 a blit answered deny changes nothing: the Read still returns its result', async ($, on) => {
  const clock = mock.clock(on)
  const b = setup(on, 'graph', 'nothing mounted')
  await start($)
  await mount($, 'terminal', COLUMNS, 30)
  const out = await b.read($)
  await clock.advance(1100)
  expect(b.seen).toHaveLength(4) // each ring is refused, the rest still follow
  expect(out).toEqual(read.result)
})

test('F09-R27 a step\'s thinking arrives during the pulse: without a card the graph shows none of it, so nothing is drawn again and all four blits follow', async ($, on) => {
  const clock = mock.clock(on)
  const b = setup(on, 'graph')
  const step: any = thinking.shown.find(r => r.event === 'turn.step')!
  on('turn.step', async function* () { yield* step.chunks.filter((c: any) => c.kind !== 'engine'); return step.result })
  await start($)
  await mount($, 'terminal', COLUMNS, 30)
  await b.read($)
  await clock.advance(100)
  for await (const _ of $.turn.step(step.input)); // the mod keeps its thinking
  expect(written.thinking).toHaveLength(1)
  await clock.advance(1000)
  expect(b.seen).toHaveLength(4)
})

test('F09-R27 a turn completes during the pulse: at live the graph shows nothing of its snapshot, so nothing is drawn again and all four blits follow', async ($, on) => {
  const clock = mock.clock(on)
  const b = setup(on, 'graph')
  await start($)
  await turn($)
  await mount($, 'terminal', COLUMNS, 30)
  await b.read($)
  await clock.advance(100)
  await complete($)
  await clock.advance(1000)
  expect(written.timeline.snapshots).toHaveLength(1)
  expect(b.seen).toHaveLength(4)
})

test('F09-R27 with a file selected the pulse carries the size of the raster its card leaves', async ($, on) => {
  const clock = mock.clock(on)
  const b = setup(on, 'graph', undefined, (read.input as any).file_path)
  await start($)
  const pane = await mount($, 'terminal', COLUMNS, 40)
  expect(await pane.find({ key: 'card' })).toBeUndefined() // not read yet
  await b.read($)
  await clock.advance(1100)
  const { rows } = (await pane.find({ type: 'Raster' })).props
  expect((await pane.find({ key: 'card' })).children.length).toBe(ROWS + 10 - rows)
  expect(b.seen.map(s => s.args.rows)).toEqual([rows, rows, rows, rows])
})

/** The graph in a mounted pane, the first turn over with one file read, the second under way, and that read's pulse done. */
async function secondTurn($: any, on: any) {
  const clock = mock.clock(on)
  const b = setup(on, 'graph')
  await start($)
  await turn($)
  await b.read($)
  await complete($)
  await turn($, 't2')
  await clock.advance(1000)
  const pane = await mount($, 'terminal', COLUMNS, 30)
  expect(b.seen).toHaveLength(0) // nothing was mounted
  return { b, clock, back: () => pane.press({ key: 'view-back' }), live: () => pane.press({ key: 'view-live' }) }
}

for (const [when, ms, blits] of [['in the queue', 0, 0], ['waiting for its delay', 30, 0], ['running', 100, 1]] as const)
  test(`F13 p while a pulse is ${when}: it draws nothing over the turn shown`, async ($, on) => {
    const { b, clock, back } = await secondTurn($, on)
    await b.read($)
    await clock.advance(ms)
    expect(b.seen).toHaveLength(blits)
    await back()
    expect(written.viewTurn).toBe(1)
    await clock.advance(1000)
    expect(b.seen).toHaveLength(blits)
  })

// The state a frame is made from is read one key after the other; `p` can come between any two of them.
for (const [what, key, skip] of [['first read of viewTurn', 'viewTurn', 0], ['read of layout', 'layout', 0], ['last read of viewTurn', 'viewTurn', 1]] as const)
  test(`F13 p while a frame of the pulse is being made, its ${what} not answered yet: it is not drawn over the turn shown`, async ($, on) => {
    const { b, clock, back } = await secondTurn($, on)
    await b.read($)
    await clock.advance(100)
    expect(b.seen).toHaveLength(1)
    let answer = () => {}
    b.late = { key, skip, until: new Promise(resolve => (answer = resolve)) }
    await clock.advance(100)
    expect(b.late).toBeNull() // the second frame waits for it
    await back()
    answer()
    await clock.advance(1000)
    expect(b.seen).toHaveLength(1)
  })

test('F13 while an earlier turn is shown a Read draws no pulse; at live again the next one has its four frames', async ($, on) => {
  const { b, clock, back, live } = await secondTurn($, on)
  await back()
  b.reads.length = 0
  await b.read($) // not a new file, so no layout pass follows
  await clock.advance(1000)
  expect(b.seen).toHaveLength(0)
  const reads = (key: string) => b.reads.filter(k => k === key).length
  expect(reads('viewTurn')).toBeGreaterThan(reads('view')) // the pulse has asked,
  expect(reads('layout')).toBe(reads('view')) // and made no frame: only the renders, which read `view` once each, read the layout
  await live()
  await clock.advance(1000)
  expect(b.seen).toHaveLength(0) // the one left out is not made up for
  await b.read($)
  await clock.advance(1000)
  expect(b.seen).toHaveLength(4)
})
