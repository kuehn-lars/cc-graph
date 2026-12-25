import { expect, mock, test } from 'claude-code/testing'
import type { Edge, FileNode, Graph } from '../../types'
import fileEdit from '../../fixtures/tool-results/edit-replace-all'
import readWhole from '../../fixtures/tool-results/read-whole'
import { commands, complete, engine, git, replayTurns, turn, written } from '../events/kit'
import { expectUnder } from '../bench/best'
import { boxOf, cardCovers, cardRows, decode, graphOf, height, lines, mount, node, rowButtons, seedState, start, textRows, turnShown, ui } from './kit'

// F13: while the person steps through the turns, every file stays where the live graph has it.
// No recording holds a `turn.complete`: every end of a turn here is DERIVED from the type (`complete` in the events kit).

/** The rows of the graph drawn in `pane`, as text. */
const picture = async (pane: any): Promise<string[]> => {
  const raster = await pane.find({ type: 'Raster' })
  return lines(decode(raster), raster.props.columns)
}

/** Where each of `paths` has its name in the picture, `row:column`; a file that isn't drawn is left out. A name stands behind its glyph, in a box as in a tag. */
const places = (rows: string[], paths: string[]) => Object.fromEntries(paths.flatMap(path => {
  const name = new RegExp(`[●◐◌○!⋯] ${path.slice(path.lastIndexOf('/') + 1).replaceAll('.', '\\.')}(?![\\w.])`)
  const row = rows.findIndex(r => name.test(r))
  return row < 0 ? [] : [[path, `${row}:${name.exec(rows[row]!)!.index}`]]
}))

/** The rows of the pane above the graph's own part, and those of the whole pane. */
const rowsOf = async (pane: any, columns: number) => {
  const drawn = await pane.drawn(), tops = drawn.children.filter(Boolean).slice(0, -1)
  return { above: tops.reduce((sum: number, el: any) => sum + height(el, columns), 0), whole: height(drawn, columns) }
}

/** The reference session, both turns completed, in the graph of a mounted pane. */
async function reference($: any, on: any, selected: string | null, columns = 100, rows = 44) {
  const clock = mock.clock(on)
  ui(on)
  const values: Record<string, unknown> = { view: 'graph', selected }
  seedState(on, values)
  await replayTurns($, on, () => clock.advance(50))
  return { values, pane: await mount($, 'terminal', columns, rows), files: Object.keys((written.graph as Graph).files) }
}

test('F13-AC7 in the reference session p leaves every file drawn in both turns in the same place', async ($, on) => {
  const { pane, files } = await reference($, on, null)
  const live = places(await picture(pane), files)
  expect(Object.keys(live)).toHaveLength(9)
  await pane.press({ key: 'view-back' })
  const { 'test/login.test.ts': _t, 'test/helpers.ts': _h, ...stayed } = live // the two files of turn 2
  expect(places(await picture(pane), files)).toEqual(stayed)
})

type Turns = { live: Graph; earlier: Graph; selected?: string; columns?: number; rows?: number }

/** A mounted pane whose live graph is `live`, in turn 2, and whose turn 1 ended with `earlier`; the files have no stored position, so each starts at its folder's. */
async function turns($: any, on: any, { live, earlier, selected, columns = 64, rows = 30 }: Turns) {
  ui(on)
  const diff = { seq: earlier.seq, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] }
  seedState(on, { graph: live, turn: 2, timeline: { base: earlier, snapshots: [{ turn: 1, at: 0, diff }] }, selected: selected ?? null })
  await start($)
  const pane = await mount($, 'terminal', columns, rows)
  await pane.press({ key: 'view-graph' })
  return { pane }
}

/** The drawn rows without the empty ones and the empty columns at the left. */
const trimmed = (rows: string[]) => {
  const drawn = rows.map(r => r.trimEnd()).filter(Boolean), left = Math.min(...drawn.map(r => r.search(/\S/)))
  return drawn.map(r => r.slice(left))
}
const imports = (from: string, to: string): Edge => ({ from, to, kind: 'import', blind: false, guessed: false })

const ghost = { state: 'ghost' as const, tokens: null, seen: '' }
const edited = { change: 'edited' as const, added: 12, removed: 3 }
const unseen = { state: 'unread' as const, change: 'blind' as const, tokens: null }

test('F13 a box keeps its place and its size when the change word was another one or not there; a longer word is cut with "…", the file name never', async ($, on) => {
  const { pane } = await turns($, on, {
    live: graphOf([node('src/a.ts', 1, { tokens: null }), node('src/b.ts', 2, { tokens: null, ...edited }), node('src/c.ts', 3, { ...unseen, change: 'external' })]),
    earlier: graphOf([node('src/a.ts', 1, { tokens: null, ...edited }), node('src/b.ts', 2, { tokens: null }), node('src/c.ts', 3, unseen)]),
  })
  const boxes = async () => {
    const cells = decode(await pane.find({ type: 'Raster' }))
    return ['a.ts', 'b.ts', 'c.ts'].map(n => boxOf(cells, 64, n)!)
  }
  const live = await boxes()
  expect(live.map(b => b.rows[1])).toEqual(['3 ● a.ts  ', '2 ● b.ts  +12 −3  ', '1 ! c.ts  changed ┆'])
  await pane.press({ key: 'view-back' })
  const earlier = await boxes()
  expect(earlier.map(b => b.rows[1])).toEqual(['3 ● a.ts… ', '2 ● b.ts          ', '1 ! c.ts  changed…┆'])
  const at = (bs: typeof live) => bs.map(b => [b.left, b.top, b.right, b.bottom])
  expect(at(earlier)).toEqual(at(live))
})

test('F13 a file that is a box today and was a ghost is a tag without a box, its name in the same place, and its edge ends at the tag', async ($, on) => {
  const a = node('src/a.ts', 2, { tokens: null }), edges = [imports('src/a.ts', 'src/b.ts')]
  const { pane } = await turns($, on, { live: graphOf([a, node('src/b.ts', 1, { tokens: null })], edges), earlier: graphOf([a, node('src/b.ts', 1, ghost)], edges) })
  const live = await picture(pane)
  expect(trimmed(live)).toEqual([
    '╭─ src/ ─────╮',
    '│ ▗▄▄▄▄▄▄▄▄▖ │',
    '│ 1 ● a.ts   │',
    '│ ▝▀▀▀▀▀▀▀▀▘ │',
    '│      ▼     │',
    '│ ▗▄▄▄▄▄▄▄▄▖ │',
    '│ 2 ● b.ts   │',
    '│ ▝▀▀▀▀▀▀▀▀▘ │',
    '╰────────────╯',
  ])
  await pane.press({ key: 'view-back' })
  const earlier = await picture(pane)
  expect(trimmed(earlier)).toEqual([
    '╭─ src/ ─────╮',
    '│ ▗▄▄▄▄▄▄▄▄▖ │',
    '│ 1 ● a.ts   │',
    '│ ▝▀▀▀▀▀▀▀▀▘ │',
    '│      │     │',
    '│      ▼     │',
    '│ 2 ⋯ b.ts   │',
    '│            │',
    '╰────────────╯',
  ])
  expect(places(earlier, ['src/a.ts', 'src/b.ts'])).toEqual(places(live, ['src/a.ts', 'src/b.ts']))
})

test('F13 a file that is a tag today and was read keeps to the tag\'s row, with its own glyph and its change word cut', async ($, on) => {
  const a = node('src/a.ts', 2, { tokens: null }), edges = [imports('src/a.ts', 'src/b.ts')]
  const { pane } = await turns($, on, { live: graphOf([a, node('src/b.ts', 1, ghost)], edges), earlier: graphOf([a, node('src/b.ts', 1, { tokens: null, ...edited })], edges) })
  const drawn = (tag: string) => [
    '╭─ src/ ─────╮',
    '│ ▗▄▄▄▄▄▄▄▄▖ │',
    '│ 1 ● a.ts   │',
    '│ ▝▀▀▀▀▀▀▀▀▘ │',
    '│      ▼     │',
    tag,
    '╰────────────╯',
  ]
  expect(trimmed(await picture(pane))).toEqual(drawn('│ 2 ⋯ b.ts   │'))
  await pane.press({ key: 'view-back' })
  expect(trimmed(await picture(pane))).toEqual(drawn('│ 2 ● b.ts…  │'))
})

test('F13 a file that did not exist yet, its edges and a folder with none of its files leave their places empty', async ($, on) => {
  const a = node('src/a.ts', 1, { tokens: null }), b = node('lib/b.ts', 2, { tokens: null }), c = node('src/c.ts', 3, { tokens: null })
  const { pane } = await turns($, on, { live: graphOf([a, b, c], [imports('src/a.ts', 'lib/b.ts'), imports('src/a.ts', 'src/c.ts')]), earlier: graphOf([a]) })
  const live = trimmed(await picture(pane))
  expect(live.join('\n')).toMatch(/ src\/ [^]* lib\/ /)
  await pane.press({ key: 'view-back' })
  expect(trimmed(await picture(pane))).toEqual([
    '╭─ src/ ─────╮',
    '│ ▗▄▄▄▄▄▄▄▄▖ │',
    '│ 1 ● a.ts   │',
    '│ ▝▀▀▀▀▀▀▀▀▘ │',
    '│            │',
    '│            │',
    '│            │',
    '│            │',
    '╰────────────╯',
  ])
})

test('F13 an earlier turn without files says so; only at live does the graph start with the next prompt', async ($, on) => {
  const { pane } = await turns($, on, { live: graphOf([node('src/a.ts', 1)]), earlier: graphOf([]) })
  await pane.press({ key: 'view-back' })
  const text = (await picture(pane)).join('\n')
  expect(text).toContain('No files yet in this turn')
  expect(text).not.toContain('next prompt')
})

test('F13 a file the cap has dropped since is in the list of its turn, and not in the graph', { options: { maxNodes: 20, importEdges: false } }, async ($, on) => {
  const clock = mock.clock(on)
  engine(on, readWhole) // DERIVED: every Read answers with the recorded one of login.ts
  commands(on)
  await start($)
  for (const files of [['dropped', 'kept'], Array.from({ length: 19 }, (_, i) => `new${i}`)]) {
    await turn($)
    for (const f of files) await $.tool.call({ tool: 'Read', file_path: `/w/src/${f}.ts` } as any)
    await complete($)
    await clock.advance(100)
  }
  expect(Object.keys(written.graph.files)).not.toContain('src/dropped.ts')
  const pane = await mount($, 'terminal', 120, 60)
  await pane.press({ key: 'view-back' })
  expect((await rowButtons(pane)).map((b: any) => b.key)).toEqual(['src/kept.ts', 'src/dropped.ts'])
  await pane.press({ key: 'view-graph' })
  expect(Object.keys(places(await picture(pane), ['src/kept.ts', 'src/dropped.ts', 'src/new1.ts']))).toEqual(['src/kept.ts'])
})

test('F13-AC7 whichever file is selected, p moves neither a file of both turns nor the graph itself, and the pane stays full', async ($, on) => {
  const { values, pane: first, files } = await reference($, on, null)
  await first.unmount()
  const cards: string[] = []
  for (const selected of files) {
    values.selected = selected
    const pane = await mount($, 'terminal', 100, 44), name = selected.slice(selected.lastIndexOf('/') + 1)
    const live = places(await picture(pane), files), rows = await rowsOf(pane, 100), card = (await cardRows(pane))!
    expect(Object.keys(live)).toHaveLength(9)
    expect(rows.whole).toBe(44)
    expect(await cardCovers(pane, name)).toBe(false)
    await pane.press({ key: 'view-back' })
    const { 'test/login.test.ts': _t, 'test/helpers.ts': _h, ...stayed } = live
    expect(places(await picture(pane), files)).toEqual(stayed)
    expect(await rowsOf(pane, 100)).toEqual(rows)
    expect(await cardCovers(pane, name)).toBe(false)
    const earlier = await cardRows(pane)
    cards.push(!earlier ? 'missing' : earlier.length < card.length ? 'shorter' : earlier.length > card.length ? 'longer' : 'equal')
    await pane.press({ key: 'view-forward' }) // to live
    expect(places(await picture(pane), files)).toEqual(live)
    await pane.unmount()
  }
  expect([...new Set(cards)].sort()).toEqual(['equal', 'missing', 'shorter']) // what the session covers
})

test('F10-AC8 in an earlier turn too, in a pane with room for only some folders, every box stays where it is whichever file is selected', async ($, on) => {
  const { values, pane: first, files } = await reference($, on, null, 64, 18)
  await first.unmount()
  const earlier = async (selected: string | null) => {
    values.selected = selected
    const pane = await mount($, 'terminal', 64, 18)
    await pane.press({ key: 'view-back' })
    const rows = await picture(pane)
    await pane.press({ key: 'view-live' })
    await pane.unmount()
    return rows
  }
  const before = await earlier(null)
  expect(before.at(-1)).toMatch(/ \+\d+ more in the list $/) // or the test would prove nothing
  for (const selected of files) expect([selected, await earlier(selected)]).toEqual([selected, before])
})

for (const selected of [null, 'app/c.ts'])
  test(`F13 when the turn shown is folded away, the oldest kept one is drawn in the places of the last press, ${selected ? 'with a file selected that it brought' : 'with no file selected'}`, { options: { importEdges: false }, timeoutMs: 60_000 }, async ($, on) => {
    const clock = mock.clock(on)
    engine(on, readWhole)
    commands(on)
    seedState(on, { view: 'graph', selected })
    await start($)
    const pane = await mount($, 'terminal', 64, 40)
    const reads: Record<number, string[]> = { 1: ['src/a.ts', 'lib/b.ts'], 2: ['app/c.ts'], 51: ['app/d.ts', 'src/e.ts'] } // the other turns read nothing
    const goOn = async (from: number, to: number) => {
      for (let n = from; n <= to; n++) {
        await turn($, `t${n}`)
        for (const f of reads[n] ?? []) await $.tool.call({ tool: 'Read', file_path: `/w/${f}` })
        await complete($); await clock.advance(100)
      }
    }
    const files = Object.values(reads).flat()
    const seen = async () => ({ places: places(await picture(pane), files), above: (await rowsOf(pane, 64)).above })
    await goOn(1, 50)
    const live = await seen()
    for (let n = 50; n > 1; n--) await pane.press({ key: 'view-back' })
    expect(await turnShown(pane)).toBe('turn 1 of 50')
    expect(Object.keys((await seen()).places)).toEqual(['src/a.ts', 'lib/b.ts'])
    await goOn(51, 51)
    expect(await turnShown(pane)).toBe('turn 2 of 51 · earliest kept · live has moved on')
    const folded = await seen()
    expect((await cardRows(pane))?.[0]).toBe(selected ?? undefined)
    expect(folded).toEqual(live)
    expect(Object.keys(folded.places)).toEqual(['src/a.ts', 'lib/b.ts', 'app/c.ts'])
    await pane.press({ key: 'view-live' })
    expect(Object.keys((await seen()).places)).toEqual(['src/a.ts', 'lib/b.ts', 'app/c.ts', 'app/d.ts', 'src/e.ts'])
  })

const FIRST = ['src/a.ts', 'lib/b.ts'], SECOND = ['app/c.ts'], NEW = ['app/d.ts', 'src/e.ts', 'docs/f.ts', 'lib/g.ts', 'src/deep/h.ts']

/** A mounted graph after two turns that read `FIRST` and `SECOND`; `read` reads files as Claude does. */
async function working($: any, on: any, selected: string | null = null) {
  const clock = mock.clock(on)
  engine(on, readWhole)
  commands(on)
  seedState(on, { view: 'graph', selected })
  await start($)
  const pane = await mount($, 'terminal', 64, 40)
  const read = async (files: string[]) => {
    for (const f of files) await $.tool.call({ tool: 'Read', file_path: `/w/${f}` })
    await clock.advance(100)
  }
  for (const [i, files] of [FIRST, SECOND].entries()) {
    await turn($, `t${i + 1}`)
    await read(files)
    await complete($); await clock.advance(100)
  }
  return { pane, read, clock }
}

for (const selected of [null, 'src/a.ts'])
  test(`F13-AC3 files Claude adds while an earlier turn is shown move none of its boxes; the next press takes the places of the live graph as it is then, ${selected ? 'with a file selected' : 'with no file selected'}`, { options: { importEdges: false } }, async ($, on) => {
    const { pane, read } = await working($, on, selected)
    await pane.press({ key: 'view-back' })
    const before = await picture(pane)
    expect(Object.keys(places(before, FIRST))).toEqual(FIRST)
    await turn($, 't3')
    await read(NEW)
    expect(await turnShown(pane)).toBe('turn 1 of 3 · live has moved on')
    expect(await picture(pane)).toEqual(before)
    await pane.press({ key: 'view-back' }) // there is no turn before it, so the press moves nothing either
    expect(await picture(pane)).toEqual(before)
    await pane.press({ key: 'view-forward' })
    const then = places(await picture(pane), [...FIRST, ...SECOND])
    await pane.press({ key: 'view-live' })
    const live = places(await picture(pane), [...FIRST, ...SECOND])
    expect(live).not.toEqual(places(before, [...FIRST, ...SECOND])) // or the test would prove nothing
    expect(then).toEqual(live)
  })

test('F13 a blind spot git finds for the turn shown after the press is drawn, though the press knew no place for it', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, fileEdit)
  git(on)
  seedState(on, { view: 'graph' })
  await start($); await clock.advance(50)
  const pane = await mount($, 'terminal', 64, 40)
  await turn($); await clock.advance(50)
  await $.tool.call({ tool: 'Edit', file_path: '/w/src/auth/login.ts', old_string: 'a', new_string: 'b' })
  await complete($)
  await turn($, 't2') // the search for importers is still queued
  await pane.press({ key: 'view-back' })
  expect(await turnShown(pane)).toBe('turn 1 of 2')
  expect(places(await picture(pane), ['src/api/users.ts'])).toEqual({})
  await clock.advance(100)
  expect(Object.keys(places(await picture(pane), ['src/api/users.ts']))).toEqual(['src/api/users.ts'])
})

test('F13 NFR-R6 after a hot reload the boxes of an earlier turn stay where the new copy first draws them', { options: { importEdges: false } }, async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  on('tool.call', () => ({ ref: 0, result: readWhole.result, text: '' }) as any)
  const a = node('src/a.ts', 1)
  // What the old copy left, each key until the new one writes it.
  const values: Record<string, unknown> = { view: 'graph', turn: 2, viewTurn: 1, timeline: { base: graphOf([a]), snapshots: [] }, graph: graphOf([a, node('lib/b.ts', 2)]) }
  seedState(on, values)
  on('state.set', (_$: any, e: any, next: any) => (delete values[e.key], next(e)))
  await start($); await clock.advance(100) // the footer's note that git is missing takes a row
  const pane = await mount($, 'terminal', 64, 40)
  const before = await picture(pane)
  await pane.unmount()
  expect(Object.keys(places(before, ['src/a.ts']))).toEqual(['src/a.ts'])
  for (const f of NEW) await $.tool.call({ tool: 'Read', file_path: `/w/${f}` })
  await clock.advance(100)
  const again = await mount($, 'terminal', 64, 40) // a seeded key's write draws nothing again in the kit
  expect(await turnShown(again)).toBe('turn 1 of 2 · live has moved on')
  expect(await picture(again)).toEqual(before)
})

test('F13 a card longer than the live one is whole over the graph, and moves no box', async ($, on) => {
  const files = ['a', 'b', 'c', 'd', 'e'].map((n, i) => node(`src/${n}.ts`, 9 - i)), [a, b] = files
  const { pane } = await turns($, on, {
    live: graphOf([a!, b!], [imports('src/a.ts', 'src/b.ts')]), // c, d and e dropped since, by the cap
    earlier: graphOf(files, ['b', 'c', 'd', 'e'].map(n => imports('src/a.ts', `src/${n}.ts`))), selected: 'src/a.ts', rows: 40,
  })
  const head = ['src/a.ts', 'in context · ≈100 tokens · 10 lines', 'Imports', '  src/b.ts']
  expect(await cardRows(pane)).toEqual(head)
  const live = places(await picture(pane), ['src/a.ts', 'src/b.ts']), rows = await rowsOf(pane, 64)
  await pane.press({ key: 'view-back' })
  expect(await cardRows(pane)).toEqual([...head, '  src/c.ts', '  src/d.ts', '  src/e.ts'])
  expect(places(await picture(pane), ['src/a.ts', 'src/b.ts'])).toEqual(live)
  expect(await rowsOf(pane, 64)).toEqual(rows)
})

test('F13 a selected file that was dropped since has its card over the graph, which has no place for it and keeps those of the others', async ($, on) => {
  const kept = node('src/kept.ts', 1), dropped = node('src/dropped.ts', 2)
  const { pane } = await turns($, on, { live: graphOf([kept]), earlier: graphOf([kept, dropped]), selected: 'src/dropped.ts' })
  const live = await picture(pane), rows = await rowsOf(pane, 64)
  expect(await cardRows(pane)).toBeNull()
  await pane.press({ key: 'view-back' })
  const earlier = await picture(pane)
  expect(earlier.at(-1)).toMatch(/ \+1 more in the list $/)
  expect(earlier.slice(0, -1).map(r => r.replace('2 ●', '1 ●'))).toEqual(live.slice(0, -1)) // the dropped file was touched later, so it has the first key
  expect(await rowsOf(pane, 64)).toEqual(rows)
  expect((await cardRows(pane))![0]).toBe('src/dropped.ts')
  expect(textRows(await pane.drawn()).some(t => t.startsWith(' ⏺ selected   src/dropped.ts'))).toBe(true)
})

/** Sixty files in six folders with 120 imports, live and as of turn 1: `then` says what of a file's node was different, null for a file that did not exist yet. */
function sixty(then: (i: number) => Partial<FileNode> | null) {
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/d${i % 6}/f${i}.ts`, i + 1))
  const edges = Array.from({ length: 120 }, (_, i) => imports(nodes[i % 60]!.path, nodes[(i < 60 ? i * 7 + 1 : i * 11 + 3) % 60]!.path)) // no two alike
  const old = nodes.flatMap((n, i) => { const over = then(i); return over ? [{ ...n, ...over }] : [] }), known = new Set(old.map(n => n.path))
  return { live: graphOf(nodes, edges), earlier: graphOf(old, edges.filter(e => known.has(e.from) && known.has(e.to))), paths: nodes.map(n => n.path) }
}

for (const [columns, rows] of [[64, 30], [80, 24], [120, 50], [200, 80]] as const)
  test(`F13 in a pane of ${columns} by ${rows}, with room for only some folders or for all, the graph draws a file of an earlier turn exactly where it draws it at live, or not at all`, async ($, on) => {
    const { live, earlier, paths } = sixty(i => (i % 5 === 0 ? null : i % 4 === 0 ? ghost : i % 3 === 0 ? { ...edited, touched: 100 - i } : { state: 'partial', touched: 100 - i }))
    const { pane } = await turns($, on, { live, earlier, columns, rows })
    const now = places(await picture(pane), paths)
    await pane.press({ key: 'view-back' })
    const then = places(await picture(pane), paths)
    expect(then).toEqual(Object.fromEntries(Object.entries(now).filter(([p]) => p in earlier.files)))
    expect(Object.keys(then).length).toBeGreaterThan(5)
  })

test('F13 the live graph is drawn as it was before it lent its places to earlier turns, and again after p and 0', async ($, on) => {
  const { pane } = await reference($, on, null, 64, 30)
  const cells = async () => (await pane.find({ type: 'Raster' })).props.cells
  expect((await picture(pane)).map(r => r.trimEnd())).toEqual([
    '╭─ src/routes/ ──╮   ╭─ test/ ────────────────────╮',
    '│ ╭┄┄┄┄┄┄┄┄┄┄┄┄╮ │   │ 2 ● login.test.ts  +7 new  │',
    '│ ┆ ○ index.ts ┆ │  ╭┼──────────────┤             │',
    '│ ╰━━━━━━━━━━━┄╯ │  ││ 1 ● helpers.ts             │',
    '╰────────┼───────╯  │╰────────────────────────────╯',
    '         ╰──────────┤',
    '    ╭─ src/auth/ ───▼────────────────────╮',
    '    │ 3 ● login.ts  +2 −0                │',
    '    │           ├───────────────┬────────┼────────────╮',
    '    │   ● sessions.ts     ○ password.ts  │            │',
    '    ╰─────────┼──────────────────────────╯            │',
    '              ╰─────────╮                             │',
    '            ╭─ src/db/ ─▼────╮   ╭─ src/middleware/ ──▼────────╮',
    '            │ ▗▄▄▄▄▄▄▄▄▄▄▄▄▖ │   │ ▗▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▖ │',
    '            │   ● redis.ts   │   │ 4 ● rateLimit.ts  +12 new   │',
    '            │ ▝▀▀▀▀▀▀▀▀▀▀▀▀▘ │   │ ▝▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▘ │',
    '            ╰────────┼───────╯   ╰─────────────────────────────╯',
    '                     │',
    '            ╭─ src/ ─▼───────╮',
    '            │   ● config.ts  │',
    '            ╰────────────────╯',
    '',
  ])
  const before = await cells()
  await pane.press({ key: 'view-back' })
  expect(await cells()).not.toBe(before)
  await pane.press({ key: 'view-live' })
  expect(await cells()).toBe(before)
})

test('NFR-P3 a render of an earlier turn, 60 nodes and 120 edges over 50 snapshots, with a file selected, takes under 50 ms', { timeoutMs: 90_000 }, async ($, on) => {
  ui(on)
  const { live, earlier } = sixty(i => (i % 4 === 0 ? ghost : edited))
  expect([Object.keys(earlier.files).length, new Set(earlier.edges.map(e => `${e.from} ${e.to}`)).size]).toEqual([60, 120])
  const touched = Object.fromEntries(Object.entries(earlier.files).slice(0, 20)) // each turn touched 20 files
  const snapshots = Array.from({ length: 50 }, (_, i) => ({ turn: i + 1, at: 0, diff: { seq: earlier.seq, files: touched, moved: [], edgesAdded: earlier.edges.slice(0, 5), edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } }))
  seedState(on, { view: 'graph', graph: live, turn: 51, timeline: { base: earlier, snapshots }, viewTurn: 50, selected: 'src/d1/f1.ts' })
  await start($)
  await expectUnder(50, async () => {
    const t = performance.now()
    const pane = await mount($, 'terminal', 120, 70)
    const took = performance.now() - t
    expect(await turnShown(pane)).toBe('turn 50 of 51')
    expect(await pane.find({ type: 'Raster' })).toBeDefined()
    await pane.unmount()
    return took
  }, 'ms')
})
