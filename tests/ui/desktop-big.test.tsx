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

/** The picture of a graph in a pane `columns` wide, and its source with what it left out. */
const drawn = (graph: Graph, columns = 89) => {
  const picture = pictureOf(liveView(graph), {}, columns, 34, new Map())
  return { picture, ...graphSource(picture, liveView(graph)) }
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

/** 200 files: 20 changed, 20 never opened that import a changed one unseen, 80 more never opened and 80 read; and `lines` further imports. */
const big = (lines: number): Graph => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(PATH(i), i + 1,
    kind(i) === 'changed' ? { change: 'edited', added: 3 } : kind(i) === 'plain' ? {} : { state: 'ghost', tokens: null }))
  const blind = nodes.filter((_, i) => kind(i) === 'blind').map((n, i) => imports(n.path, nodes[i * 10]!.path, { blind: true }))
  const other = Array.from({ length: lines }, (_, i) => imports(nodes[i % 200]!.path, nodes[(i * 7 + 3) % 200]!.path)).filter((_, i) => kind(i % 200) !== 'blind')
  return graphOf(nodes, [...blind, ...other])
}

/** How many of each kind are written in a picture. */
const told = (source: string) => {
  const out = { changed: 0, blind: 0, ghost: 0, plain: 0 }
  for (let i = 0; i < 200; i++) if (written(source, name(i))) out[kind(i)]++
  return out
}
const blindLines = (source: string) => [...source.matchAll(/<path [^>]*stroke-dasharray="5 4"/g)].length

test('F10-AC5 for 200 nodes with 120-character paths the source stays within 131,072 characters, every changed node and blind edge is in it, and the footer says how many were left out', async ($, on) => {
  const graph = big(500), first = Object.keys(graph.files)[2]!
  expect(first.length).toBe(120)
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, { graph, selected: first })
  await start($)
  const pane = await mount($, 'desktop', 89, 34), [source, over] = (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props.source as string)
  expect(source!.length).toBeLessThanOrEqual(LIMIT)
  expect([told(source!).changed, told(source!).blind, blindLines(source!)]).toEqual([20, 20, 20])
  expect(shapes(source!)).toBeLessThan(200)
  expect(textRows(await pane.find({ key: 'below' })).join('\n')).toContain(`+${200 - shapes(source!)} more in the list`)
  // The selected file has left the graph, and is written in the picture over it.
  expect([written(source!, name(2)), written(over!, name(2))]).toEqual([false, true])
})

/** The sweep: more lines make the source longer, so ever more has to leave. `ghost` and `plain` are how many of the 80 names of each are still written. A step takes at most one file and its lines, far less than 3,000 characters. */
for (const [lines, stage] of [[200, 'nothing'], [250, 'names of files never opened'], [500, 'those files']] as const)
  test(`F10 ${lines} further imports: the last to leave are ${stage}, and no more than the limit asks for`, () => {
    const { source, missing } = drawn(big(lines)), { ghost, plain, changed, blind } = told(source), gone = 200 - shapes(source)
    expect([changed, blind, blindLines(source), missing]).toEqual([20, 20, 20, gone])
    expect(source.length).toBeLessThanOrEqual(LIMIT)
    if (stage === 'nothing') return expect([ghost, plain, gone]).toEqual([80, 80, 0])
    expect(source.length).toBeGreaterThan(LIMIT - 3000)
    expect(plain).toBe(80)
    const [some, none] = stage === 'those files' ? [gone, ghost] : [ghost, gone]
    expect([some > 0, some < 80, none]).toEqual([true, true, 0])
  })

test('F10 where nothing never opened is left, the names of unchanged files leave, those of the files touched longest ago first, and the selected one keeps its name', () => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(PATH(i), i + 1, i % 10 ? {} : { change: 'edited', added: 3 }))
  const { picture, source, missing, cut } = drawn(graphOf(nodes, Array.from({ length: 300 }, (_, i) => imports(nodes[i % 200]!.path, nodes[(i * 7 + 3) % 200]!.path))))
  const named = nodes.map((n, i) => written(source, name(i)))
  expect(missing).toBe(0)
  expect(source.length).toBeLessThanOrEqual(LIMIT)
  expect(source.length).toBeGreaterThan(LIMIT - 3000)
  expect(named.every((is, i) => is || i % 10 > 0)).toBe(true)
  const oldest = named.lastIndexOf(false)
  expect(oldest).toBeGreaterThan(0)
  expect(named.slice(0, oldest).every((is, i) => is === (i % 10 === 0))).toBe(true)
  const over = overSource(picture, PATH(1), cut.get(PATH(1)))
  expect([named[1], written(over, name(1))]).toEqual([false, true])
})

test('F10 a source always fits, also where changed files alone are too many: then those touched longest ago leave too, and count as missing', () => {
  const nodes = Array.from({ length: 900 }, (_, i) => node(PATH(i), i + 1, { change: 'edited', added: 3 }))
  const { source, missing } = drawn(graphOf(nodes), 460)
  expect(source.length).toBeLessThanOrEqual(LIMIT)
  expect(missing).toBe(900 - shapes(source))
  expect(written(source, name(899))).toBe(true)
})

test('F10 the second picture keeps its own limit for a file with very many lines, the blind ones first', () => {
  const hub = node('hub.ts', 1000, { change: 'edited' }), nodes = Array.from({ length: 199 }, (_, i) => node(PATH(i), i + 1, { change: 'edited' }))
  const edges = nodes.flatMap(n => [imports(n.path, hub.path, { blind: true }), ...Array.from({ length: 5 }, (_, i) => (i % 2 ? imports(n.path, hub.path) : imports(hub.path, n.path)))])
  const { picture, source, cut } = drawn(graphOf([hub, ...nodes], edges)), over = overSource(picture, hub.path, cut.get(hub.path))
  for (const s of [source, over]) expect(s.length).toBeLessThanOrEqual(LIMIT)
  expect(over.length).toBeGreaterThan(LIMIT - 3000)
  expect(blindLines(over)).toBe(199)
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
  const graph = big(200), { picture } = drawn(graph), first = graphSource(picture, liveView(graph))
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
