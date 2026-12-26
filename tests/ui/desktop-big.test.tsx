// F10: a big graph on the desktop: what leaves the picture when it would be too long, and that height leaves nothing out.
import { expect, test } from 'claude-code/testing'
import { liveView } from '../../hooks/model/timeline'
import { graphSource, pictureOf } from '../../hooks/render/picture'
import type { Edge, FileNode, Graph } from '../../types'
import { expectUnder } from '../bench/best'
import { graphOf, imports, mount, node, seedState, start, textRows, ui } from './kit'

const LIMIT = 131_072

/** The desktop pane over a graph held in state, its two pictures and the rows of its footer. */
const drawn = async ($: any, on: any, state: Record<string, unknown>, columns = 89) => {
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, state)
  await start($)
  const pane = await mount($, 'desktop', columns, 34)
  const [graph, over] = (await pane.findAll({ type: 'Svg' })).map((s: any) => s.props)
  const footer = textRows(await pane.find({ key: 'below' }))
  return { graph: graph.source as string, over: over.source as string, footer }
}

/** The files a picture has a box or a tag for, and whether one of them is written in it. */
const shapes = (source: string) => [...source.matchAll(/<rect [^>]*rx="(?:9|10)"/g)].length
const written = (source: string, name: string) => source.includes(`>${name}<`) || source.includes(`>${name}<tspan`)
const note = (footer: string[]) => Number(footer.join('\n').match(/\+(\d+) more in the list/)?.[1] ?? 0)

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
  const blind: Edge[] = nodes.filter((_, i) => kind(i) === 'blind').map((n, i) => imports(n.path, nodes[i * 10]!.path, { blind: true }))
  const other = Array.from({ length: lines }, (_, i) => imports(nodes[i % 200]!.path, nodes[(i * 7 + 3) % 200]!.path)).filter((_, i) => kind(i % 200) !== 'blind')
  return graphOf(nodes, [...blind, ...other])
}

/** How many of each kind are written in a picture. */
const told = (source: string) => {
  const out = { changed: 0, blind: 0, ghost: 0, plain: 0 }
  for (let i = 0; i < 200; i++) if (written(source, name(i))) out[kind(i)]++
  return out
}
const blindLines = (source: string) => [...source.matchAll(/stroke="var\(--red\)"[^>]*stroke-dasharray="5 4"/g)].length

test('F10-AC5 for 200 nodes with 120-character paths the source stays within 131,072 characters, every changed node and blind edge is in it, and the footer says how many were left out', async ($, on) => {
  const graph = big(500)
  expect(Object.keys(graph.files)[0]!.length).toBe(120)
  const { graph: source, footer } = await drawn($, on, { graph })
  expect(source.length).toBeLessThanOrEqual(LIMIT)
  expect(told(source).changed).toBe(20)
  expect(told(source).blind).toBe(20)
  expect(blindLines(source)).toBe(20)
  expect(shapes(source)).toBeLessThan(200)
  expect(note(footer)).toBe(200 - shapes(source))
})
/**
 * The sweep: more lines make the source longer, so ever more has to leave. `ghost` and `plain` are how many of the 80 names of each are still written;
 * a file that is gone has no box or tag. A step takes at most one file and its lines, far less than 3,000 characters.
 */
for (const [lines, stage] of [[50, 'nothing'], [62, 'names of files never opened'], [200, 'those files'], [700, 'names of unchanged files']] as const)
  test(`F10 ${lines} further imports: the last to leave are ${stage}, and no more than the limit asks for`, async ($, on) => {
    const { graph: source, footer } = await drawn($, on, { graph: big(lines) })
    const { ghost, plain, changed, blind } = told(source), gone = 200 - shapes(source)
    expect([changed, blind, blindLines(source), note(footer)]).toEqual([20, 20, 20, gone])
    expect(source.length).toBeLessThanOrEqual(LIMIT)
    if (stage === 'nothing') return expect([ghost, plain, gone]).toEqual([80, 80, 0])
    expect(source.length).toBeGreaterThan(LIMIT - 3000)
    if (stage === 'names of files never opened') {
      expect(ghost).toBeGreaterThan(0)
      expect(ghost).toBeLessThan(80)
      expect([plain, gone]).toEqual([80, 0])
    } else if (stage === 'those files') {
      expect(gone).toBeGreaterThan(0)
      expect(gone).toBeLessThan(80)
      expect([ghost, plain]).toEqual([0, 80])
    } else {
      expect(plain).toBeGreaterThan(0)
      expect(plain).toBeLessThan(80)
      expect([ghost, gone]).toEqual([0, 80])
    }
  })

/** Over the graph, the selected file is written in full where the graph has not the room for that. */
for (const [what, i] of [['a file never opened that left the picture', 2], ['an unchanged file without its name', 6]] as const)
  test(`F10 the selected file keeps its label: ${what}`, async ($, on) => {
    const { graph, over } = await drawn($, on, { graph: big(900), selected: PATH(i) })
    expect(written(graph, name(i))).toBe(false)
    expect(written(over, name(i))).toBe(true)
    expect(over.length).toBeLessThanOrEqual(LIMIT)
  })

test('F10 the second picture keeps its own limit for a file with very many lines, the blind ones first', { timeoutMs: 60_000 }, async ($, on) => {
  const hub = node('hub.ts', 1000, { change: 'edited' })
  const nodes = Array.from({ length: 199 }, (_, i) => node(PATH(i), i + 1, { change: 'edited' }))
  const edges = nodes.flatMap(n => [imports(n.path, hub.path, { blind: true }), imports(hub.path, n.path), imports(n.path, hub.path), imports(hub.path, n.path, { blind: true })])
  const { graph, over } = await drawn($, on, { graph: graphOf([hub, ...nodes], edges), selected: hub.path })
  for (const source of [graph, over]) expect(source.length).toBeLessThanOrEqual(LIMIT)
  expect(over.length).toBeGreaterThan(LIMIT - 3000)
  expect(written(over, 'hub.ts')).toBe(true)
})

/** 200 files never changed, in `folders` folders, each importing the next, so that every one is a layer of its own. */
const tall = (folders: number, length = 14) => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(`src/part-${i % folders}/${name(i).padEnd(length, 's')}`, i + 1))
  return graphOf(nodes, nodes.slice(1).map((n, i) => imports(nodes[i]!.path, n.path)))
}

for (const [folders, columns] of [[1, 57], [10, 57], [50, 89], [200, 57], [200, 122]] as const)
  test(`F10 height leaves no file out: 200 files in ${folders} folders in a pane ${columns} columns wide`, { timeoutMs: 60_000 }, async ($, on) => {
    const { graph: source, footer } = await drawn($, on, { graph: tall(folders) }, columns)
    expect([shapes(source), note(footer)]).toEqual([200, 0])
    expect(Number(source.match(/height="(\d+)"/)![1])).toBeLessThanOrEqual(4096)
  })

test('F10 a file too wide for the pane is drawn in a tall picture, its name cut', async ($, on) => {
  const long = `${'n'.repeat(90)}.ts`
  const { graph: source, footer } = await drawn($, on, { graph: graphOf([node(long, 1), node('a.ts', 2)]) }, 57)
  expect([shapes(source), note(footer)]).toEqual([2, 0])
  expect(source).toContain('…<')
})

test('F10 a big picture is written out once and not again while nothing in it changes', () => {
  const graph = big(200), picture = pictureOf(liveView(graph), {}, 89, 34, new Map())
  const first = graphSource(picture, liveView(graph))
  expect(graphSource(picture, liveView(structuredClone(graph)))).toBe(first)
  const read = { ...graph, files: { ...graph.files, [PATH(6)]: { ...graph.files[PATH(6)]!, tokens: 9000 } } }
  expect(graphSource(picture, liveView(read))).not.toBe(first)
})


test('F10 with 200 files a render takes under 2 s also when everything is placed anew, and a redraw far less', { timeoutMs: 90_000 }, async ($, on) => {
  ui(on, { isPlaced: true }, ['desktop'], null)
  seedState(on, { graph: tall(200) })
  await start($)
  let columns = 57
  const timed = async (width: number) => {
    const began = performance.now()
    const pane = await mount($, 'desktop', width, 34)
    const took = performance.now() - began
    await pane.unmount()
    return took
  }
  await expectUnder(2000, () => timed(columns++), 'ms') // a width not drawn before
  await expectUnder(100, () => timed(57), 'ms')
})
