import { expect, test } from 'claude-code/testing'
import { boxOf, cardCells, cardRows, decode, graphOf, lines, mountFullscreen, node, paneProps, seedState, start, ui } from './kit'

// F10: the pointer layer over the graph in the fullscreen terminal. It posts what was clicked.

const link = (from: string, to: string) => ({ from, to, kind: 'import' as const, blind: false, guessed: false })
const GRAPH = graphOf([node('src/a.ts', 3), node('src/b.ts', 2), node('lib/c.ts', 1)], [link('src/a.ts', 'src/b.ts'), link('src/b.ts', 'lib/c.ts')])

// Turn 1 ended with src/a.ts alone, turn 2 with all three.
const EARLIER = graphOf([node('src/a.ts', 1)])
const TURNS = { turn: 3, timeline: { base: EARLIER, snapshots: [
  { turn: 1, at: 0, diff: { seq: 1, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } },
  { turn: 2, at: 0, diff: { seq: 3, files: GRAPH.files, moved: [], edgesAdded: GRAPH.edges, edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } },
] } }

/** Every state the mod writes and every call that leaves it, in order. `holdsAnswer`: the answer to "Ask why" never comes. */
function effects(on: any, holdsAnswer: boolean) {
  const seen: [string, unknown][] = []
  on('state.set', (_$: any, e: any, next: any) => (seen.push([`state ${e.key}`, e.value]), next(e)))
  on('prompt.fill', (_$: any, e: any) => (seen.push(['fill', e.text]), { isFilled: true }))
  on('model.fork', (_$: any, e: any) => (seen.push(['fork', e.prompt]), holdsAnswer ? new Promise(() => {}) : { value: { isAnswered: true, text: 'Because.', usage: {} } }))
  on('process.run', (_$: any, e: any) => (seen.push(['run', e.argv]), { value: { exitCode: 0, stdout: '', stderr: '' } }))
  return { seen, of: (what: string) => seen.filter(([w]) => w === what).map(([, value]) => value) }
}

/** A fullscreen pane with the graph of three files, and what the mod did in it (see `effects`). */
async function open($: any, on: any, { isFocused = true, holdsAnswer = false, state = {} as Record<string, unknown> } = {}) {
  const { toasts } = ui(on)
  seedState(on, { graph: GRAPH, ...state })
  const { seen, of } = effects(on, holdsAnswer)
  await start($)
  const pane = await mountFullscreen($, 72, 34, isFocused)
  await pane.press({ key: 'view-graph' })
  return { pane, toasts, seen, of, selected: () => of('state selected') }
}

test('F10-AC2 a posted { select: "src/a.ts" } sets selected to src/a.ts', async ($, on) => {
  const { pane, selected } = await open($, on)
  await pane.post({ select: 'src/a.ts' })
  expect(selected()).toEqual(['src/a.ts'])
})

test('F10-AC4 a posted path that is not a node changes nothing, and neither does a post of any other shape', async ($, on) => {
  const { pane, selected, seen } = await open($, on)
  await pane.post({ select: 'src/a.ts' })
  const before = seen.length
  for (const data of [
    { select: 'src/gone.ts' }, { select: 'constructor' }, { select: 7 }, { select: ['src/b.ts'] }, { select: { path: 'src/b.ts' } }, { select: 'src/b.ts', key: 'x' }, { selected: 'src/b.ts' },
    { key: 1 }, { key: null }, { hover: 'src/b.ts' }, {}, [], ['src/b.ts'], 'src/b.ts', 1, true, null,
  ]) await pane.post(data as any)
  expect(seen.slice(before)).toEqual([])
  expect(selected()).toEqual(['src/a.ts'])
})

/** The person clicking the cell in the middle of the box, or tag, of the file called `name`. */
async function click(pane: any, name: string) {
  const raster = await pane.find({ type: 'Raster' }), box = boxOf(decode(raster), raster.props.columns, name)!
  await clickAt(pane, (box.left + box.right) >> 1, (box.top + box.bottom) >> 1)
}
const clickAt = (pane: any, x: number, y: number, button = 'left') => pane.pointer({ type: 'down', x, y, button })

/** A cell of the graph with nothing in or around it, off the card. */
async function empty(pane: any) {
  const raster = await pane.find({ type: 'Raster' }), { columns } = raster.props, rows = lines(decode(raster), columns), card = await cardCells(pane)
  for (let y = 0; y < rows.length; y++) if (!rows[y]!.slice(0, 3).trim() && !(card && y >= card.top && y <= card.bottom)) return [1, y] as const
  throw new Error('no empty cell')
}

test('F10-AC2 a click on a box, a tag or any cell of them opens the card of that file, and a click on another file moves it there', async ($, on) => {
  const { pane, selected } = await open($, on)
  const raster = await pane.find({ type: 'Raster' }), box = boxOf(decode(raster), raster.props.columns, 'a.ts')!
  expect(box.boxed).toBe(true)
  await click(pane, 'a.ts')
  expect((await cardRows(pane))![0]).toBe('src/a.ts')
  await click(pane, 'b.ts')
  expect((await cardRows(pane))![0]).toBe('src/b.ts')
  for (const [x, y] of [[box.left, box.top], [box.right, box.top], [box.left, box.bottom], [box.right, box.bottom]] as const) {
    await pane.post({ select: null })
    await clickAt(pane, x, y)
  }
  for (const [x, y] of [[box.left - 1, box.top], [box.right + 1, box.top], [box.left, box.top - 1], [box.left, box.bottom + 1]] as const) await clickAt(pane, x, y)
  expect(selected()).toEqual(['src/a.ts', 'src/b.ts', ...[1, 2, 3, 4].flatMap(() => [null, 'src/a.ts']), null, null, null, null])
})

test('F10-AC9 with src/a.ts selected, a click where no file is sets selected to null; the other mouse buttons, a move and a release do nothing', async ($, on) => {
  const { pane, selected } = await open($, on)
  await click(pane, 'a.ts')
  const [x, y] = await empty(pane)
  for (const button of ['right', 'middle']) await clickAt(pane, x, y, button)
  for (const type of ['move', 'up', 'enter', 'leave']) await pane.pointer({ type, x, y, button: 'left' })
  expect(selected()).toEqual(['src/a.ts'])
  await clickAt(pane, x, y)
  expect(selected()).toEqual(['src/a.ts', null])
  expect(await cardRows(pane)).toBeNull()
})

test('F10 a click on the floating card selects nothing, wherever it is and whichever file lies under it', async ($, on) => {
  const { pane, selected } = await open($, on)
  const covered = new Set<string>()
  for (const name of ['a.ts', 'c.ts']) {
    const raster = await pane.find({ type: 'Raster' }), cells = decode(raster), at = (file: string) => boxOf(cells, raster.props.columns, file)!
    await click(pane, name)
    const card = (await cardCells(pane))!, before = selected()
    for (let y = card.top; y <= card.bottom; y++) for (let x = card.left; x <= card.right; x++) {
      for (const file of ['a.ts', 'b.ts', 'c.ts']) if (x >= at(file).left && x <= at(file).right && y >= at(file).top && y <= at(file).bottom) covered.add(file)
      await clickAt(pane, x, y)
    }
    expect(selected()).toEqual(before)
    await pane.post({ select: null })
  }
  expect([...covered]).not.toEqual([]) // the card did lie over a file
})

test('F10-AC11 on the terminal without fullscreen, or where nothing says so, no layer is drawn, and the graph is; neither is one in the list or on another surface', async ($, on) => {
  const { pane } = await open($, on)
  expect(await pane.find({ type: 'Client' })).toBeDefined()
  await pane.press({ key: 'view-list' })
  expect(await pane.find({ type: 'Client' })).toBeUndefined()
  await pane.press({ key: 'view-graph' })
  await pane.unmount()
  const drawn = async (surface: 'terminal' | 'desktop', viewport?: object) => {
    const other = await $.ui.mount({ plugin: 'cc-graph', surface, component: 'Pane', requestId: 'cc-graph', props: paneProps(72, 34), ...(viewport && { viewport }) } as any)
    const has = { layer: !!(await other.find({ type: 'Client' })), graph: !!(await other.find({ type: 'Raster' })) }
    await other.unmount()
    return has
  }
  expect(await drawn('terminal')).toEqual({ layer: false, graph: true })
  expect(await drawn('terminal', { columns: 160, rows: 50, isFullscreen: false })).toEqual({ layer: false, graph: true })
  expect(await drawn('desktop', { columns: 160, rows: 50, isFullscreen: true })).toEqual({ layer: false, graph: false })
})

test('F10 the layer covers the graph cell for cell, over the picture and under the card', async ($, on) => {
  const { pane } = await open($, on)
  await click(pane, 'a.ts')
  const stage: any[] = (await pane.find({ key: 'stage' })).children.filter(Boolean), raster = stage[0].props
  expect(stage.map(c => [c.type, (c.children ?? []).map((inner: any) => inner.type).includes('Client')])).toEqual([['Raster', false], ['Box', true], ['Box', false]])
  expect(stage[1].props).toMatchObject({ position: 'absolute', left: 0, top: 0, width: raster.columns, height: raster.rows })
  expect((await pane.find({ type: 'Client' })).props).toMatchObject({ width: raster.columns, height: raster.rows })
  expect(await pane.drawn({ in: 'pointer' })).toEqual({ type: 'Box', props: { width: '100%', height: '100%' } }) // a text, of spaces too, would hide the graph
})

test('F10 a file without a place in the graph can\'t be selected by a post, though it is a node', async ($, on) => {
  const graph = graphOf(Array.from({ length: 40 }, (_, i) => node(`src/d${i}/f${i}.ts`, i + 1)))
  const { pane, selected } = await open($, on, { state: { graph } })
  const raster = await pane.find({ type: 'Raster' }), shown = (path: string) => !!boxOf(decode(raster), raster.props.columns, path.slice(path.lastIndexOf('/') + 1))
  const paths = Object.keys(graph.files), placed = paths.filter(shown)
  expect([placed.length > 5, placed.length < 40]).toEqual([true, true])
  for (const path of paths) await pane.post({ select: path })
  expect(selected()).toEqual(placed)
})

test('F10 on an earlier turn only the files drawn there can be clicked: where live has a box and that turn has none, a click closes the card', async ($, on) => {
  const { pane, selected } = await open($, on, { state: TURNS })
  const raster = await pane.find({ type: 'Raster' }), live = boxOf(decode(raster), raster.props.columns, 'b.ts')!
  await pane.press({ key: 'view-back' })
  await pane.press({ key: 'view-back' })
  await click(pane, 'a.ts')
  expect((await cardRows(pane))![0]).toBe('src/a.ts')
  await pane.post({ select: 'src/b.ts' })
  expect(selected()).toEqual(['src/a.ts'])
  await clickAt(pane, live.left + 1, live.top + 1)
  expect(selected()).toEqual(['src/a.ts', null])
})

test('F10 an empty graph has the layer too: a click on its words selects nothing', async ($, on) => {
  const { pane, selected } = await open($, on, { state: { graph: graphOf([]) } })
  await clickAt(pane, 36, 14)
  expect(selected()).toEqual([null])
})

test('F10 with 200 files and paths of 115 characters the layer takes at most half of the 100,000 characters its props may have', async ($, on) => {
  const files = Array.from({ length: 200 }, (_, i) => node(`${`src/${'deep/'.repeat(20)}`}f${String(i).padStart(3, '0')}${'x'.repeat(4)}.ts`, i + 1))
  expect(files[0]!.path).toHaveLength(115)
  const { pane } = await open($, on, { state: { graph: graphOf(files) } })
  await pane.redraw({ ...paneProps(500, 200) })
  const { props } = (await pane.find({ type: 'Client' })).props
  expect(props.files).toHaveLength(200)
  expect(JSON.stringify(props).length).toBeLessThan(50_000)
})

test('F10 where the paths are too long for a layer the graph is drawn without one, and no pane is refused for it', async ($, on) => {
  const { pane } = await open($, on, { state: { graph: graphOf(Array.from({ length: 200 }, (_, i) => node(`${'deep/'.repeat(120)}f${i}.ts`, i + 1))) } })
  await pane.redraw({ ...paneProps(500, 200) })
  expect((await pane.find({ type: 'Raster' })).props.columns).toBe(500)
  expect(await pane.find({ type: 'Client' })).toBeUndefined()
})
