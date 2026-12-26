// F10: a big graph on the desktop: what leaves the picture when it would be too long, and that height leaves nothing out.
// The pictures are worked out here without the pane, as each takes the longest of all that the mod draws, and the tests that measure time run beside these.
import { expect, test } from 'claude-code/testing'
import { liveView } from '../../hooks/model/timeline'
import { overSource } from '../../hooks/render/over'
import { graphSource, pictureOf } from '../../hooks/render/picture'
import type { Graph } from '../../types'
import { expectUnder } from '../bench/best'
import { graphOf, imports, mount, node, seedState, start, textRows, ui } from './kit'

const LIMIT = 131_072

/** The picture of a graph in a pane `columns` wide, and its source of at most `most` characters with what it left out. */
const drawn = (graph: Graph, columns = 89, most = LIMIT) => {
  const picture = pictureOf(liveView(graph), {}, columns, 34, new Map())
  return { picture, ...graphSource(picture, liveView(graph), most) }
}

/** The files a picture has a box or a tag for, and whether one of them is written in it. */
const shapes = (source: string) => [...source.matchAll(/<rect [^>]*rx="(?:9|10)"/g)].length
const written = (source: string, name: string) => source.includes(`>${name}<`)

const DIR = (i: number) => `src/packages/feature-${i % 10}/`.padEnd(105, 'd') + '/'
/** A name of 14 columns, so that no box is too narrow to hold it whole. */
const name = (i: number) => `file-${String(i).padStart(3, '0')}.ts`.padEnd(14, 's')
const PATH = (i: number) => DIR(i) + name(i) // 120 characters

type Kind = 'changed' | 'blind' | 'ghost' | 'plain'
const kind = (i: number): Kind => (i % 10 === 0 ? 'changed' : i % 10 === 1 ? 'blind' : i % 10 < 6 ? 'ghost' : 'plain')

/** `n` files: a tenth changed, a tenth never opened that import a changed one unseen, four never opened and four read; and `lines` further imports. */
const big = (n: number, lines: number): Graph => {
  const nodes = Array.from({ length: n }, (_, i) => node(PATH(i), i + 1,
    kind(i) === 'changed' ? { change: 'edited', added: 3 } : kind(i) === 'plain' ? {} : { state: 'ghost', tokens: null }))
  const blind = nodes.filter((_, i) => kind(i) === 'blind').map((f, i) => imports(f.path, nodes[i * 10]!.path, { blind: true }))
  const other = Array.from({ length: lines }, (_, i) => imports(nodes[i % n]!.path, nodes[(i * 7 + 3) % n]!.path)).filter((_, i) => kind(i % n) !== 'blind')
  return graphOf(nodes, [...blind, ...other])
}

/** How many of each kind are written in a picture of `n` files. */
const told = (source: string, n: number) => {
  const out = { changed: 0, blind: 0, ghost: 0, plain: 0 }
  for (let i = 0; i < n; i++) if (written(source, name(i))) out[kind(i)]++
  return out
}
const blindLines = (source: string) => [...source.matchAll(/<path [^>]*stroke-dasharray="5 4"/g)].length

test('F10-AC5 for 200 nodes with 120-character paths the source stays within 131,072 characters, every changed node and blind edge is in it, and the footer says how many were left out', async ($, on) => {
  const graph = big(200, 330), first = Object.keys(graph.files)[2]!
  expect(first.length).toBe(120)
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, { graph, selected: first })
  await start($)
  const pane = await mount($, 'desktop', 89, 34), [source, over] = (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props.source as string)
  expect(source!.length).toBeLessThanOrEqual(LIMIT)
  expect([told(source!, 200).changed, told(source!, 200).blind, blindLines(source!)]).toEqual([20, 20, 20])
  expect(shapes(source!)).toBeLessThan(200)
  expect(textRows(await pane.find({ key: 'below' })).join('\n')).toContain(`+${200 - shapes(source!)} more in the list`)
  // The selected file has left the graph, and is written in the picture over it.
  expect([written(source!, name(2)), written(over!, name(2))]).toEqual([false, true])
})

// The order in which details leave is the same for any limit, so these take a small graph and a limit to match. A step takes at most one file and its lines.
const STEP = 900

/** `less`: how many characters the graph has too many. */
for (const [less, stage] of [[0, 'nothing'], [800, 'names of files never opened'], [5000, 'those files'], [13_500, 'names of unchanged files']] as const)
  test(`F10 the last to leave are ${stage}, and no more than the limit asks for`, () => {
    const graph = big(50, 40), most = drawn(graph).source.length - less, { source, missing } = drawn(graph, 89, most)
    const { ghost, plain, changed, blind } = told(source, 50), gone = 50 - shapes(source)
    expect([changed, blind, blindLines(source), missing]).toEqual([5, 5, 5, gone])
    expect(source.length).toBeLessThanOrEqual(most)
    if (stage === 'nothing') return expect([ghost, plain, gone]).toEqual([20, 20, 0])
    expect(source.length).toBeGreaterThan(most - STEP)
    const some = { 'names of files never opened': ghost, 'those files': gone, 'names of unchanged files': plain }[stage]
    expect(some > 0 && some < 20).toBe(true)
    expect([ghost, plain, gone].map(n => (n === some ? 'some' : n))).toEqual({ 'names of files never opened': ['some', 20, 0], 'those files': [0, 20, 'some'], 'names of unchanged files': [0, 'some', 20] }[stage])
  })

test('F10 of the files whose names leave, those touched longest ago are the first, and the selected one is written in full over the graph', () => {
  const nodes = Array.from({ length: 40 }, (_, i) => node(PATH(i), i + 1, i % 10 ? {} : { change: 'edited', added: 3 })), graph = graphOf(nodes)
  const { picture, source, missing, cut } = drawn(graph, 89, drawn(graph).source.length - 1500), named = nodes.map((_, i) => written(source, name(i)))
  expect(missing).toBe(0)
  const last = named.lastIndexOf(false)
  expect(last > 1 && last < 39).toBe(true)
  expect(named.slice(0, last).every((is, i) => is === (i % 10 === 0))).toBe(true)
  expect([named[1], written(overSource(picture, PATH(1), cut.get(PATH(1))), name(1))]).toEqual([false, true])
})

test('F10 a source always fits, also where changed files alone are too many: then those touched longest ago leave too, and count as missing', () => {
  const { source, missing } = drawn(graphOf(Array.from({ length: 60 }, (_, i) => node(PATH(i), i + 1, { change: 'edited', added: 3 }))), 120, 15_000)
  expect(source.length).toBeLessThanOrEqual(15_000)
  expect(missing).toBeGreaterThan(0)
  expect(missing).toBe(60 - shapes(source))
  expect(written(source, name(59))).toBe(true)
})

test('F10 where a command creates 400 files the pane is still drawn: changed files leave too, blind spots last, and the footer counts them', async ($, on) => {
  const created = Array.from({ length: 400 }, (_, i) => node(`gen/model-number-${i}.ts`, i + 10, { change: 'created', added: 120, mainLoop: false, agents: ['x'] }))
  const unseen = node('old/unseen.ts', 1, { state: 'unread', tokens: null, change: 'blind', reason: 'changed by `make`' }), importer = node('old/importer.ts', 2, { state: 'ghost', tokens: null })
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, { graph: graphOf([unseen, importer, ...created], [imports(importer.path, created[399]!.path, { blind: true })]) })
  await start($)
  const pane = await mount($, 'desktop', 89, 34), [graph, over] = (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props.source as string)
  for (const source of [graph!, over!]) expect(source.length).toBeLessThanOrEqual(LIMIT)
  expect([written(graph!, 'unseen.ts'), graph!.includes('>importer.ts<'), graph!.includes('>model-number-399.ts<')]).toEqual([true, true, true])
  expect(shapes(graph!)).toBeLessThan(402)
  expect(textRows(await pane.find({ key: 'below' })).join('\n')).toContain(`+${402 - shapes(graph!)} more in the list`)
})

for (const columns of [57, 72, 89])
  test(`F10 where height runs out in a pane ${columns} columns wide a blind spot is among the last to leave, by an import as by a change`, async ($, on) => {
    // Names too long to stand side by side, so that there are more files than rows.
    const long = (i: number) => `gen/${'a-model-with-a-very-long-name-'.repeat(3)}${i}.ts`
    const created = Array.from({ length: 250 }, (_, i) => node(long(i), i + 10, { change: 'created', added: 120 }))
    const unseen = node('old/unseen.ts', 1, { state: 'unread', tokens: null, change: 'blind', reason: 'changed by `make`' }), importer = node('old/importer.ts', 2, { state: 'ghost', tokens: null })
    ui(on, { isPlaced: true }, ['desktop'], null)
    seedState(on, { graph: graphOf([...created, unseen, importer], [imports(importer.path, created[0]!.path, { blind: true })]) })
    await start($)
    const source = (await (await mount($, 'desktop', columns, 34)).find({ type: 'Svg' })).props.source as string
    expect(shapes(source)).toBeLessThan(252)
    expect([written(source, 'unseen.ts'), written(source, 'importer.ts')]).toEqual([true, true])
  })

test('F10 files that have no place in a very narrow pane count in the footer too', async ($, on) => {
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, { graph: graphOf(Array.from({ length: 220 }, (_, i) => node(`src/f${i}.ts`, i + 1, { state: 'ghost', tokens: null }))) })
  await start($)
  const pane = await mount($, 'desktop', 16, 34), source = (await pane.find({ type: 'Svg' })).props.source as string
  expect(shapes(source)).toBeLessThan(220)
  expect(source.length).toBeLessThan(LIMIT - STEP) // so it was height, not length
  expect(textRows(await pane.find({ key: 'below' })).join('\n')).toContain(`+${220 - shapes(source)} more`)
})

test('F10 the second picture fits also where the files next to the selected one are too many for a hole each in the veil', () => {
  const hub = node('hub.ts', 1000), nodes = Array.from({ length: 60 }, (_, i) => node(PATH(i), i + 1)), { picture } = drawn(graphOf([hub, ...nodes], nodes.map(n => imports(hub.path, n.path))))
  for (const most of [40_000, 6000]) {
    const over = overSource(picture, hub.path, '', new Map(), [], null, most)
    expect(over.length).toBeLessThanOrEqual(most)
    expect(over).toContain('stroke="var(--claude)" stroke-width="2"') // the halo
  }
})

test('F10 the second picture keeps its own limit for a file with very many lines, the blind ones first', () => {
  const hub = node('hub.ts', 1000, { change: 'edited' }), nodes = Array.from({ length: 30 }, (_, i) => node(PATH(i), i + 1, { change: 'edited' }))
  const { picture } = drawn(graphOf([hub, ...nodes], nodes.flatMap(n => [imports(hub.path, n.path), imports(n.path, hub.path, { blind: true })])))
  const most = overSource(picture, hub.path).length - 2000, over = overSource(picture, hub.path, '', new Map(), [], null, most)
  expect(over.length).toBeLessThanOrEqual(most)
  expect(over.length).toBeGreaterThan(most - STEP)
  expect(blindLines(over)).toBe(30)
})

/** 200 files never changed, in `folders` folders, each importing the next, so that every one is a layer of its own. */
const tall = (folders: number) => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(`src/part-${i % folders}/${name(i)}`, i + 1))
  return graphOf(nodes, nodes.slice(1).map((n, i) => imports(nodes[i]!.path, n.path)))
}

for (const [folders, columns] of [[1, 57], [10, 57], [50, 89], [200, 57], [200, 122]] as const)
  test(`F10 height leaves no file out: 200 files in ${folders} folders in a pane ${columns} columns wide`, () => {
    const { source, missing, picture } = drawn(tall(folders), columns)
    expect([shapes(source), missing]).toEqual([200, 0])
    expect(picture.height).toBeLessThanOrEqual(4096)
  })

test('F10 a file too wide for the pane is drawn in a tall picture, its name cut', () => {
  const { source, missing } = drawn(graphOf([node(`${'n'.repeat(90)}.ts`, 1), node('a.ts', 2)]), 57)
  expect([shapes(source), missing]).toEqual([2, 0])
  expect(source).toContain('…<')
})

test('F10 a big picture is written out once and not again while nothing in it changes', () => {
  const graph = big(50, 40), { picture } = drawn(graph), first = graphSource(picture, liveView(graph))
  expect(graphSource(picture, liveView(structuredClone(graph)))).toBe(first)
  const read = { ...graph, files: { ...graph.files, [PATH(6)]: { ...graph.files[PATH(6)]!, tokens: 9000 } } }
  expect(graphSource(picture, liveView(read))).not.toBe(first)
})

test('F10 with 200 files a picture placed anew takes under 1 s, and one that is known far less', { timeoutMs: 90_000 }, async () => {
  const graph = tall(200), known = new Map()
  const timed = (columns: number, of = new Map()) => {
    const began = performance.now()
    graphSource(pictureOf(liveView(graph), {}, columns, 34, of), liveView(graph))
    return performance.now() - began
  }
  timed(57, known)
  await expectUnder(1000, () => timed(57), 'ms')
  await expectUnder(50, () => timed(57, known), 'ms')
})
