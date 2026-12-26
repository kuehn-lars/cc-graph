import { expect, test } from 'claude-code/testing'
import type { Change, FileNode, Graph, NodeState } from '../../types'
import { expectUnder } from '../bench/best'
import { LIMIT, filesIn, linesIn, open } from './pictures'
import { GOLDEN, SURFACES, cardCells, graphOf, imports, mount, node, pickInList, rowButtons, seedState, start, textRows, ui, viewGraph } from './kit'

/** The pictures of the pane, bottom to top: the graph, and what changes over it. */
const pictures = async (pane: any): Promise<any[]> => (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props)

for (const surface of ['desktop', 'vscode', 'mobile'] as const)
  test(`F10-AC7 ${surface} draws the graph as two plain pictures with every file's name in the first`, async ($, on) => {
    ui(on, { isPlaced: true }, [surface])
    viewGraph(on, [], node('src/a.ts', 1), node('src/b/c.ts', 2))
    await start($)
    const [graph, over, ...rest] = await pictures(await mount($, surface))
    expect(rest).toEqual([])
    expect(graph.source).toStartWith('<svg xmlns="http://www.w3.org/2000/svg"')
    expect(graph.source).toContain('>a.ts<')
    expect(graph.source).toContain('>c.ts<')
    expect([graph.isInteractive, over.isInteractive]).toEqual([undefined, undefined])
  })

test('F10-AC7 on terminal the Svg renderer is never used', async ($, on) => {
  ui(on, { isPlaced: true }, SURFACES)
  viewGraph(on, [], node('src/a.ts', 1))
  await start($)
  const pane = await mount($, 'terminal')
  expect(await pane.find({ type: 'Raster' })).toBeDefined()
  expect(await pane.find({ type: 'Svg' })).toBeUndefined()
})

const STATES: NodeState[] = ['ghost', 'search', 'partial', 'read', 'compacted', 'unread']
const CHANGES: Change[] = ['edited', 'created', 'deleted', 'external', 'blind']

/** The desktop pane over a graph held in state, as the mod would hold it. */
const desktop = async ($: any, on: any, state: Record<string, unknown>, columns = 89, rows = 34) => {
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, state)
  await start($)
  return mount($, 'desktop', columns, rows)
}

test('F10-AC6 for the golden graph the alt counts states, changes and blind spots', async ($, on) => {
  const [graph, over] = await pictures(await desktop($, on, { graph: GOLDEN }))
  expect(graph.alt).toBe('12 files: 7 read, 2 compacted, 2 unread, 1 ghost; 1 edited, 2 created, 2 blind; 3 blind spots.')
  expect(over.alt).toBe('No file selected')
})

test('NFR-A4 the alt leaves out zero counts', async ($, on) => {
  const [graph] = await pictures(await desktop($, on, { graph: graphOf([node('a.ts', 1)]) }))
  expect(graph.alt).toBe('1 file: 1 read.')
})

test('F08-R7 an empty graph says on desktop what the terminal\'s says, and shows an example that its alt calls one', async ($, on) => {
  const pane = await desktop($, on, { graph: graphOf([]) }), all = textRows(await pane.drawn()).join(' ')
  expect(all).toContain('The graph starts with your next prompt Every file Claude reads, searches or changes appears here, linked by its imports.')
  expect(all).toContain('Click a file')
  const [example, ...rest] = await pictures(pane)
  expect(rest).toEqual([])
  expect(example.alt).toStartWith('An example')
})

test('F13 an earlier turn without files says so on desktop, with no example and nothing of a next prompt', async ($, on) => {
  const snapshot = { turn: 1, at: 0, diff: { seq: 0, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } }
  const pane = await desktop($, on, { graph: graphOf([node('src/a.ts', 1)]), turn: 2, timeline: { base: graphOf([]), snapshots: [snapshot] }, viewTurn: 1 }), all = textRows(await pane.drawn())
  expect(all).toContain('No files yet in this turn')
  expect(all.join(' ')).not.toContain('next prompt')
  expect(await pictures(pane)).toEqual([])
})

test('NFR-A3 on desktop the list says all that the picture says of a file: its name, state, change and size, whether only a subagent has it, its imports, and what Claude has not seen', async ($, on) => {
  const nodes = STATES.flatMap((state, i) => [null, ...CHANGES].map((change, k) => node(`src/${state}/${state}-${change}.ts`, 10 * i + k + 1, { state, change, tokens: state === 'ghost' ? null : 100 * (i + 1) + k, added: change === 'edited' || change === 'created' ? 3 + k : 0, removed: change === 'edited' ? 1 + i : 0, ...(k === 1 ? { mainLoop: false, agents: ['a1'] } : {}) })))
  const graph = graphOf(nodes, [imports('src/read/read-null.ts', 'src/read/read-edited.ts'), imports('src/read/read-null.ts', 'src/partial/partial-null.ts'), imports('src/ghost/ghost-null.ts', 'src/read/read-edited.ts', { blind: true })])
  const { pane, drawn } = await open($, on, { graph }, 122), source = (await drawn()).graph, files = filesIn(source)
  expect([files.length, linesIn(source).length]).toEqual([nodes.length, 3])
  const now = files.find(f => f.says.some(s => s.startsWith('working on it')))!.name
  await pane.press({ key: 'view-list' })
  const rows = new Map((await rowButtons(pane)).map(b => [b.key as string, b.text as string])), said = textRows(await pane.drawn())
  const GLYPH = { 'in context': '●', 'partly read': '◐', 'search hits only': '◌', compacted: '○', unread: '!', 'never opened': '⋯' } as Record<string, string>
  for (const n of nodes) {
    const row = rows.get(n.path)!, { says } = files.find(f => f.name === n.path.split('/').at(-1))!, [name, ...more] = says
    expect(row).toContain(name)
    for (const words of more.flatMap(w => w.split(' · '))) {
      if (words === 'working on it') continue
      if (GLYPH[words]) expect([n.path, row.includes(`${GLYPH[words]} `)]).toEqual([n.path, true])
      else for (const word of words.replace('new', 'created').split(/\s+/)) expect([n.path, word, row.includes(word)]).toEqual([n.path, word, true])
    }
    expect(row.includes('agent')).toBe(!n.mainLoop)
  }
  expect(said.some(t => t.startsWith(`● Claude is on ${now}`))).toBe(true)
  expect(rows.get('src/read/read-null.ts')).toContain('imports 2')
  expect(said.some(t => t.includes('ghost-null.ts') && t.includes('imports read-edited.ts, never opened'))).toBe(true)
})

/** Sixty files in `folders` folders, each changed, joined by 120 imports. */
const sixty = (folders = 6) => {
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/features/section${i % folders}/component-number-${i}.tsx`, i + 1, { change: 'edited', added: 120, removed: 45, tokens: 4000 }))
  return graphOf(nodes, Array.from({ length: 120 }, (_, i) => imports(nodes[i % 60]!.path, nodes[(i * 7 + 1) % 60]!.path)))
}

test('F10-AC1 for a 60-node graph each source is under 131,072 characters, and every file is in it, by its own name', async ($, on) => {
  // The number comes first, so that a name that is cut still says which file it is.
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/features/section${i % 6}/${i}-component.tsx`, i + 1, { change: 'edited', added: 120, removed: 45, tokens: 4000 }))
  const { drawn } = await open($, on, { graph: graphOf(nodes, Array.from({ length: 120 }, (_, i) => imports(nodes[i % 60]!.path, nodes[(i * 7 + 1) % 60]!.path))), selected: nodes[0]!.path }, 122), { graph, over, missing } = await drawn()
  for (const source of [graph, over]) expect(source.length).toBeLessThan(LIMIT)
  const names = filesIn(graph).map(f => f.name)
  expect(names.every(n => /^\d+-c/.test(n))).toBe(true)
  expect(names.map(n => parseInt(n)).sort((a, b) => a - b)).toEqual(Array.from({ length: 60 }, (_, i) => i))
  expect(missing).toBe(0) // what the footer says of files without room
})

for (const columns of [57, 89, 122])
  test(`F10-AC16 in a pane ${columns} columns wide both pictures have one size, a whole number of rows high, the markup says it too, and the layer has as many rows`, async ($, on) => {
    const pane = await desktop($, on, { graph: GOLDEN, selected: 'src/auth/login.ts' }, columns)
    const [graph, over] = await pictures(pane)
    expect([over.width, over.height]).toEqual([graph.width, graph.height])
    expect(graph.width).toBe(Math.floor(columns * 8.8))
    expect(graph.height % 20).toBe(0)
    for (const picture of [graph, over]) expect(picture.source).toContain(`width="${picture.width}" height="${picture.height}"`)
    const layer = (await pane.find({ type: 'Client' })).props
    expect([layer.height, layer.props.columns, layer.props.rows]).toEqual([graph.height / 20, columns, graph.height / 20])
    const box = (await pane.find({ key: 'over-box' })).props
    expect([box.left, box.top, box.width, box.height]).toEqual([0, 0, columns, graph.height / 20])
  })

/** The rows the box of the file called `name` takes in a picture, from its rect (`rx="10"`), the last one before the name; a box is 4 pixels in from its rows. */
function rowsOf(source: string, name: string) {
  const before = source.slice(0, source.indexOf(`>${name}<`))
  const box = [...before.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" rx="10"/g)].at(-1)!
  return { top: (Number(box[1]) - 4) / 20, bottom: (Number(box[1]) + Number(box[2]) + 4) / 20 - 1 }
}

test('F10 selecting a file on desktop moves nothing: the first picture stays as it was, the second gets the halo, and the card opens directly under or above the file', async ($, on) => {
  ui(on, { isPlaced: true }, ['desktop'], null)
  on('state.get', async (_$, e: any, next) => {
    if (e.key === 'graph') return { value: { value: GOLDEN, version: 0 } } as any
    const read: any = await next(e)
    return e.key === 'view' && read.value.value === undefined ? { value: { ...read.value, value: 'graph' } } : read // the graph, until a press writes a view
  })
  await start($)
  const pane = await mount($, 'desktop', 89, 40)
  const [graph, plain] = await pictures(pane)
  await pickInList(pane, 'src/auth/sessions.ts')
  const [same, halo] = await pictures(pane)
  expect(same.source).toBe(graph.source)
  expect(halo.source).not.toBe(plain.source)
  expect(halo.source).toContain('stroke="var(--claude)"')
  expect(halo.alt).toBe('Selected: src/auth/sessions.ts')
  const card = await cardCells(pane), box = rowsOf(graph.source, 'sessions.ts')
  expect(card!.top === box.bottom + 1 || card!.bottom === box.top - 1).toBe(true)
})

/** Whether `source` is well-formed markup: every tag closed, no `<` or `&` of a text read as markup, no character XML refuses. */
function wellFormed(source: string) {
  const open: string[] = []
  const rest = source.replace(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g, (_, closing, tag, _attributes, empty) => {
    if (closing) expect(open.pop()).toBe(tag)
    else if (!empty) open.push(tag)
    return ''
  })
  expect(open).toEqual([])
  expect(rest.replace(/<style>[\s\S]*?<\/style>/g, '')).not.toContain('<')
  expect(source).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/)
  expect(source).not.toMatch(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u)
}

test('F10 a file name with <, &, ", an emoji or a control character can\'t break the markup, and is drawn as its name', async ($, on) => {
  const names = ['a<b>.ts', 'c&d.ts', 'e"f.ts', '🎉.ts', 'g\u0001h.ts', 'i\ud800.ts']
  const nodes = names.map((name, i) => node(`x<&"y/${name}`, i + 1))
  const [graph, over] = await pictures(await desktop($, on, { graph: graphOf([...nodes, node('<g>.ts', 9, { state: 'ghost' })]), selected: nodes[0]!.path }))
  for (const picture of [graph, over]) wellFormed(picture.source)
  for (const drawn of ['a&lt;b&gt;.ts', 'c&amp;d.ts', 'e&quot;f.ts', '🎉.ts', 'g�h.ts', 'i�.ts', '&lt;g&gt;.ts']) expect(graph.source).toContain(`>${drawn}<`)
})

/** A picture without its colours: what is left to tell two files apart by (NFR-A1). */
const colourless = (source: string) => source.replace(/<style>[\s\S]*?<\/style>/, '').replace(/var\(--\w+\)|url\(#\w+\)/g, '')

test('NFR-A1 on desktop each state and each change can be told apart without colour', async ($, on) => {
  let graph: Graph = graphOf([])
  ui(on, { isPlaced: true }, ['desktop'], null)
  on('state.get', async (_$, e: any, next) => (e.key === 'graph' ? ({ value: { value: graph, version: 0 } } as any) : next(e)))
  await start($)
  const drawn = async (over: Partial<FileNode>) => {
    graph = graphOf([node('a.ts', 1, over), node('b.ts', 2)]) // b.ts is the file Claude is working on
    const pane = await mount($, 'desktop')
    const [first] = await pictures(pane)
    await pane.unmount()
    return colourless(first.source)
  }
  const states = [], changes = []
  for (const state of STATES) states.push(await drawn({ state }))
  for (const change of [null, ...CHANGES]) changes.push(await drawn({ change }))
  expect(new Set(states).size).toBe(STATES.length)
  expect(new Set(changes).size).toBe(CHANGES.length + 1)
  expect(await drawn({ mainLoop: false, agents: ['x'] })).not.toBe(await drawn({}))
})

test('F10 the drawing has each of its colours for dark and for light', async ($, on) => {
  const nodes = STATES.map((state, i) => node(`${state}.ts`, i + 1, { state, change: CHANGES[i] ?? null, mainLoop: i !== 3, agents: ['x'] }))
  const [graph, over] = await pictures(await desktop($, on, { graph: graphOf(nodes, [imports('read.ts', 'partial.ts'), imports('ghost.ts', 'read.ts', { blind: true })]), selected: 'read.ts' }))
  for (const { source } of [graph, over]) {
    const [dark, light] = source.match(/svg\{[^}]*\}/g)!.map((block: string) => new Set([...block.matchAll(/--(\w+):/g)].map(m => m[1])))
    expect(source).toContain('@media (prefers-color-scheme:light)')
    for (const [, name] of source.matchAll(/var\(--(\w+)\)/g)) expect([name, dark!.has(name!), light!.has(name!)]).toEqual([name, true, true])
  }
})

/** Where the name of a file stands in a picture, from the picture's left edge and top. */
const placeOf = (source: string, name: string) => new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*>${name.replace('.', '\\.')}<`).exec(source)?.slice(1, 3)

test('F13 on desktop an earlier turn is drawn in the places of the live graph', async ($, on) => {
  const [a, b] = [node('src/a.ts', 1), node('test/b.ts', 2)]
  const snapshot = { turn: 1, at: 0, diff: { seq: 1, files: { [a.path]: a }, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } }
  const state: Record<string, unknown> = { graph: graphOf([a, b, node('src/c.ts', 3)]), turn: 2, timeline: { base: graphOf([]), snapshots: [snapshot] }, viewTurn: null }
  ui(on, { isPlaced: true }, ['desktop'], null)
  on('state.get', async (_$, e: any, next) => (e.key in state ? ({ value: { value: state[e.key], version: 0 } } as any) : next(e)))
  await start($)
  const drawn = async () => {
    const pane = await mount($, 'desktop')
    const [first] = await pictures(pane)
    await pane.unmount()
    return first
  }
  const live = await drawn()
  state.viewTurn = 1
  const earlier = await drawn()
  expect(placeOf(earlier.source, 'a.ts')).toEqual(placeOf(live.source, 'a.ts')!)
  expect(earlier.source).not.toContain('>b.ts<')
  expect(earlier.source).not.toContain('working on it')
})

for (const folders of [6, 48]) test(`NFR-P3 a render of 60 nodes in ${folders} folders and 120 edges on desktop takes under 50 ms also when every line is worked out anew`, { timeoutMs: 90_000 }, async ($, on) => {
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, { graph: sixty(folders) })
  await start($)
  let columns = 100
  await expectUnder(50, async () => {
    const began = performance.now()
    const pane = await mount($, 'desktop', columns++, 50) // a width not drawn before
    const took = performance.now() - began
    expect((await pictures(pane))[0].source).toContain('component')
    await pane.unmount()
    return took
  }, 'ms')
})

test('F10 in a tag the change follows the name by a set gap, not at a place worked out from an estimate of the name\'s width', async ($, on) => {
  const [graph] = await pictures(await desktop($, on, { graph: graphOf([node('gone.ts', 1, { state: 'ghost', change: 'deleted' })]) }))
  expect(graph.source).toMatch(/>gone\.ts<tspan dx="\d+"[^>]*><tspan [^>]*>deleted</)
})
