// F10: a big graph on the desktop: what leaves the picture when it would be too long or too high, and in what order.
import { expect, test } from 'claude-code/testing'
import type { FileNode, Graph } from '../../types'
import { expectUnder } from '../bench/best'
import { graphOf, imports, mount, node } from './kit'
import { LIMIT, draw, filesIn, isWritten, linesIn, open } from './pictures'

const STEP = 3000 // more characters than one step takes: a file and its lines

const DIR = (i: number) => `src/packages/feature-${i % 10}/`.padEnd(105, 'd') + '/'
/** A name of 14 columns, so that no box is too narrow to hold it whole. */
const name = (i: number) => `file-${String(i).padStart(3, '0')}.ts`.padEnd(14, 's')
const PATH = (i: number) => DIR(i) + name(i) // 120 characters

type Kind = 'changed' | 'blind' | 'ghost' | 'plain'
const kind = (i: number): Kind => (i % 10 === 0 ? 'changed' : i % 10 === 1 ? 'blind' : i % 10 < 6 ? 'ghost' : 'plain')

/** `lines` imports among `files`. */
const linked = (files: FileNode[], lines: number) => Array.from({ length: lines }, (_, i) => imports(files[i % files.length]!.path, files[(i * 7 + 3) % files.length]!.path))
/** 200 files: 20 changed, 20 never opened that import a changed one unseen, 80 more never opened and 80 read; and `lines` further imports. */
const big = (lines: number): Graph => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(PATH(i), i + 1, kind(i) === 'changed' ? { change: 'edited', added: 3 } : kind(i) === 'plain' ? {} : { state: 'ghost', tokens: null }))
  const blind = nodes.filter((_, i) => kind(i) === 'blind').map((f, i) => imports(f.path, nodes[i * 10]!.path, { blind: true }))
  return graphOf(nodes, [...blind, ...linked(nodes, lines).filter((_, i) => kind(i % 200) !== 'blind')])
}

/** How many of each kind are written in a picture, and its blind lines. */
const told = (source: string) => {
  const out = { changed: 0, blind: 0, ghost: 0, plain: 0, blindLines: linesIn(source).filter(l => l.isBlind).length }
  for (let i = 0; i < 200; i++) if (isWritten(source, name(i))) out[kind(i)]++
  return out
}
const KEPT = { changed: 20, blind: 20, blindLines: 20 }

test('F10-AC5 for 200 nodes with 120-character paths the source stays within 131,072 characters, every changed node and blind edge is in it, and the footer says how many were left out', async ($, on) => {
  const graph = big(400), first = Object.keys(graph.files)[2]!
  expect(first.length).toBe(120)
  const { drawn } = await open($, on, { graph, selected: first }), { graph: source, over, missing } = await drawn()
  expect(source.length).toBeLessThanOrEqual(LIMIT)
  expect(told(source)).toMatchObject(KEPT)
  expect(filesIn(source).length).toBeLessThan(200)
  expect(missing).toBe(200 - filesIn(source).length)
  // The selected file has left the graph, and is written in the picture over it.
  expect([isWritten(source, name(2)), isWritten(over, name(2))]).toEqual([false, true])
})

test('F10 the more imports, the more leaves: nothing, then names of files never opened, then those files, and no more than the limit asks for', async ($, on) => {
  const { show } = await open($, on, { graph: big(150) }), at = async (lines: number) => {
    const { graph: source, missing } = await show({ graph: big(lines) }), said = told(source)
    expect(said).toMatchObject(KEPT)
    expect([source.length <= LIMIT, missing]).toEqual([true, 200 - filesIn(source).length])
    return { ...said, missing, isFull: source.length > LIMIT - STEP }
  }
  expect(await at(150)).toMatchObject({ ghost: 80, plain: 80, missing: 0 })
  const names = await at(260)
  expect(names).toMatchObject({ plain: 80, missing: 0, isFull: true })
  expect(names.ghost > 0 && names.ghost < 80).toBe(true)
  const files = await at(400)
  expect(files).toMatchObject({ ghost: 0, plain: 80, isFull: true })
  expect(files.missing > 0 && files.missing < 80).toBe(true)
})

test('F10 then the names of unchanged files leave, those touched longest ago first, and the selected one is written in full over the graph', async ($, on) => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(PATH(i), i + 1, i % 10 ? {} : { change: 'edited', added: 3 }))
  const { drawn } = await open($, on, { graph: graphOf(nodes, linked(nodes, 300)), selected: PATH(1) }), { graph: source, over, missing } = await drawn()
  const named = nodes.map((_, i) => isWritten(source, name(i))), last = named.lastIndexOf(false)
  expect([missing, source.length > LIMIT - STEP, last > 1 && last < 199]).toEqual([0, true, true])
  expect(named.slice(0, last).every((is, i) => is === (i % 10 === 0))).toBe(true)
  expect([named[1], isWritten(over, name(1))]).toEqual([false, true])
})

test('F10 where a command creates 400 files the pane is still drawn: changed files leave too, those touched longest ago first and blind spots last, and the footer counts them', async ($, on) => {
  const created = Array.from({ length: 400 }, (_, i) => node(`gen/model-number-${i}.ts`, i + 10, { change: 'created', added: 120, mainLoop: false, agents: ['x'] }))
  const unseen = node('old/unseen.ts', 1, { state: 'unread', tokens: null, change: 'blind', reason: 'changed by `make`' }), importer = node('old/importer.ts', 2, { state: 'ghost', tokens: null })
  const { graph, over, missing } = await draw($, on, graphOf([unseen, importer, ...created], [imports(importer.path, created[399]!.path, { blind: true })]))
  for (const source of [graph, over]) expect(source.length).toBeLessThanOrEqual(LIMIT)
  expect(['unseen.ts', 'importer.ts', 'model-number-399.ts'].map(n => isWritten(graph, n))).toEqual([true, true, true])
  expect(missing).toBeGreaterThan(0)
  expect(missing).toBe(402 - filesIn(graph).length)
})

test('F10 files that have no place in a very narrow pane count in the footer too', async ($, on) => {
  const { graph, missing } = await draw($, on, graphOf(Array.from({ length: 220 }, (_, i) => node(`src/f${i}.ts`, i + 1, { state: 'ghost', tokens: null }))), 16)
  expect(graph.length).toBeLessThan(LIMIT - STEP) // so it was height, not length
  expect(missing).toBeGreaterThan(0)
  expect(missing).toBe(220 - filesIn(graph).length)
})

for (const columns of [57, 72, 89])
  test(`F10 where height runs out in a pane ${columns} columns wide a blind spot is among the last to leave, by an import as by a change`, async ($, on) => {
    // Names too long to stand side by side, so that there are more files than rows.
    const created = Array.from({ length: 250 }, (_, i) => node(`gen/${'a-model-with-a-very-long-name-'.repeat(3)}${i}.ts`, i + 10, { change: 'created', added: 120 }))
    const unseen = node('old/unseen.ts', 1, { state: 'unread', tokens: null, change: 'blind', reason: 'changed by `make`' }), importer = node('old/importer.ts', 2, { state: 'ghost', tokens: null })
    const { graph } = await draw($, on, graphOf([...created, unseen, importer], [imports(importer.path, created[0]!.path, { blind: true })]), columns)
    expect(filesIn(graph).length).toBeLessThan(252)
    expect([isWritten(graph, 'unseen.ts'), isWritten(graph, 'importer.ts')]).toEqual([true, true])
  })

const HUB = node('hub.ts', 9999, { change: 'edited', added: 1 })
/** The files around a hub, `n` of them. */
const around = (n: number) => Array.from({ length: n }, (_, i) => node(`src/part-${i % 20}/f-${i}.ts`, i + 1, { change: 'created' }))
const HALO = 'stroke="var(--claude)" stroke-width="2"'

test('F10 the second picture keeps its own limit for a file with very many lines, the blind ones first', async ($, on) => {
  const files = around(400), { drawn } = await open($, on, { graph: graphOf([HUB, ...files], files.flatMap(f => [imports(HUB.path, f.path), imports(f.path, HUB.path, { blind: true })])), selected: HUB.path }), { over } = await drawn(), lines = linesIn(over)
  expect(over.length).toBeLessThanOrEqual(LIMIT)
  expect(over.length).toBeGreaterThan(LIMIT - STEP)
  expect([lines.filter(l => l.isBlind).length, lines.length < 800, over.includes(HALO)]).toEqual([400, true, true])
})

test('F10 the second picture fits also where the files next to the selected one are too many for a hole each in the veil', async ($, on) => {
  const files = around(700), { drawn } = await open($, on, { graph: graphOf([HUB, ...files], files.map(f => imports(HUB.path, f.path))), selected: HUB.path }), { over } = await drawn()
  expect(over.length).toBeLessThanOrEqual(LIMIT)
  expect(linesIn(over).length).toBe(700) // they tell more than the veil
  expect(over).toContain(HALO)
})

/** 200 files never changed, in `folders` folders, each importing the next, so that every one is a layer of its own. */
const tall = (folders: number) => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(`src/part-${i % folders}/${name(i)}`, i + 1))
  return graphOf(nodes, nodes.slice(1).map((n, i) => imports(nodes[i]!.path, n.path)))
}

for (const [folders, columns] of [[1, 57], [10, 57], [50, 89], [200, 57], [200, 122]] as const)
  test(`F10 height leaves no file out: 200 files in ${folders} folders in a pane ${columns} columns wide`, async ($, on) => {
    const { graph, missing, height } = await draw($, on, tall(folders), columns)
    expect([filesIn(graph).length, missing]).toEqual([200, 0])
    expect(height).toBeLessThanOrEqual(4096)
  })

test('F10 a file too wide for the pane is drawn in a tall picture, its name cut', async ($, on) => {
  const { graph, missing } = await draw($, on, graphOf([node(`${'n'.repeat(90)}.ts`, 1), node('a.ts', 2)]), 57)
  expect([filesIn(graph).length, missing]).toEqual([2, 0])
  expect(graph).toContain('…<')
})

test('F10 200 files in 200 folders are placed and drawn in time, and a file that is read again places none anew', { timeoutMs: 180_000 }, async ($, on) => {
  const { files, edges } = tall(200), nodes = Object.values(files), state: Record<string, unknown> = { graph: tall(200) }, { pane } = await open($, on, state, 57)
  await pane.unmount()
  let columns = 58, tokens = 100
  const timed = async (width: number) => {
    const began = performance.now(), pane = await mount($, 'desktop', width, 34), took = performance.now() - began
    await pane.unmount()
    return took
  }
  await expectUnder(200, () => timed(columns++), 'ms') // a width not drawn before
  await timed(57)
  await expectUnder(40, () => {
    state.graph = graphOf(nodes.map((n, i) => (i ? n : { ...n, tokens: tokens++ })), edges)
    return timed(57)
  }, 'ms')
})
