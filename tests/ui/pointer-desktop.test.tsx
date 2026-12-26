import reference from '../../fixtures/sessions/reference'
import { expect, mock, test } from 'claude-code/testing'
import { observe } from '../events/kit'
import { GOLDEN, cardCells, cardRows, graphOf, imports, mount, node, paneProps, seedState, start, textRows, ui, writes } from './kit'

// F10: the pointer layer over the two pictures of the desktop app. A layer counts in cells and a picture in pixels, so these tests read the pixels from the picture.

const GRAPH = graphOf([node('src/a.ts', 3, { change: 'edited', added: 2 }), node('src/b.ts', 2), node('lib/c.ts', 1)], [imports('src/a.ts', 'src/b.ts'), imports('src/b.ts', 'lib/c.ts')])

/** The recorded Read of `src/auth/login.ts`, which imports two files, in the first turn of the reference session. */
const [, login] = reference.events.filter(c => c.event === 'tool.call' && c.process === 1 && c.input?.tool === 'Read') as any[]

const pictures = async (pane: any): Promise<any[]> => (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props)

async function open($: any, on: any, { columns = 89, rows = 34, state = {} as Record<string, unknown> } = {}) {
  mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop'], null)
  const set = writes(on)
  seedState(on, { graph: GRAPH, ...state })
  on('state.get', { key: 'view' } as any, async (_$: any, e: any, next: any) => {
    const read = await next(e)
    return read.value?.value === undefined ? { value: { ...read.value, value: 'graph' } } : read
  })
  await start($)
  const pane = await $.ui.mount({ plugin: 'cc-graph', surface: 'desktop', component: 'Pane', requestId: 'cc-graph', props: paneProps(columns, rows) })
  return { pane, set, selected: () => set.filter(w => w.key === 'selected').map(w => w.value) }
}

/** The pixels of the box of the file called `name`, from its rect in the first picture: the last one before the name. */
async function boxOf(pane: any, name: string) {
  const [graph] = await pictures(pane), before = graph.source.slice(0, graph.source.indexOf(`>${name}<`))
  const [x, y, w, h] = [...before.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="10"/g)].at(-1)!.slice(1).map(Number) as [number, number, number, number]
  return { x, y, w, h }
}

/** The lit import lines of a second picture. */
const linesOf = (source: string) => [...source.matchAll(/<g [^>]*marker-end=[^>]*>(.*?)<\/g>/g)].reduce((n, [, lines]) => n + lines!.split('<path').length - 1, 0) // each with a head at its end

/** The pixels a picture is drawn in, whatever it is shown in. */
const ownSize = (source: string) => /viewBox="0 0 (\d+) (\d+)"/.exec(source)!.slice(1).map(Number) as [number, number]

/** A pointer event at the pixel `px, py` of the pictures, as the layer hears it: in its cells, with the fraction. */
async function at(pane: any, px: number, py: number, type: 'move' | 'down' = 'move') {
  const [graph] = await pictures(pane), { columns, rows } = (await pane.find({ type: 'Client' })).props.props, [width, height] = ownSize(graph.source)
  const fine = { x: (px / width) * columns, y: (py / height) * rows }
  await pane.pointer({ type, x: Math.floor(fine.x), y: Math.floor(fine.y), fine, ...(type === 'down' && { button: 'left' }) })
}
const click = (pane: any, px: number, py: number) => at(pane, px, py, 'down')
const onto = async (pane: any, name: string, type: 'move' | 'down' = 'move') => {
  const b = await boxOf(pane, name)
  await at(pane, b.x + b.w / 2, b.y + b.h / 2, type)
}

for (const columns of [64, 120])
  test(`F10-AC13 F10-AC2 in a pane ${columns} columns wide a click in the middle of the box of src/a.ts selects it`, async ($, on) => {
    const { pane, selected } = await open($, on, { columns })
    await onto(pane, 'a.ts', 'down')
    expect(selected()).toEqual(['src/a.ts'])
  })

test('F10-AC12 when the pointer moves onto the box of src/a.ts the layer frames it and shows its path, state and change, and no state is written', async ($, on) => {
  const { pane, set } = await open($, on)
  const before = set.length
  await onto(pane, 'a.ts')
  const drawn = await pane.drawn({ in: 'pointer' })
  expect(textRows(drawn)).toEqual(['src/a.ts', '● in context · edited +2 −0'])
  expect(drawn.children.find((c: any) => c.props.key === 'box').props).toMatchObject({ borderStyle: 'round', borderColor: 'claude' })
  expect(set.slice(before)).toEqual([])
})

test('F10 the lines of the file under the pointer light up in the second picture, which leaves the first as it was, and go with the pointer', async ($, on) => {
  const { pane, set } = await open($, on)
  const [graph, plain] = await pictures(pane), before = set.length
  await onto(pane, 'a.ts')
  const [same, lit] = await pictures(pane)
  expect(same.source).toBe(graph.source)
  expect(linesOf(lit.source)).toBe(1) // a.ts imports b.ts
  expect(lit.source).not.toContain('filter="url(#soft)"') // the halo is the selected file's alone
  await onto(pane, 'b.ts')
  await pane.advance(60)
  expect(linesOf((await pictures(pane))[1].source)).toBe(2)
  await at(pane, 1, 1)
  await pane.advance(60)
  expect((await pictures(pane))[1].source).toBe(plain.source)
  expect(set.slice(before)).toEqual([])
})

test('F10-AC4 a post naming a path that is not a node, or one of another shape, changes nothing', async ($, on) => {
  const { pane, set } = await open($, on)
  const [, plain] = await pictures(pane), before = set.length
  for (const post of [{ select: 'src/no.ts' }, { select: 1 }, { hover: 'src/no.ts' }, { hover: 1 }, { select: 'src/a.ts', hover: null }, { other: 'src/a.ts' }]) await pane.post(post)
  expect(set.slice(before)).toEqual([])
  expect((await pictures(pane))[1].source).toBe(plain.source)
})

test('F10-AC9 with src/a.ts selected a click where no file is closes the card', async ($, on) => {
  const { pane, selected } = await open($, on)
  await onto(pane, 'a.ts', 'down')
  await click(pane, 1, 1)
  expect(selected()).toEqual(['src/a.ts', null])
  expect(await cardRows(pane)).toBeNull()
})

test('F10 a click between two boxes that are close together selects neither', async ($, on) => {
  const { pane, selected } = await open($, on)
  const boxes = await Promise.all(['a.ts', 'b.ts', 'c.ts'].map(name => boxOf(pane, name)))
  for (const b of boxes) for (const [px, py] of [[b.x - 6, b.y + b.h / 2], [b.x + b.w + 6, b.y + b.h / 2], [b.x + b.w / 2, b.y - 2], [b.x + b.w / 2, b.y + b.h + 2]] as const) await click(pane, px, py)
  expect(selected().every(path => path === null)).toBe(true)
  for (const b of boxes) {
    await click(pane, b.x + 2, b.y + 2)
    await pane.key({ key: 'x' }) // the card would float over the next box
  }
  expect(selected().filter(Boolean)).toEqual(['src/a.ts', 'src/b.ts', 'lib/c.ts'])
})

test('F10-AC10 after a click m in the layer fills the prompt once, w asks once and x closes the card', async ($, on) => {
  const filled: string[] = [], forked: string[] = []
  on('prompt.fill', (_$: any, e: any) => (filled.push(e.text), { isFilled: true }))
  on('model.fork', (_$: any, e: any) => (forked.push(e.prompt), { value: { isAnswered: true, text: 'Because.', usage: {} as any } }))
  const { pane } = await open($, on)
  await onto(pane, 'a.ts', 'down')
  await pane.key({ key: 'm' })
  await pane.key({ key: 'w' })
  expect([filled, forked.length]).toEqual([[' @src/a.ts '], 1])
  await pane.key({ key: 'x' })
  expect(await cardRows(pane)).toBeNull()
})

test('F10-AC16 F10-AC17 the layer has exactly as many rows as the pictures are high, and every offset and size over the graph is a whole number of cells', async ($, on) => {
  const { pane } = await open($, on, { state: { graph: graphOf([node('src/a.ts', 1), node('src/ghost.ts', 2, { state: 'ghost', tokens: null })]) } })
  const [graph] = await pictures(pane), layer = (await pane.find({ type: 'Client' })).props
  expect([layer.width, layer.height, layer.props.columns]).toEqual(['100%', graph.height / 20, 89])
  for (const name of ['a.ts', 'ghost.ts']) {
    const [x, y] = [...graph.source.slice(0, graph.source.indexOf(`>${name}<`) + 1).matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)].at(-1)!.slice(1).map(Number) as [number, number]
    await at(pane, x + 2, y - 3) // in the name
    const boxes = (await pane.drawn({ in: 'pointer' })).children
    expect(boxes.length).toBeGreaterThan(0)
    for (const { props } of boxes) for (const n of [props.left, props.top, props.width, props.height]) expect(Number.isInteger(n)).toBe(true)
  }
})

for (const columns of [57, 89, 122])
  test(`F10-AC17 in a pane ${columns} columns wide the card over the pictures starts at a whole cell and is whole cells wide, for every file`, async ($, on) => {
    const state: Record<string, unknown> = { graph: GOLDEN }, { pane } = await open($, on, { columns, state })
    for (const path of Object.keys(GOLDEN.files)) {
      await pane.post({ select: path })
      const { position, left, width, top, bottom } = (await pane.find({ key: 'card' })).props
      expect([position, [left, width, top ?? bottom].every(Number.isInteger), left + width <= columns]).toEqual(['absolute', true, true])
    }
  })

test('F10 a layer whose pane is resized many times in a row stays, and still hears a click at the bottom of the graph', async ($, on) => {
  const { pane, selected } = await open($, on)
  await onto(pane, 'a.ts')
  for (let i = 0; i < 30; i++) await pane.redraw(paneProps(64 + (i % 5) * 14, 34))
  await onto(pane, 'c.ts', 'down')
  expect(selected()).toEqual(['lib/c.ts'])
})

for (const surface of ['vscode', 'mobile'] as const)
  test(`F10 ${surface} draws the pictures without a layer`, async ($, on) => {
    ui(on, { isPlaced: true }, [surface], null)
    seedState(on, { graph: GRAPH, view: 'graph' })
    await start($)
    const pane = await $.ui.mount({ plugin: 'cc-graph', surface, component: 'Pane', requestId: 'cc-graph', props: paneProps(89, 34) })
    expect((await pictures(pane)).length).toBe(2)
    expect(await pane.find({ type: 'Client' })).toBeUndefined()
  })

test('F10 after a click that no move came before, the lines go out once the card is closed and the pointer is on no file', async ($, on) => {
  const { pane } = await open($, on)
  const [, plain] = await pictures(pane)
  await onto(pane, 'a.ts', 'down')
  await pane.key({ key: 'x' })
  await at(pane, 1, 1)
  await pane.advance(60)
  expect((await pictures(pane))[1].source).toBe(plain.source)
})

test('F10 a click on the card selects nothing under it, and the pointer over it frames no file', async ($, on) => {
  const { pane, selected } = await open($, on)
  await onto(pane, 'a.ts', 'down')
  const card = (await cardCells(pane))!, [graph] = await pictures(pane), px = (card.left + 1) * 8.8, py = card.top * 20 + 10
  expect(py).toBeLessThan(graph.height)
  await click(pane, px, py)
  await at(pane, px, py)
  expect(selected()).toEqual(['src/a.ts'])
  expect((await pane.drawn({ in: 'pointer' })).children ?? []).toEqual([])
})

test('F10 at every width the frame and the label of each file, a tag too, stay inside the pictures and in whole cells', async ($, on) => {
  const long = `src/${'deep/'.repeat(12)}component.tsx`
  const { pane } = await open($, on, { state: { graph: graphOf([node('src/a.ts', 3), node(long, 2), node('lib/ghost.ts', 1, { state: 'ghost', tokens: null })]) } })
  for (const columns of [30, 57, 89, 122]) {
    await pane.redraw(paneProps(columns, 34))
    const [graph] = await pictures(pane)
    for (const [, x, y] of graph.source.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="1(?:1\.5|3)"/g)) {
      await at(pane, Number(x) + 2, Number(y) - 3)
      const { columns: width, rows: height } = (await pane.find({ type: 'Client' })).props.props, { children } = await pane.drawn({ in: 'pointer' })
      expect(children.map((c: any) => c.props.key)).toEqual(['box', 'label'])
      for (const { props: b } of children) {
        for (const n of [b.left, b.top, b.width, b.height]) expect(Number.isInteger(n)).toBe(true)
        expect(b.left >= 0 && b.top >= 0 && b.left + b.width <= width && b.top + b.height <= height).toBe(true)
      }
    }
  }
})

test('F10-AC5 a file the picture had to leave out takes no click', async ($, on) => {
  // Paths so long, files so many and imports so many that files never opened leave the picture.
  const files = Array.from({ length: 200 }, (_, i) => node(`src/${'d'.repeat(100)}/file-${String(i).padStart(3, '0')}.ts`, i + 1, i % 2 ? {} : { state: 'ghost', tokens: null }))
  const edges = Array.from({ length: 700 }, (_, i) => imports(files[i % 200]!.path, files[(i * 7 + 3) % 200]!.path))
  const { pane } = await open($, on, { state: { graph: graphOf(files, edges) } })
  const [graph] = await pictures(pane), { props } = (await pane.find({ type: 'Client' })).props
  const shapes = [...graph.source.matchAll(/<rect [^>]*rx="(?:9|10)"/g)].length
  expect(shapes).toBeLessThan(files.length)
  expect(props.files.length).toBe(shapes)
})

test('F10-AC14 a hover draws the second picture again, which goes on with what plays and lights the lines beside it', async ($, on) => {
  const clock = mock.clock(on)
  ui(on, { isPlaced: true }, ['desktop'], null)
  on('tool.call', () => login!.result)
  observe(on)
  on('process.run', (_$: any, e: any) => ({ value: { exitCode: 0, stdout: e.argv[1] === 'rev-parse' ? '/w\n' : '', stderr: '' } }) as any)
  await start($)
  const pane = await mount($, 'desktop', 89, 40)
  await $.tool.call(login!.input)
  await clock.advance(100) // the layout pass
  const playedFor = async () => -Number(/class="flash"[^>]*animation-delay:(-?\d+)ms/.exec((await pictures(pane))[1].source)?.[1])
  await clock.advance(200)
  await onto(pane, 'login.ts')
  expect(await playedFor()).toBe(300) // as long ago as the Read, so nothing starts over
  expect(linesOf((await pictures(pane))[1].source)).toBe(2) // login.ts imports two files
})

test('F10-AC13 F10-AC16 the layer takes where the pointer is as a share of the size it was laid out in, whatever that is', async ($, on) => {
  const { pane, selected } = await open($, on)
  const { columns: width, rows: height } = (await pane.find({ type: 'Client' })).props.props, [wide, high] = ownSize((await pictures(pane))[0].source), paths = ['a.ts', 'c.ts'] as const
  for (const [i, scale] of [1.6, 0.7].entries()) {
    const columns = Math.round(width * scale), rows = Math.round(height * scale)
    await pane.resize({ columns, rows })
    const b = await boxOf(pane, paths[i]!), fine = { x: ((b.x + b.w / 2) / wide) * columns, y: ((b.y + b.h / 2) / high) * rows }
    await pane.pointer({ type: 'down', x: Math.floor(fine.x), y: Math.floor(fine.y), fine, button: 'left' })
    await pane.key({ key: 'x' })
  }
  expect(selected().filter(Boolean)).toEqual(['src/a.ts', 'lib/c.ts'])
})

test('F10-AC13 within one cell the fraction decides whether a click is on the box or in the gap beside it', async ($, on) => {
  const { pane, selected } = await open($, on)
  const b = await boxOf(pane, 'a.ts'), x = b.x + b.w / 2, row = (y: number) => Math.floor(y / 20)
  expect(row(b.y - 3)).toBe(row(b.y + 3))
  await click(pane, x, b.y - 3)
  await click(pane, x, b.y + 3)
  expect(selected()).toEqual([null, 'src/a.ts'])
})

test('F10-AC13 the same across: in a layer half as wide as the pictures, one of its cells holds the edge of a box', async ($, on) => {
  const { pane, selected } = await open($, on, { columns: 90 })
  const { height, props: { files } } = (await pane.find({ type: 'Client' })).props
  await pane.resize({ columns: 45, rows: height })
  const [file, edge, inward] = files.flatMap((f: any) => [[f, f.left, 1], [f, f.left + f.columns, -1]]).find(([, x]: any) => x % 2)
  for (const x of [edge - 0.4 * inward, edge + 0.4 * inward]) await pane.pointer({ type: 'down', x: Math.floor(x / 2), y: file.top + 1, fine: { x: x / 2, y: file.top + 1.5 }, button: 'left' })
  expect(selected()).toEqual([null, file.path])
})

test('F10 when the pointer leaves the pictures the frame, the label and the lines go', async ($, on) => {
  const { pane } = await open($, on), [, plain] = await pictures(pane)
  await onto(pane, 'a.ts')
  expect((await pictures(pane))[1].source).not.toBe(plain.source)
  const b = await boxOf(pane, 'a.ts')
  await pane.pointer({ type: 'leave', x: Math.floor((b.x + b.w / 2) / 8.8), y: Math.floor((b.y + b.h / 2) / 20) }) // where the last move was
  await pane.advance(60)
  expect((await pane.drawn({ in: 'pointer' })).children ?? []).toEqual([])
  expect((await pictures(pane))[1].source).toBe(plain.source)
})

test('F10-AC2 only the left button selects', async ($, on) => {
  const { pane, selected } = await open($, on), b = await boxOf(pane, 'a.ts')
  const at = { x: Math.floor((b.x + b.w / 2) / 8.8), y: Math.floor((b.y + b.h / 2) / 20) }
  for (const button of ['right', 'middle'] as const) for (const type of ['down', 'up'] as const) await pane.pointer({ type, ...at, button })
  expect(selected()).toEqual([])
  await pane.pointer({ type: 'down', ...at, button: 'left' })
  expect(selected()).toEqual(['src/a.ts'])
})

test('F10-AC10 a key with Ctrl or Cmd is the app\'s own and does nothing here', async ($, on) => {
  const filled: string[] = []
  on('prompt.fill', (_$: any, e: any) => (filled.push(e.text), { isFilled: true }))
  const { pane, selected } = await open($, on)
  await onto(pane, 'a.ts', 'down')
  for (const held of [{ ctrl: true }, { meta: true }] as const) for (const key of ['m', 'x']) await pane.key({ key, ...held })
  expect([filled, selected()]).toEqual([[], ['src/a.ts']])
})

test('F10 where the paths are too long for the layer\'s props the pictures are drawn without it, and no pane is refused', async ($, on) => {
  const long = Array.from({ length: 60 }, (_, i) => node(`src/${'deep/'.repeat(400)}file-${i}.ts`, i + 1))
  const { pane } = await open($, on, { state: { graph: graphOf(long) } })
  expect((await pictures(pane)).length).toBe(2)
  expect(await pane.find({ type: 'Client' })).toBeUndefined()
})

// The app draws text in several sizes. A cell grows with it and a picture, which is told its pixels, doesn't; what a cell measures no API says. But the layer is as wide as the pictures, and told how many cells that is.
test('F10 with another text size the pictures grow or shrink with the cells, so that the frame sits on its file and a click finds it', async ($, on) => {
  const { pane, selected } = await open($, on), size = async () => (await pictures(pane)).map(p => [p.width, p.height]), { rows } = (await pane.find({ type: 'Client' })).props.props
  const [[wide, high]] = await size() as [[number, number]], [{ source }] = await pictures(pane) as [any]
  expect([wide, high]).toEqual([783, rows * 20])
  await pane.resize({ columns: 71, rows }) // a cell of 11 pixels: the pictures are as wide as 71 of them, and should be as wide as 89
  const grown = await size()
  expect(grown[0]).toEqual(grown[1]!)
  for (const [now, before] of [[grown[0]![0]!, wide], [grown[0]![1]!, high]] as const) expect(Math.abs(now / before - 1.25)).toBeLessThan(0.01)
  expect((await pictures(pane))[0].source).toBe(source) // told to be larger, not drawn anew
  await pane.resize({ columns: 89, rows }) // as the app lays it out then
  expect(await size()).toEqual(grown)
  await onto(pane, 'a.ts', 'down')
  expect(selected()).toEqual(['src/a.ts'])
})

test('F10 a rounded cell more or less is no other text size, and what can\'t be one changes nothing', async ($, on) => {
  const { pane, selected } = await open($, on), before = (await pictures(pane)).map(p => [p.width, p.height]), { rows } = (await pane.find({ type: 'Client' })).props.props
  for (const columns of [88, 90, 1, 2000]) {
    await pane.resize({ columns, rows })
    expect((await pictures(pane)).map(p => [p.width, p.height])).toEqual(before)
  }
  for (const scale of [0, -1, 100, 'x', null]) await pane.post({ scale } as any)
  expect((await pictures(pane)).map(p => [p.width, p.height])).toEqual(before)
  await pane.resize({ columns: 89, rows })
  await onto(pane, 'a.ts', 'down')
  expect(selected()).toEqual(['src/a.ts'])
})

test('F10 at the largest text size a tall picture still keeps to 4096 pixels', async ($, on) => {
  const files = Array.from({ length: 150 }, (_, i) => node(`src/part-${i}/file-${i}.ts`, i + 1))
  const { pane } = await open($, on, { columns: 57, state: { graph: graphOf(files) } }), { columns, rows } = (await pane.find({ type: 'Client' })).props.props
  await pane.resize({ columns: Math.round(columns / 1.8), rows })
  const [graph] = await pictures(pane)
  expect(graph.width).toBeGreaterThan(800)
  expect(graph.height).toBeLessThanOrEqual(4096)
})
