import { expect, test } from 'claude-code/testing'
import type { Graph } from '../../types'
import { CARD_KEYS, TALL, cardCells, cardKeys, cardRows, firstTurn, graphOf, height, imports, mount, mountFullscreen, node, pickInList, rowsAbove, rowsBelow, seedState, shown, start, targets, textRows, ui, wheel, writes } from './kit'

// F17: the graph and the card in a pane that has only a few rows for them.

test('F17-AC14 at 96 columns 9 rows are enough for the graph, and with room for only 5 rows of it the list is drawn and says "Graph needs a taller pane"', async ($, on) => {
  const pane = await firstTurn($, on, 96, 9)
  expect((await shown(pane)).rows).toHaveLength(6)
  expect(height(await pane.drawn(), 96)).toBe(9)
  expect(textRows(await pane.drawn())).not.toContain('Graph needs a taller pane')
  await pane.unmount()
  const lower = await mountFullscreen($, 96, 8)
  expect(await lower.find({ type: 'Raster' })).toBeUndefined()
  expect(textRows(await lower.drawn())).toContain('Graph needs a taller pane')
})

for (const [bodyRows, rows, drawn] of [
  [9, 6, []], [10, 6, ['meter']], [11, 6, ['meter', 'note 2']], [12, 6, ['meter', 'note 1', 'note 2']],
  [13, 7, ['meter', 'note 1', 'note 2']], [21, 15, ['meter', 'note 1', 'note 2']], [22, 14, ['meter', 'legend', 'note 1', 'note 2']],
] as const)
  test(`F17 a pane ${bodyRows} rows high has ${rows} rows of graph with ${drawn.join(', ') || 'neither meter, legend nor notes'}: the legend gives way first, then the notes, the oldest before the newest, then the meter`, async ($, on) => {
    ui(on)
    seedState(on, { view: 'graph', graph: graphOf([node('src/a.ts', 1)]), notes: ['note 1', 'note 2'] })
    await start($)
    const pane = await mountFullscreen($, 96, bodyRows), texts = textRows(await pane.drawn())
    const kinds = texts.flatMap(t => (/^≈100 in 1 file/.test(t) ? 'meter' : / in context /.test(t) ? 'legend' : /^note \d$/.test(t) ? t : []))
    expect([(await shown(pane)).rows.length, kinds]).toEqual([rows, [...drawn]])
    expect(texts.some(t => t.includes(' now '))).toBe(true)
    expect(height(await pane.drawn(), 96)).toBe(bodyRows)
  })

const click = (pane: any, { left, top }: { left: number; top: number }) => pane.pointer({ type: 'down', x: left, y: top, button: 'left' })

const ALONE = graphOf([node('src/a.ts', 1)]) // fits in six rows

/** `graph` in a fullscreen pane that has `rows` for it. */
async function open($: any, on: any, graph: Graph, { columns = 72, rows = 6 } = {}) {
  const values: Record<string, unknown> = { graph }
  ui(on)
  on('ui.scroll', () => ({}))
  seedState(on, values)
  const all = writes(on)
  await start($)
  let pane = await mountFullscreen($, columns, rows + 3)
  await pane.press({ key: 'view-graph' })
  for (let more = 4; (await pane.find({ type: 'Raster' }))?.props.rows !== rows; more++) { // in a narrow pane the header is higher
    await pane.unmount()
    pane = await mountFullscreen($, columns, rows + more)
  }
  return { pane, all, values }
}

/** Looks at the card of the file at `path` in a graph on `rows` rows: whole within them, with all its keys, and beside what is in view of the file, which it returns. */
async function lookAt(pane: any, path: string, columns: number, rows: number, where: string) {
  const card = (await cardCells(pane))!, file = (await targets(pane)).find(f => f.path === path)
  expect([where, (await shown(pane)).rows.length, card.top >= 0, card.bottom < rows]).toEqual([where, rows, true, true])
  expect([where, height(await pane.find({ key: 'card' }), columns - (columns >= 56 ? 2 : 0))]).toEqual([where, card.bottom - card.top + 1])
  expect([where, await cardKeys(pane)]).toEqual([where, CARD_KEYS])
  if (columns >= 56) expect([where, (await cardRows(pane))![0]]).toEqual([where, path])
  if (file) expect([where, file.top > card.bottom || file.top + file.rows <= card.top]).toEqual([where, true])
  return { card, file }
}

/** At every scroll position clicks each file in view, and looks at its card; what was in view of them. */
async function clickAll($: any, pane: any, columns: number, rows: number) {
  const seen = new Set<string>()
  await wheel($, -300)
  for (let at = 0, before = -1; at !== before; await wheel($, 1), before = at, at = await rowsAbove(pane))
    for (const file of await targets(pane)) {
      await click(pane, file)
      const where = `${file.path} from ${file.top} on with ${at} rows above`, now = (await lookAt(pane, file.path, columns, rows, where)).file!
      // It moved only where a card of three rows had no room on either side, and then to the nearer edge.
      const hadRoom = Math.max(file.top, rows - file.top - file.rows) >= 3, edge = file.top <= rows - file.top - file.rows ? 0 : rows - file.rows
      expect([where, now.top, now.rows]).toEqual([where, hadRoom ? file.top : edge, file.rows])
      seen.add(!hadRoom ? `moved ${now.top > file.top ? 'down' : 'up'}` : file.rows === 1 ? 'one row' : file.rows === 2 ? 'cut' : 'whole')
      await pane.key({ key: 'x' })
      await wheel($, -300)
      await wheel($, at)
      expect(await rowsAbove(pane)).toBe(at)
    }
  return [...seen].sort()
}

test('F17-AC6 with 6 visible rows a click on any file of the first turn that is in view draws its card whole within them, with all its keys, and beside the file', { timeoutMs: 60_000 }, async ($, on) => {
  await clickAll($, await firstTurn($, on, 96, 9), 96, 6)
})

for (const [what, graph, columns, seen] of [
  ['scrolls', TALL, 96, ['cut', 'moved down', 'moved up', 'one row', 'whole']], ['scrolls', TALL, 24, ['one row']],
  ['fits', ALONE, 96, ['moved up']], ['fits', ALONE, 40, ['moved up']], ['fits', ALONE, 24, ['moved up']],
] as const)
  test(`F17-AC6 with 6 visible rows, ${columns} columns wide, a click on any file in view of a graph that ${what} draws its card whole within them, with all its keys, beside what is in view of its box`, { timeoutMs: 60_000 }, async ($, on) => {
    const { pane } = await open($, on, graph, { columns })
    expect(await clickAll($, pane, columns, 6)).toEqual([...seen])
  })

/** Scrolls `TALL` until the box of `src/a.ts` starts in row `top` of those in view, and clicks it; how many rows are above then. */
async function clickBox($: any, pane: any, top: number) {
  await wheel($, -300)
  await wheel($, 29 - top)
  const file = (await targets(pane)).find(f => f.path === 'src/a.ts')!
  expect([file.top, file.rows]).toEqual([top, 3])
  await click(pane, file)
  return rowsAbove(pane)
}

test('F17 after a card has moved the graph no read of Claude does, and the graph stays there when the card is closed', async ($, on) => {
  const { pane, values, all } = await open($, on, TALL, { columns: 96 })
  /** Claude reads a file: it is the now node after that. */
  const read = async (path: string) => { const { graph } = values as { graph: Graph }; values.graph = { ...graph, seq: graph.seq + 1, files: { ...graph.files, [path]: { ...graph.files[path]!, touched: graph.seq + 1 } } }; await pane.redraw() }
  const [HIGH, LOW] = ['d02/f2.ts', 'd13/f13.ts']
  await read('src/a.ts')
  const { top } = (await targets(pane)).find(f => f.path === 'src/a.ts')! // nobody has scrolled: the graph follows
  expect(top).toBe(2)
  const before = all.length
  await click(pane, (await targets(pane)).find(f => f.path === 'src/a.ts')!)
  expect(all.slice(before).map(w => w.key)).toEqual(['selected', 'firstRow'])
  const { says } = await shown(pane)
  for (const path of [HIGH, LOW]) { await read(path); expect((await shown(pane)).says).toBe(says) }
  await pane.key({ key: 'x' })
  expect([await cardRows(pane), (await shown(pane)).says]).toEqual([null, says])
})

for (const rows of [6, 7, 11])
  for (const [way, side] of [[1, 'bottom'], [-1, 'top']] as const)
    test(`F17 in ${rows} rows a tick ${way > 0 ? 'down' : 'up'} at a time scrolls the box of a selected file out of view: the card is beside it on the way, then stays at the ${side}, and its keys still work`, { timeoutMs: 60_000 }, async ($, on) => {
      const filled: string[] = []
      on('prompt.fill', (_$: any, e: any) => (filled.push(e.text), { isFilled: true }))
      const { pane } = await open($, on, TALL, { columns: 96, rows })
      let at = await clickBox($, pane, way > 0 ? rows - 3 : 0), before = await lookAt(pane, 'src/a.ts', 96, rows, 'clicked'), gone = 0
      expect(before.card.top).toBe(way > 0 ? 0 : rows - before.card.bottom + before.card.top - 1)
      for (let tick = 1; ; tick++) {
        await wheel($, way)
        const now = await rowsAbove(pane), { card, file } = await lookAt(pane, 'src/a.ts', 96, rows, `tick ${tick}`)
        if (now === at) break // the end of the graph
        expect([tick, Math.sign(now - at)]).toEqual([tick, way])
        if (!file) {
          expect([tick, card]).toEqual([tick, before.card])
          expect([tick, side === 'top' ? card.top : card.bottom]).toEqual([tick, side === 'top' ? 0 : rows - 1])
          gone++
        }
        before = { card, file }
        at = now
      }
      expect(gone).toBeGreaterThan(10)
      await pane.key({ key: 'm' })
      expect(filled).toEqual([' @src/a.ts '])
      const { says } = await shown(pane)
      await pane.key({ key: 'x' })
      expect(await cardRows(pane)).toBeNull()
      expect((await shown(pane)).says).toBe(says)
    })

for (const [way, key] of [[1, 'pagedown'], [-1, 'pageup']] as const)
  test(`F17 ${key} in 11 rows takes the box of a selected file out of view at once, and the card stays at the side it was on: through the list and back, and until the box is in view again or another file is clicked`, async ($, on) => {
    on('classic.SessionStart', () => ({}))
    const { pane } = await open($, on, TALL, { columns: 96, rows: 11 }), side = async () => { const card = (await cardCells(pane))!; return card.top === 0 ? 'top' : card.bottom === 10 ? 'bottom' : card }
    // Its box is at the edge it leaves last, so the page takes all of it past the card.
    await clickBox($, pane, way > 0 ? 7 : 1)
    const was = way > 0 ? 'top' : 'bottom'
    expect(await side()).toBe(was)
    await pane.key({ key })
    expect([(await targets(pane)).some(f => f.path === 'src/a.ts'), await side()]).toEqual([false, was])
    for (const other of ['view-list', 'view-graph']) await pane.press({ key: other })
    expect(await side()).toBe(was)
    await wheel($, way)
    expect(await side()).toBe(was)
    await wheel($, -way * 5) // the box comes back at the edge it left by, where the card was
    await lookAt(pane, 'src/a.ts', 96, 11, 'back')
    expect(await side()).toBe(way > 0 ? 'bottom' : 'top')
    await pane.key({ key: way > 0 ? 'pageup' : 'pagedown' })
    await pane.key({ key: 'x' })
    const file = (await targets(pane)).find(f => f.path !== 'src/a.ts' && Math.max(f.top, 11 - f.top - f.rows) >= 3)!
    await click(pane, file)
    expect(await side()).toBe(file.top >= 11 - file.top - file.rows ? 'top' : 'bottom') // its own place, and not where the other card was
  })

test('F17 with 6 visible rows the last one counts what a card has pushed out of view, also past an end of the graph and in a graph that fits', { timeoutMs: 60_000 }, async ($, on) => {
  const { pane, values } = await open($, on, TALL, { columns: 96 }), seen = new Set<string>()
  // The graph with the box of a file in its last folder, then in its first one.
  const [low, lower] = ['h', 'i'].map(n => `lib/${n.repeat(50)}.ts`) as [string, string] // too wide for one line, so that the folder is a row higher than the box beside it
  const libs = ['lib/g.ts', low, lower].map(path => node(path, 1, { state: 'ghost', tokens: null, seen: '' })), chain = Array.from({ length: 5 }, (_, i) => `d${i}/f${i}.ts`)
  const links = [...chain.slice(1).map((path, i) => imports(chain[i]!, path)), imports('lib/g.ts', low), imports('lib/g.ts', lower)]
  const files = [node('src/a.ts', 9), ...libs, ...chain.map(path => node(path, 2))]
  for (const [where, graph] of [
    ['at the end', graphOf(files, [...links, ...['src/a.ts', 'lib/g.ts'].map(to => imports(chain[4]!, to))])], ['at the top', graphOf(files, [...links, ...['src/a.ts', 'lib/g.ts'].map(from => imports(from, chain[0]!))])], ['alone', ALONE],
  ] as const) {
    values.graph = graph
    for (let first = 0; first < 40; first++) {
      await pane.key({ key: 'x' })
      await pane.redraw()
      await wheel($, -300)
      await wheel($, first)
      const file = (await targets(pane)).find(f => f.path === 'src/a.ts'), above = await rowsAbove(pane), below = await rowsBelow(pane)
      if (!file || file.rows < 3) continue
      await click(pane, file)
      const by = file.top - (await targets(pane)).find(f => f.path === 'src/a.ts')!.top // how far the card moved the graph up
      if (!by) continue
      expect([where, first, by, await rowsAbove(pane), await rowsBelow(pane)]).toEqual([where, first, by, Math.max(above + by, 0), Math.max(below - by, 0)])
      seen.add(above + by < 0 || below - by < 0 ? `${where}, past it` : where)
    }
  }
  expect([...seen]).toEqual(expect.arrayContaining(['at the end, past it', 'at the top', 'alone, past it']))
})

test('F17 a file picked in the list has its card beside its box in 6 rows, and stays where it is when the card is closed', async ($, on) => {
  const { pane } = await open($, on, TALL, { columns: 96 })
  await wheel($, -300)
  await pickInList(pane, 'src/a.ts')
  const { file } = await lookAt(pane, 'src/a.ts', 96, 6, 'picked'), { says } = await shown(pane)
  expect([0, 3]).toContain(file!.top)
  await pane.press({ key: 'card-x' })
  expect((await shown(pane)).says).toBe(says)
  await wheel($, 1)
  expect((await targets(pane)).find(f => f.path === 'src/a.ts')!.top).toBe(file!.top - 1)
})

test('F17 a pane that becomes lower while a card is open keeps the card beside its box, and each tick of the wheel moves the graph on from there', async ($, on) => {
  const { pane } = await open($, on, TALL, { columns: 96, rows: 11 })
  await clickBox($, pane, 2)
  await pane.unmount()
  const low = await mountFullscreen($, 96, 9), { file } = await lookAt(low, 'src/a.ts', 96, 6, 'lower')
  expect([file!.top, file!.rows]).toEqual([3, 3])
  await wheel($, -1)
  expect((await lookAt(low, 'src/a.ts', 96, 6, 'a tick up')).file!.top).toBe(4) // counted from what is on the screen, not from the row written before
  await wheel($, 2)
  expect((await lookAt(low, 'src/a.ts', 96, 6, 'two on')).file!.top).toBe(0)
  await wheel($, -1)
  expect((await lookAt(low, 'src/a.ts', 96, 6, 'and back')).file!.top).toBe(3)
})

test('F17 with a card open in 6 rows, a turn before the file was there leaves the graph where it is, though it has no card then', async ($, on) => {
  const live = { ...TALL, files: { ...TALL.files, 'src/a.ts': node('src/a.ts', 99) } }, { 'src/a.ts': _, ...before } = live.files
  const { pane, values } = await open($, on, live, { columns: 96 })
  const empty = { seq: 98, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] }
  Object.assign(values, { selected: 'src/a.ts', turn: 2, timeline: { base: { ...live, files: before }, snapshots: [{ turn: 1, at: 0, diff: empty }] } })
  await pane.redraw()
  const { file } = await lookAt(pane, 'src/a.ts', 96, 6, 'live'), { says } = await shown(pane)
  expect(file!.top).toBe(3) // moved for the card, as it follows Claude to row 2
  await pane.press({ key: 'view-back' })
  expect([await cardRows(pane), (await shown(pane)).says]).toEqual([null, says])
})

test('F17 on the desktop, whose pane scrolls by itself, a graph in a low pane keeps the 8 rows it had', async ($, on) => {
  ui(on, { isPlaced: true }, ['desktop'])
  seedState(on, { view: 'graph', graph: ALONE })
  await start($)
  expect((await (await mount($, 'desktop', 96, 8)).find({ type: 'Svg' })).props.height).toBe(8 * 20)
})
