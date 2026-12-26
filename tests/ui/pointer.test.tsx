import { expect, mock, test } from 'claude-code/testing'
import { boxOf, cardCells, cardRows, decode, graphOf, lines, mountFullscreen, node, paneProps, seedState, start, textRows, ui } from './kit'

// F10: the pointer layer over the graph in the fullscreen terminal. It posts what was clicked and which key was pressed.

const link = (from: string, to: string) => ({ from, to, kind: 'import' as const, blind: false, guessed: false })
const GRAPH = graphOf([node('src/a.ts', 3), node('src/b.ts', 2), node('lib/c.ts', 1)], [link('src/a.ts', 'src/b.ts'), link('src/b.ts', 'lib/c.ts')])

// Turn 1 ended with src/a.ts alone, turn 2 with all three.
const EARLIER = graphOf([node('src/a.ts', 1)])
const TURNS = { turn: 3, timeline: { base: EARLIER, snapshots: [
  { turn: 1, at: 0, diff: { seq: 1, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } },
  { turn: 2, at: 0, diff: { seq: 3, files: GRAPH.files, moved: [], edgesAdded: GRAPH.edges, edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } },
] } }

/** Every state the mod writes and every call that leaves it, in order. The answer to "Ask why" comes after `holdsAnswer`. */
function effects(on: any, holdsAnswer: Promise<void>) {
  const seen: [string, unknown][] = []
  on('state.set', (_$: any, e: any, next: any) => (seen.push([`state ${e.key}`, e.value]), next(e)))
  on('prompt.fill', (_$: any, e: any) => (seen.push(['fill', e.text]), { isFilled: true }))
  on('model.fork', async (_$: any, e: any) => (seen.push(['fork', e.prompt]), await holdsAnswer, { value: { isAnswered: true, text: 'Because.', usage: {} } }))
  on('process.run', (_$: any, e: any) => (seen.push(['run', e.argv]), { value: { exitCode: 0, stdout: '', stderr: '' } }))
  return { seen, of: (what: string) => seen.filter(([w]) => w === what).map(([, value]) => value) }
}

/** A fullscreen pane with the graph of three files, and what the mod did in it (see `effects`). */
async function open($: any, on: any, { isFocused = true, holdsAnswer = Promise.resolve(), state = {} as Record<string, unknown> } = {}) {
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

test('F10-AC10 after a click on src/a.ts, typed at the prompt before, m in the layer fills the prompt once with " @src/a.ts ", and w makes one model call', async ($, on) => {
  const { pane, of } = await open($, on, { isFocused: false })
  await click(pane, 'a.ts')
  await pane.key({ key: 'm' })
  expect([of('fill'), of('fork')]).toEqual([[' @src/a.ts '], []])
  await pane.key({ key: 'w' })
  expect([of('fill').length, of('fork').length]).toEqual([1, 1])
  expect(await cardRows(pane)).toContain('  Because.')
})

for (const [where, back] of [['at live', 0], ['on an earlier turn', 1]] as const)
  test(`F10-AC10 every key of the pane does the same from the layer as from the pane, ${where}`, async ($, on) => {
    const { pane, seen } = await open($, on, { state: TURNS })
    /** What `act` does in a pane that shows the graph with the card of src/a.ts open. */
    const from = async (act: () => Promise<unknown>) => {
      for (const key of ['view-graph', 'view-live', ...Array.from({ length: back }, () => 'view-back')]) await pane.press({ key })
      await pane.post({ select: null })
      await pane.post({ select: 'src/a.ts' })
      const before = seen.length
      await act()
      return seen.slice(before)
    }
    await from(async () => {})
    const drawn: any[] = await pane.findAll({ type: 'Button' })
    expect(drawn.map(b => b.props.hotkey).sort()).toEqual(['0', '1', '2', '3', 'g', 'l', 'm', 'n', 'o', 'p', 'w', 'x'])
    const did: string[] = []
    for (const { key, props: { hotkey } } of drawn) {
      const pressed = await from(() => pane.press({ key })), heard = await from(() => pane.key({ key: hotkey }))
      expect([hotkey, heard]).toEqual([hotkey, pressed])
      did.push(...heard.map(([what]) => what))
    }
    expect([...new Set(did)].sort()).toEqual(['fill', 'fork', 'run', 'state selected', 'state view', 'state viewTurn', 'state why'])
  })

test('F10-AC10 a key that the pane does not draw just then does nothing: a card\'s without a card, a number without a file, one with ctrl or meta held, and every other', async ($, on) => {
  const { pane, seen } = await open($, on)
  const before = seen.length
  for (const key of ['m', 'w', 'o', 'x', '4', '9', 'G', 'q', 'tab', 'return', 'up', 'constructor', '']) await pane.key({ key })
  await pane.key({ key: 'l', ctrl: true })
  await pane.key({ key: 'l', meta: true })
  expect(seen.slice(before)).toEqual([])
})

test('F11-AC6 w pressed twice in the layer while the first answer is on its way makes one model call, and x still closes the card', async ($, on) => {
  const clock = mock.clock(on)
  const { pane, of } = await open($, on, { holdsAnswer: new Promise(() => {}) })
  await click(pane, 'a.ts')
  for (const key of ['w', 'w']) { void pane.key({ key }); await clock.settle() }
  expect(of('fork')).toHaveLength(1)
  expect(await cardRows(pane)).toContain('  Waiting for the answer…')
  void pane.key({ key: 'x' })
  await clock.settle()
  expect(await cardRows(pane)).toBeNull()
})

/** What the header says of the keys, and whether a key is dimmed that leads somewhere: one of the header, one under the graph. */
const keysIn = async (pane: any) => {
  const buttons: any[] = await pane.findAll({ type: 'Button' })
  return { hint: textRows(await pane.find({ key: 'where' })).at(-1), isDimmed: buttons.some(b => ['view-list', 'src/a.ts'].includes(b.key) && b.props.dimColor) }
}
const AT_PROMPT = { hint: 'ctrl+x tab for the keys', isDimmed: true }, IN_LAYER = { hint: 'esc for the prompt', isDimmed: false }

for (const [where, hit] of [['a file', (pane: any) => click(pane, 'a.ts')], ['empty space', async (pane: any) => clickAt(pane, ...(await empty(pane)))]] as const)
  test(`F10 after a click on ${where} from the prompt the header neither dims the keys nor says that the pane lacks the keyboard`, async ($, on) => {
    const { pane } = await open($, on, { isFocused: false })
    expect(await keysIn(pane)).toEqual(AT_PROMPT)
    await hit(pane)
    expect(await keysIn(pane)).toEqual(IN_LAYER)
    await pane.key({ key: '1' })
    expect(await keysIn(pane)).toEqual(IN_LAYER)
  })

/** The person pressing Enter at the prompt; `over` for what else submits one. DERIVED from the type: no recording holds a `prompt.submit`. */
const submit = ($: any, over: object = {}) => $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' }, ...over })

// Nobody tells when Escape gives the keyboard back to the prompt. What does show it: a button was clicked, the person sent a prompt, the conversation was cleared, the pane took the keyboard.
for (const [sign, act] of [
  ['a click on a button of the card, which gives it to the prompt', (pane: any) => pane.press({ key: 'card-m' })],
  ['a prompt the person sends', (_: any, $: any) => submit($)],
  ['one they send while Claude works, which waits its turn', (_: any, $: any) => submit($, { wait: true, turnId: 't1' })],
  ['/clear', (_: any, $: any) => $.classic.SessionStart({ source: 'clear' })],
] as const)
  test(`F10 the header says that the pane lacks the keyboard again after ${sign}`, async ($, on) => {
    on('prompt.submit', (_$: any, e: any) => ({ text: e.text }))
    on('classic.SessionStart', () => ({}))
    const { pane } = await open($, on, { isFocused: false })
    await click(pane, 'a.ts')
    expect(await keysIn(pane)).toEqual(IN_LAYER)
    await act(pane, $)
    expect(await keysIn(pane)).toEqual(AT_PROMPT)
  })

test('F10 a click on "Ask why" gives the keyboard to the prompt at once, not when the answer comes; and an answer that comes after another click on the graph leaves it with the layer', async ($, on) => {
  const clock = mock.clock(on)
  let answer = () => {}
  const { pane } = await open($, on, { isFocused: false, holdsAnswer: new Promise(resolve => { answer = resolve }) })
  await click(pane, 'a.ts')
  const pressed = pane.press({ key: 'card-w' })
  await clock.settle()
  expect(await keysIn(pane)).toEqual(AT_PROMPT)
  await click(pane, 'a.ts')
  expect(await keysIn(pane)).toEqual(IN_LAYER)
  answer()
  await pressed
  expect(await cardRows(pane)).toContain('  Because.')
  expect(await keysIn(pane)).toEqual(IN_LAYER)
})

for (const [what, act] of [
  ['a turn that starts by itself, as one whose prompt waited does', ($: any) => $.turn.start({ text: 'go on', turnId: 't2' })],
  ['a prompt that no key at this terminal sent', async ($: any) => { for (const kind of ['task-notification', 'scheduled-trigger', 'bridge']) await submit($, { origin: { kind } }) }],
] as const)
  test(`F10 after a click ${what} leaves the header as it is, because the layer still has the keyboard`, async ($, on) => {
    on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
    on('prompt.submit', (_$: any, e: any) => ({ text: e.text }))
    const { pane } = await open($, on, { isFocused: false })
    await click(pane, 'a.ts')
    await act($)
    expect(await keysIn(pane)).toEqual(IN_LAYER)
  })

test('F10 a pane that takes the keyboard from the layer says that Escape closes it, and does not remember the layer when it loses it', async ($, on) => {
  const { pane } = await open($, on, { isFocused: false })
  await click(pane, 'a.ts')
  await pane.redraw(paneProps(72, 34))
  expect(await keysIn(pane)).toEqual({ hint: 'esc closes', isDimmed: false })
  await pane.redraw({ ...paneProps(72, 34), isFocused: false })
  expect(await keysIn(pane)).toEqual(AT_PROMPT)
})

test('F10 a list has no layer, so after l in the layer the header says that the pane lacks the keyboard', async ($, on) => {
  const { pane } = await open($, on, { isFocused: false })
  await click(pane, 'a.ts')
  await pane.key({ key: 'l' })
  expect(await pane.find({ type: 'Client' })).toBeUndefined()
  expect(await keysIn(pane)).toEqual(AT_PROMPT)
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
  expect(await pane.drawn({ in: 'pointer' })).toEqual({ type: 'Box', props: { width: '100%', height: '100%' } }) // a text, of spaces too, would hide the graph
  await click(pane, 'a.ts')
  const stage: any[] = (await pane.find({ key: 'stage' })).children.filter(Boolean), raster = stage[0].props
  expect(stage.map(c => [c.type, (c.children ?? []).map((inner: any) => inner.type).includes('Client')])).toEqual([['Raster', false], ['Box', true], ['Box', false]])
  expect(stage[1].props).toMatchObject({ position: 'absolute', left: 0, top: 0, width: raster.columns, height: raster.rows })
  expect((await pane.find({ type: 'Client' })).props).toMatchObject({ width: raster.columns, height: raster.rows })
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

test('F10 an empty graph has the layer too: a click on its words selects nothing, and its keys work', async ($, on) => {
  const { pane, selected, of } = await open($, on, { state: { graph: graphOf([]) } })
  await clickAt(pane, 36, 14)
  await pane.key({ key: 'l' })
  expect([selected(), of('state view').at(-1)]).toEqual([[null], 'list'])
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
