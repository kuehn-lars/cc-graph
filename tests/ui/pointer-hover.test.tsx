import { expect, test } from 'claude-code/testing'
import { cardCells, cardRows, decode, graphOf, imports, layerDraws, mountFullscreen, node, seedState, start, textRows, ui, writes } from './kit'

// F10: what the pointer layer draws for the file under the pointer: its box and its import lines lit, and a label.

const GRAPH = graphOf(
  [node('src/a.ts', 5, { change: 'edited', added: 3, removed: 1 }), node('src/b.ts', 4), node('lib/c.ts', 3, { state: 'compacted' }), node('lib/d.ts', 2, { state: 'ghost', tokens: null, seen: '' }), node('app/e.ts', 1, { state: 'partial' })],
  [imports('src/a.ts', 'src/b.ts'), imports('src/b.ts', 'lib/c.ts'), imports('app/e.ts', 'src/a.ts'), imports('lib/c.ts', 'lib/d.ts')],
)

/** A fullscreen pane with `graph` in the graph view, and every state the mod wrote since it opened. */
async function open($: any, on: any, { graph = GRAPH, columns = 72, rows = 34, state = {} as Record<string, unknown> } = {}) {
  ui(on)
  const values: Record<string, unknown> = { graph, view: 'graph', ...state }
  seedState(on, values)
  const all = writes(on)
  await start($)
  const pane = await mountFullscreen($, columns, rows), before = all.length
  return { pane, values, written: () => all.slice(before) }
}

/** Where the box or tag of the file called `name` lies in the graph, undefined for one without a place there. */
async function at(pane: any, name: string) {
  const { files } = (await pane.find({ type: 'Client' })).props.props, f = files.find((f: any) => f.path.endsWith(`/${name}`))
  return f && { left: f.left as number, top: f.top as number, right: f.left + f.columns - 1 as number, bottom: f.top + f.rows - 1 as number }
}
/** A row of the label without the bar at its left. */
const says = (row: string) => row.replace(/^▎/, '').trim()
const move = (pane: any, x: number, y: number) => pane.pointer({ type: 'move', x, y })
/** The pointer onto the middle of the box or tag of `name`. */
async function hover(pane: any, name: string) {
  const box = await at(pane, name)
  await move(pane, (box.left + box.right) >> 1, (box.top + box.bottom) >> 1)
}

test('F10-AC12 with the pointer on the box of src/a.ts the layer shows its path, its state in words and its change, and writes no state', async ($, on) => {
  const { pane, written } = await open($, on)
  expect((await layerDraws(pane)).size).toBe(0)
  await hover(pane, 'a.ts')
  expect((await layerDraws(pane)).label).toEqual(['▎src/a.ts                    ', '▎● in context · edited +3 −1 '])
  expect(written()).toEqual([])
})

/** The cells of the picture under the layer, and what the layer draws over them. */
async function picture(pane: any) {
  const raster = await pane.find({ type: 'Raster' }), { columns } = raster.props, cells = decode(raster), drawn = await layerDraws(pane)
  return { columns, cells, drawn, over: (x: number, y: number) => drawn.cells.get(`${x},${y}`), under: (x: number, y: number) => cells[y * columns + x]! }
}

test('F10-AC12 the box under the pointer lights up where it is: its characters stay, its ground gets brighter, its name bold and underlined, and no other box is drawn', async ($, on) => {
  const { pane } = await open($, on)
  await hover(pane, 'a.ts')
  const box = await at(pane, 'a.ts'), { over, under, drawn } = await picture(pane)
  for (let y = box.top; y <= box.bottom; y++) for (let x = box.left; x <= box.right; x++) expect([x, y, over(x, y)?.char]).toEqual([x, y, under(x, y).char])
  const row = box.top + 1, name = Array.from({ length: 4 }, (_, k) => over(box.left + 4 + k, row)!)
  expect(name.map(c => [c.char, c.bold, c.underline])).toEqual([...'a.ts'].map(c => [c, true, true]))
  expect(over(box.left + 2, row)).toMatchObject({ char: '●', bold: false, underline: false })
  const sum = (hex: string) => [1, 3, 5].reduce((n, i) => n + parseInt(hex.slice(i, i + 2), 16), 0)
  expect(sum(over(box.left + 1, row)!.bg!)).toBeGreaterThan(sum(`#${under(box.left + 1, row).bg.toString(16).padStart(6, '0')}`))
  for (const other of ['b.ts', 'c.ts', 'e.ts']) { const b = await at(pane, other); expect([other, drawn.cells.has(`${b.left + 2},${b.top + 1}`)]).toEqual([other, false]) }
})

test('F10 moving within one box draws nothing new, moving to another shows only that one, and when the pointer leaves, or is where no file is, the graph is as before', async ($, on) => {
  const { pane } = await open($, on)
  const tree = async () => JSON.stringify(await pane.drawn({ in: 'pointer' }))
  const empty = await tree(), box = await at(pane, 'a.ts')
  expect(empty).toBe('{"type":"Box","props":{"width":"100%","height":"100%"}}') // a text, of spaces too, would hide the graph
  await hover(pane, 'a.ts')
  const lit = await tree()
  for (const [x, y] of [[box.left, box.top], [box.right, box.bottom], [box.left + 3, box.top + 1]] as const) { await move(pane, x, y); expect(await tree()).toBe(lit) }
  await hover(pane, 'e.ts')
  expect(says((await layerDraws(pane)).label![0]!)).toBe('app/e.ts')
  expect((await layerDraws(pane)).cells.get(`${box.left + 4},${box.top + 1}`)?.underline).not.toBe(true)
  await move(pane, 0, 0)
  expect(await tree()).toBe(empty)
  await hover(pane, 'a.ts')
  expect(await tree()).toBe(lit)
  await pane.pointer({ type: 'leave', x: box.left, y: box.top })
  expect(await tree()).toBe(empty)
  await pane.pointer({ type: 'enter', x: box.left, y: box.top }) // Claude Code gives it the place where the pointer was last, not where it is
  expect(await tree()).toBe(empty)
})

const CLAUDE = 0xd77757, ERROR = 0xff6b80
const LINE_GLYPHS = '│─╯╮┤╰╭├┴┬┼╎╌▼▲⇅'

/** Where the graph has the import lines of the file called `name`: the cells it gives Claude's colour when that file is selected; off the box of the file itself. */
async function linesOf(pane: any, values: Record<string, unknown>, path: string) {
  values.selected = path
  await pane.redraw()
  const { cells, columns } = await picture(pane), box = await at(pane, path.slice(path.lastIndexOf('/') + 1)), out = new Map<string, string>()
  const { files } = (await pane.find({ type: 'Client' })).props.props, { edges } = values.graph as typeof GRAPH
  cells.forEach((c, i) => {
    const x = i % columns, y = Math.floor(i / columns)
    if (c.fg === CLAUDE && LINE_GLYPHS.includes(c.char) && !(x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)) {
      const on = files.find((f: any) => x >= f.left && x < f.left + f.columns && y >= f.top && y < f.top + f.rows)?.path // an arrow in the side of another box: the graph lights it for every line that ends beside it
      if (!on || edges.some(e => e.from === path && e.to === on)) out.set(`${x},${y}`, c.char)
    }
  })
  values.selected = null
  await pane.redraw()
  return out
}

// The busy one has lines that cross, share cells, close a cycle, slip past boxes and end on them; its last file is the now node.
const BUSY = graphOf(
  ['app/main.ts', 'app/menu.ts', 'lib/log.ts', 'lib/db/pool.ts', 'lib/db/sql.ts', 'src/auth/login.ts', 'src/auth/token.ts', 'src/routes/index.ts', 'src/routes/users.ts', 'test/kit.ts'].map((path, i) => node(path, i + 1, i % 4 === 2 ? { state: 'unread' } : {})),
  [['app/main.ts', 'src/routes/index.ts'], ['app/main.ts', 'app/menu.ts'], ['src/routes/index.ts', 'src/auth/login.ts'], ['src/routes/index.ts', 'src/routes/users.ts'], ['src/routes/users.ts', 'lib/db/sql.ts'], ['src/auth/login.ts', 'src/auth/token.ts'], ['src/auth/login.ts', 'lib/db/pool.ts'],
    ['src/auth/token.ts', 'lib/log.ts'], ['lib/db/pool.ts', 'lib/db/sql.ts'], ['lib/db/sql.ts', 'lib/log.ts'], ['lib/log.ts', 'app/main.ts'], ['app/menu.ts', 'lib/log.ts']].map(([from, to]) => imports(from!, to!)),
)
for (const [what, graph, columns, rows] of [['a small graph', GRAPH, 72, 34], ['a graph with crossing lines', BUSY, 72, 46], ['the same graph as tags', BUSY, 60, 34]] as const)
  test(`F10 the import lines of the file under the pointer light up, all of them and no other, with the characters the graph has there, in ${what}`, async ($, on) => {
    const { pane, values } = await open($, on, { graph, columns, rows })
    let seen = 0
    for (const path of Object.keys(graph.files)) {
      const name = path.slice(path.lastIndexOf('/') + 1)
      if (!(await at(pane, name))) continue // no room for it
      const wanted = await linesOf(pane, values, path)
      await hover(pane, name)
      const { drawn, under } = await picture(pane), box = await at(pane, name), { spot } = drawn
      const isOn = (b: { left: number; right: number; top: number; bottom: number } | null, x: number, y: number) => !!b && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom
      const got = new Map([...drawn.cells].filter(([k]) => { const [x, y] = k.split(',').map(Number) as [number, number]; return !isOn(spot, x, y) && !isOn(box, x, y) }))
      const seenOf = [...wanted].filter(([k]) => { const [x, y] = k.split(',').map(Number) as [number, number]; return !isOn(spot, x, y) }).sort()
      expect([path, [...got].map(([k, c]) => [k, c.char]).sort()]).toEqual([path, seenOf])
      for (const [k, c] of got) { const [x, y] = k.split(',').map(Number) as [number, number]; expect([k, c.char, c.bg, c.color]).toEqual([k, under(x, y).char, undefined, 'text']) }
      seen += got.size
    }
    expect(seen).toBeGreaterThan(20)
  })

test('F10 a blind line lights up as any other and stays dashed, also where it shares its cells with a line that is not blind', async ($, on) => {
  const nodes = [node('src/a.ts', 9, { change: 'edited', added: 1 }), node('app/b.ts', 2, { state: 'ghost', tokens: null }), ...['api/c.ts', 'web/d.ts', 'cmd/e.ts', 'pkg/f.ts'].map((path, i) => node(path, 3 + i)), node('lib/now.ts', 10)]
  const importers = ['app/b.ts', 'api/c.ts', 'web/d.ts', 'cmd/e.ts', 'pkg/f.ts'], graph = (isBlind: boolean) => graphOf(nodes, importers.map((path, i) => imports(path, 'src/a.ts', { blind: isBlind && i === 0 })))
  const { pane, values } = await open($, on, { graph: graph(false) }), wanted = new Map<string, string[]>()
  for (const path of ['src/a.ts', ...importers]) wanted.set(path, [...(await linesOf(pane, values, path)).keys()].sort()) // where the lines run, whichever is blind
  values.graph = graph(true)
  await pane.redraw()
  let dashes = 0, shared = 0
  for (const [path, cells] of wanted) {
    await hover(pane, path.slice(path.lastIndexOf('/') + 1))
    const { drawn, over, under } = await picture(pane), { spot } = drawn
    for (const k of cells) {
      const [x, y] = k.split(',').map(Number) as [number, number]
      if (spot && x >= spot.left && x <= spot.right && y >= spot.top && y <= spot.bottom) continue
      expect([path, k, over(x, y)?.char, over(x, y)?.color]).toEqual([path, k, under(x, y).char, 'text'])
      if ('╌╎'.includes(under(x, y).char)) dashes++
      if (importers.indexOf(path) > 0 && under(x, y).fg === ERROR) shared++
    }
  }
  expect([dashes > 3, shared > 0]).toEqual([true, true])
})

test('F10 the lines of a file whose card is open are left to the graph, which has them in Claude\'s colour already', async ($, on) => {
  const { pane } = await open($, on, { state: { selected: 'src/b.ts' } })
  await hover(pane, 'b.ts')
  const { drawn } = await picture(pane), box = (await at(pane, 'b.ts'))!
  expect(drawn.size).toBe((box.right - box.left + 1) * (box.bottom - box.top + 1))
})

// Where the graph scrolls (F17), `first` is a row that leaves the card less room on both sides of the box.
for (const [columns, rows, first, name, card, label] of [
  [30, 16, 2, 'b.ts', ['src/b.ts', '… 6 more lines in the list'], ['src/b.ts', '● in context']],
  [40, 14, 0, 'a.ts', ['src/a.ts', 'in context · ≈100 tokens · 10 lines', '… 5 more lines in the list'], ['src/a.ts', '● in context · edited +3 −1']],
  [40, 14, 2, 'b.ts', ['src/b.ts', 'in context · ≈100 tokens · 10 lines', '… 4 more lines in the list'], null],
  [72, 12, 0, 'a.ts', ['src/a.ts', 'in context · ≈100 tokens · 10 lines', 'edited +3 −1', '… 4 more lines in the list'], null],
] as const)
  test(`F10-AC12 in a pane of ${columns} × ${rows} the card of ${name} is cut ${label ? 'before it says the state and the change, so the file has its label' : 'after the state and the change, so the file has no label'}`, async ($, on) => {
    const { pane } = await open($, on, { columns, rows, state: { selected: `src/${name}`, firstRow: first } })
    expect(await cardRows(pane)).toEqual([...card])
    await hover(pane, name)
    const { label: drawn } = await layerDraws(pane)
    expect(drawn && drawn.map(says)).toEqual(label && [...label])
  })

type Area = { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Area, b: Area) => a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top
const LONG = 'packages/platform/observability/internal/tracing/exporters/spanExporterForRequests.ts'

// The low ones scroll (F17), and are looked at where a file has as little room above as below.
for (const [columns, rows, first] of [[24, 20, 0], [40, 14, 3], [57, 15, 21], [57, 16, 0], [72, 14, 4], [40, 24, 0], [57, 30, 0], [72, 34, 0], [120, 46, 0]] as const)
  test(`F10 the label is whole in a pane of ${columns} × ${rows}, for every file and with every card open: inside the graph, off the box of its file and off the card, and a long path loses its start`, { timeoutMs: 60_000 }, async ($, on) => {
    const { pane, values } = await open($, on, { graph: graphOf([...Object.values(BUSY.files), node(LONG, 11, { state: 'search', change: 'blind', mainLoop: false }), node('docs/設計.md', 12)], BUSY.edges), columns, rows, state: { firstRow: first } })
    const paths = Object.keys((values.graph as typeof GRAPH).files), placed: string[] = []
    for (const path of paths) if (await at(pane, path.slice(path.lastIndexOf('/') + 1))) placed.push(path)
    expect(placed.length).toBeGreaterThan(2)
    let without = 0, briefs = 0
    for (const selected of [null, ...placed]) {
      values.selected = selected
      await pane.redraw()
      const card = await cardCells(pane), onCard = (await cardRows(pane))?.join(' ') ?? ''
      for (const path of placed) {
        const name = path.slice(path.lastIndexOf('/') + 1), box = (await at(pane, name))! as Area, where = `${path} with ${selected}`
        await move(pane, 0, 0)
        for (let y = box.top; y <= box.bottom; y++) if (!card || !overlaps({ ...box, top: y, bottom: y }, card)) { await move(pane, box.left + 1, y); break }
        const { label, spot, size } = await layerDraws(pane)
        if (!size) { expect([where, card && box.top >= card.top && box.bottom <= card.bottom]).toEqual([where, true]); continue } // the card hides the whole file
        const n = (values.graph as typeof GRAPH).files[path]!, words = n.change ? '◌ search hits only · subagent only · changed unseen' : n.state === 'read' ? '● in context' : '! unread'
        if (path === selected && words.slice(2).split(' · ').every(w => onCard.includes(w))) { expect([where, label]).toEqual([where, null]); continue } // its card says it all
        if (path === selected) briefs++
        if (!label) { without++; expect([where, card]).not.toEqual([where, null]); continue }
        expect([where, overlaps(spot!, box), !!card && overlaps(spot!, card)]).toEqual([where, false, false])
        const shown = says(label[0]!)
        expect([where, shown.startsWith('…') ? path.endsWith(shown.slice(1)) : shown === path]).toEqual([where, true])
        expect([where, label.slice(1).map(says).join(' ')]).toEqual([where, words])
      }
    }
    expect([rows, briefs > 0]).toEqual([rows, rows < 16]) // a low pane cuts a card before the state and the change
    expect([columns, without <= (columns < 57 ? 40 : 6)]).toEqual([columns, true])
  })

const press = async (pane: any, name: string, type: 'down' | 'up' | 'move', button: 'left' | 'right' | undefined = 'left') => {
  const box = (await at(pane, name))!
  await pane.pointer({ type, x: box.left + 3, y: box.top, ...(button && { button }) })
}

test('F10 pressing the button on a file changes its lit box before anything comes back, and it stays so until its card is there', async ($, on) => {
  const { pane, values } = await open($, on, { state: { selected: null } }) // what the click asks for never arrives, until the test says so
  const tree = async () => JSON.stringify(await pane.drawn({ in: 'pointer' }))
  await hover(pane, 'a.ts')
  const lit = await tree(), box = (await at(pane, 'a.ts'))!, { under } = await picture(pane)
  await press(pane, 'a.ts', 'down')
  const down = await tree(), { cells, label } = await layerDraws(pane)
  expect(down).not.toBe(lit)
  expect(says(label![0]!)).toBe('src/a.ts')
  for (let y = box.top; y <= box.bottom; y++) for (let x = box.left; x <= box.right; x++) expect([x, y, cells.get(`${x},${y}`)?.char]).toEqual([x, y, under(x, y).char])
  await press(pane, 'a.ts', 'up')
  expect(await tree()).toBe(down)
  values.selected = 'src/a.ts'
  await pane.redraw()
  const selected = await tree()
  expect((await layerDraws(pane)).label).toBeNull()
  expect(selected).not.toBe(down)
  await press(pane, 'a.ts', 'down') // on the file whose card is open: felt while the button is down
  expect(await tree()).not.toBe(selected)
  await press(pane, 'a.ts', 'up')
  expect(await tree()).toBe(selected)
  values.selected = null // closed with x, the pointer still on the file
  await pane.redraw()
  expect(await tree()).toBe(lit)
})

test('F10 only the left button on the file under the pointer is a press: another button, one that let go elsewhere and one that is dragged to another file leave the box as a hover draws it', async ($, on) => {
  const { pane } = await open($, on, { state: { selected: null } })
  const tree = async () => JSON.stringify(await pane.drawn({ in: 'pointer' }))
  await hover(pane, 'e.ts')
  const other = await tree()
  await hover(pane, 'a.ts')
  const lit = await tree()
  await press(pane, 'a.ts', 'down', 'right')
  expect(await tree()).toBe(lit)
  await press(pane, 'a.ts', 'down')
  const down = await tree()
  expect(down).not.toBe(lit)
  await press(pane, 'e.ts', 'move')
  expect(await tree()).toBe(other)
  await press(pane, 'a.ts', 'move')
  expect(await tree()).toBe(down)
  await press(pane, 'e.ts', 'move')
  await press(pane, 'e.ts', 'up')
  await press(pane, 'a.ts', 'move', undefined)
  expect(await tree()).toBe(lit)
})

test('F10 when the window loses the focus nothing is lit any more, because a terminal does not tell that the pointer left it, until the pointer moves again', async ($, on) => {
  const { pane } = await open($, on)
  const lit = async () => (await layerDraws(pane)).size > 0
  await hover(pane, 'a.ts')
  await pane.setWindowFocused(false)
  expect(await lit()).toBe(false)
  await pane.setWindowFocused(true)
  expect(await lit()).toBe(false)
  await pane.setWindowFocused(false)
  await hover(pane, 'a.ts') // a terminal that reports the pointer without the focus
  expect(await lit()).toBe(true)
})

test('F10 a tag lights up as a box does, and on an earlier turn the label and the lines are those of that turn', async ($, on) => {
  const then = graphOf([node('src/a.ts', 1, { state: 'partial' }), node('src/b.ts', 2, { state: 'ghost', tokens: null, seen: '' })], [imports('src/a.ts', 'src/b.ts')])
  const changed = Object.fromEntries(Object.entries(GRAPH.files).filter(([, n]) => n.path !== 'app/e.ts'))
  const none = { moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] }
  const { pane } = await open($, on, { state: { turn: 3, timeline: { base: then, snapshots: [{ turn: 1, at: 0, diff: { ...none, seq: 2, files: {} } }, { turn: 2, at: 0, diff: { ...none, seq: 5, files: changed } }] } } })
  const label = async (name: string) => { await hover(pane, name); return (await layerDraws(pane)).label!.map(says) }
  expect(await label('d.ts')).toEqual(['lib/d.ts', '⋯ never opened'])
  const tag = (await at(pane, 'd.ts'))!, { cells } = await layerDraws(pane), row = Array.from({ length: tag.right - tag.left + 1 }, (_, x) => cells.get(`${tag.left + x},${tag.top}`)!)
  expect([tag.top, row.map(c => c.char).join(''), row.filter(c => c.underline && c.bold).map(c => c.char).join('')]).toEqual([tag.bottom, '  ⋯ d.ts ', 'd.ts'])
  expect(await label('a.ts')).toEqual(['src/a.ts', '● in context · edited +3 −1'])
  await pane.press({ key: 'view-back' })
  await pane.press({ key: 'view-back' })
  expect(await label('a.ts')).toEqual(['src/a.ts', '◐ partly read'])
  expect(await label('b.ts')).toEqual(['src/b.ts', '⋯ never opened'])
  expect(await at(pane, 'd.ts')).toBeUndefined()
})

test('F10 under the floating card nothing lights up, wherever it is and whichever file lies under it', async ($, on) => {
  const { pane } = await open($, on, { state: { selected: 'src/a.ts' } })
  const card = (await cardCells(pane))!, { files } = (await pane.find({ type: 'Client' })).props.props
  let covered = 0
  for (let y = card.top; y <= card.bottom; y++) for (let x = card.left; x <= card.right; x++) {
    if (files.some((f: any) => x >= f.left && x < f.left + f.columns && y >= f.top && y < f.top + f.rows)) covered++
    await move(pane, x, y)
    if ((await layerDraws(pane)).size) throw new Error(`lit at ${x},${y}`)
  }
  expect(covered).toBeGreaterThan(20)
})

test('F10 what is lit follows the graph under a pointer at rest: when boxes move, the file that is under it now lights up', async ($, on) => {
  const { pane, values } = await open($, on), files = () => pane.find({ type: 'Client' }).then((c: any) => c.props.props.files)
  const more = Array.from({ length: 6 }, (_, i) => node(`new/f${i}.ts`, 10 + i)), wider = graphOf([...Object.values(GRAPH.files), ...more], [...GRAPH.edges, ...more.map(n => imports(n.path, 'app/e.ts'))])
  const draw = async (graph: typeof GRAPH) => { values.graph = graph; await pane.redraw() }
  const before = await files()
  await draw(wider)
  const after = await files(), fileAt = (all: any[], x: number, y: number) => all.find(f => x >= f.left && x < f.left + f.columns && y >= f.top && y < f.top + f.rows)
  // A cell whose file changes, in a box whose first cell doesn't change to the same one: so the last place counts, not the one where the box lit up.
  const [x, y] = Array.from({ length: 72 * 27 }, (_, i) => [i % 72, Math.floor(i / 72)] as const).find(([x, y]) => {
    const then = fileAt(before, x, y), now = fileAt(after, x, y)
    return then && now && then.path !== now.path && fileAt(after, then.left, then.top)?.path !== now.path
  })!
  await draw(GRAPH)
  const box = fileAt(before, x, y), shown = async () => says((await layerDraws(pane)).label![0]!)
  await move(pane, box.left, box.top)
  await move(pane, x, y)
  expect(await shown()).toBe(box.path)
  await draw(wider)
  expect(await shown()).toBe(fileAt(after, x, y).path)
})

// NFR-A1, NFR-A3: every state with every change it can have, in words on the label, and nothing on it that the list doesn't have.
test('NFR-A3 the label says the path, the glyph and the change that the row of the file in the list has, and the state and all of it in words that the card has, in no colour alone', async ($, on) => {
  const states = ['read', 'partial', 'search', 'compacted', 'unread', 'ghost'] as const, changes = [null, 'edited', 'created', 'deleted', 'external', 'blind'] as const
  const files = states.flatMap((state, s) => changes.map((change, c) => node(`src/${state}/${change}.ts`, 6 * s + c + 1, { state, change, added: change === 'edited' ? 3 : 0, removed: change === 'edited' ? 1 : 0, mainLoop: s % 2 === 0, tokens: state === 'ghost' ? null : 100 })))
  const { pane, values } = await open($, on, { graph: graphOf(files), columns: 200, rows: 70 })
  const labels = new Map<string, { shown: string; words: string }>(), { files: placed } = (await pane.find({ type: 'Client' })).props.props
  for (const f of placed) { await move(pane, f.left, f.top); const [shown, ...rows] = (await layerDraws(pane)).label!.map(says); labels.set(f.path, { shown: shown!, words: rows.join(' ') }) }
  expect(labels.size).toBe(36)
  expect(new Set([...labels.values()].map(l => l.words)).size).toBe(36) // each is told apart by its words
  values.view = 'list'
  for (const [path, { shown, words }] of labels) {
    values.selected = path
    await pane.redraw()
    const row = textRows(await pane.find({ key: path })).join(' '), card = (await cardRows(pane))!.join(' '), [glyph, ...rest] = words.split(' '), [state, ...more] = rest.join(' ').split(' · ')
    expect([path, shown]).toEqual([path, path])
    expect([path, row.includes(path), row.includes(`${glyph} `)]).toEqual([path, true, true])
    for (const w of [state!, ...more]) expect([path, w, card.includes(w)]).toEqual([path, w, true])
    const change = more.at(-1) === 'subagent only' ? undefined : more.at(-1)
    if (change) expect([path, change, row.includes(change)]).toEqual([path, change, true])
  }
})

/** 200 files, half of them edited, with paths of `chars` characters in 40 folders, and 400 imports. */
const large = (chars: number) => {
  const files = Array.from({ length: 200 }, (_, i) => {
    const folder = `src/f${String(i % 40).padStart(2, '0')}/`, name = `/file${String(i).padStart(3, '0')}.ts`
    return node(folder + 'x'.repeat(chars - folder.length - name.length) + name, i + 1, i % 2 ? { change: 'edited', added: i, removed: i % 7 } : {})
  })
  const ends = Array.from({ length: 420 }, (_, i) => [(i * 7) % 200, (i * 13 + 5) % 200].sort((a, b) => a - b) as [number, number]).filter(([a, b]) => a !== b).slice(0, 400)
  return graphOf(files, ends.map(([a, b]) => imports(files[a]!.path, files[b]!.path)))
}
for (const [chars, what, hasLines, hasLabel] of [[115, 'the hover has everything', true, true], [260, 'the lines are the first to go', false, true], [440, 'the whole hover goes', false, false]] as const)
  test(`F10 with 200 files, 400 imports and paths of ${chars} characters the layer stays within the 100,000 characters its props may have: ${what}, and a click still opens a card`, { timeoutMs: 60_000 }, async ($, on) => {
    const { pane, written } = await open($, on, { graph: large(chars), columns: 200, rows: 110 }), { props } = (await pane.find({ type: 'Client' })).props
    expect(props.files).toHaveLength(200)
    expect(JSON.stringify(props).length).toBeLessThanOrEqual(100_000)
    const { path, left, top, columns, rows } = props.files[70] // it imports file135.ts, and file035.ts imports it
    await move(pane, left + 1, top)
    const { label, spot, cells } = await layerDraws(pane)
    expect(cells.size > columns * rows + (spot ? (spot.right - spot.left + 1) * (spot.bottom - spot.top + 1) : 0)).toBe(hasLines)
    expect(label && path.endsWith(says(label[0]!).slice(1))).toBe(hasLabel ? true : null)
    expect(cells.size > 0).toBe(hasLabel)
    await pane.pointer({ type: 'down', x: left + 1, y: top, button: 'left' })
    expect(written().map(w => [w.key, w.value])).toEqual([['selected', path]])
  })

/** A file that 199 others in `folders` folders import. */
const hub = (folders: number) => {
  const files = [node('lib/hub.ts', 500), ...Array.from({ length: 199 }, (_, i) => node(`src/d${i % folders}/file${i}.ts`, i + 1))]
  return graphOf(files, files.slice(1).map(n => imports(n.path, 'lib/hub.ts')))
}
for (const [folders, columns, rows, isLit] of [[25, 300, 120, true], [100, 300, 250, false]] as const)
  test(`F10 a file that 199 others in ${folders} folders import lights up, ${isLit ? 'with all its lines' : 'without its lines, which are too much to draw'}, and the layer stays within the 100,000 characters its drawing may have`, { timeoutMs: 60_000 }, async ($, on) => {
    const { pane } = await open($, on, { graph: hub(folders), columns, rows }), { files } = (await pane.find({ type: 'Client' })).props.props
    expect(files.length).toBeGreaterThan(150) // each has its line to the hub
    await hover(pane, 'hub.ts')
    expect(JSON.stringify(await pane.drawn({ in: 'pointer' })).length).toBeLessThan(100_000)
    const { cells, label } = await layerDraws(pane), box = (await at(pane, 'hub.ts'))!
    expect(says(label![0]!)).toBe('lib/hub.ts')
    expect([...cells].some(([k]) => Number(k.split(',')[1]) < box.top - 3)).toBe(isLit)
  })

for (const [columns, rows] of [[41, 23], [57, 30], [72, 34], [101, 41]] as const)
  test(`F10-AC17 in a terminal pane of ${columns} by ${rows} every box over the graph, in the layer and out of it, starts at a whole cell and is whole cells wide and high`, async ($, on) => {
    const { pane, values } = await open($, on, { graph: BUSY, columns, rows }), { files } = (await pane.find({ type: 'Client' })).props.props
    for (const selected of [null, ...files.map((f: any) => f.path)]) {
      values.selected = selected
      await pane.redraw()
      const over = (await pane.findAll({ type: 'Box' })).filter((b: any) => b.props.position === 'absolute')
      expect(over.map((b: any) => b.key)).toEqual(['pointer-box', ...(selected ? ['card'] : [])])
      for (const b of over) for (const side of ['left', 'top', 'width', 'height']) expect([b.key, side, Number.isInteger(b.props[side])]).toEqual([b.key, side, true])
      const { width, height } = (await pane.find({ type: 'Client' })).props
      expect([Number.isInteger(width), Number.isInteger(height)]).toEqual([true, true])
      for (const f of files) { await move(pane, f.left, f.top); await layerDraws(pane) } // refuses a part of a cell in the layer
    }
  })
