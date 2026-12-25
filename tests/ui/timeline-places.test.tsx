import { expect, mock, test } from 'claude-code/testing'
import type { Edge, FileNode, Graph } from '../../types'
import readWhole from '../../fixtures/tool-results/read-whole'
import { complete, engine, replayTurns, turn, written } from '../events/kit'
import { expectUnder } from '../bench/best'
import { boxOf, decode, graphOf, lines, mount, node, rowButtons, seedState, start, turnShown, ui } from './kit'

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

/** The reference session, both turns completed, in the graph of a mounted pane. */
async function reference($: any, on: any, selected: string | null, columns = 100, rows = 44) {
  const clock = mock.clock(on)
  ui(on)
  seedState(on, { view: 'graph', selected })
  await replayTurns($, on, () => clock.advance(50))
  return { pane: await mount($, 'terminal', columns, rows), files: Object.keys((written.graph as Graph).files) }
}

test('F13-AC7 in the reference session p leaves every file drawn in both turns in the same place', async ($, on) => {
  const { pane, files } = await reference($, on, null)
  const live = places(await picture(pane), files)
  expect(Object.keys(live)).toHaveLength(9)
  await pane.press({ key: 'view-back' })
  const { 'test/login.test.ts': _t, 'test/helpers.ts': _h, ...stayed } = live // the two files of turn 2
  expect(places(await picture(pane), files)).toEqual(stayed)
})

type Turns = { live: Graph; past: Graph; selected?: string; columns?: number; rows?: number }

/** A mounted pane whose live graph is `live`, in turn 2, and whose turn 1 ended with `past`; the files have no stored position, so each starts at its folder's. */
async function turns($: any, on: any, { live, past, selected, columns = 64, rows = 30 }: Turns) {
  ui(on)
  const diff = { seq: past.seq, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] }
  seedState(on, { graph: live, turn: 2, timeline: { base: past, snapshots: [{ turn: 1, at: 0, diff }] }, selected: selected ?? null })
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
    past: graphOf([node('src/a.ts', 1, { tokens: null, ...edited }), node('src/b.ts', 2, { tokens: null }), node('src/c.ts', 3, unseen)]),
  })
  const boxes = async () => {
    const cells = decode(await pane.find({ type: 'Raster' }))
    return ['a.ts', 'b.ts', 'c.ts'].map(n => boxOf(cells, 64, n)!)
  }
  const live = await boxes()
  expect(live.map(b => b.rows[1])).toEqual(['│ ● a.ts │', '│ ● b.ts  +12 −3 │', '┆ ! c.ts  changed ┆'])
  await pane.press({ key: 'view-back' })
  const past = await boxes()
  expect(past.map(b => b.rows[1])).toEqual(['│ ● a.ts…│', '│ ● b.ts         │', '┆ ! c.ts  changed…┆'])
  const at = (bs: typeof live) => bs.map(b => [b.left, b.top, b.right, b.bottom])
  expect(at(past)).toEqual(at(live))
})

test('F13 a file that is a box today and was a ghost is a tag without a box, its name in the same place, and its edge ends at the tag', async ($, on) => {
  const a = node('src/a.ts', 2, { tokens: null }), edges = [imports('src/a.ts', 'src/b.ts')]
  const { pane } = await turns($, on, { live: graphOf([a, node('src/b.ts', 1, { tokens: null })], edges), past: graphOf([a, node('src/b.ts', 1, ghost)], edges) })
  const live = await picture(pane)
  expect(trimmed(live)).toEqual([
    '╭─ src/ ─────╮',
    '│ ╭────────╮ │',
    '│ │ ● a.ts │ │',
    '│ ╰────┬───╯ │',
    '│      │     │',
    '│ ╭────┴───╮ │',
    '│ │ ● b.ts │ │',
    '│ ╰────────╯ │',
    '╰────────────╯',
  ])
  await pane.press({ key: 'view-back' })
  const past = await picture(pane)
  expect(trimmed(past)).toEqual([
    '╭─ src/ ─────╮',
    '│ ╭────────╮ │',
    '│ │ ● a.ts │ │',
    '│ ╰────┬───╯ │',
    '│      │     │',
    '│      │     │',
    '│   ⋯ b.ts   │',
    '│            │',
    '╰────────────╯',
  ])
  expect(places(past, ['src/a.ts', 'src/b.ts'])).toEqual(places(live, ['src/a.ts', 'src/b.ts']))
})

test('F13 a file that is a tag today and was read keeps to the tag\'s row, with its own glyph and its change word cut', async ($, on) => {
  const a = node('src/a.ts', 2, { tokens: null }), edges = [imports('src/a.ts', 'src/b.ts')]
  const { pane } = await turns($, on, { live: graphOf([a, node('src/b.ts', 1, ghost)], edges), past: graphOf([a, node('src/b.ts', 1, { tokens: null, ...edited })], edges) })
  const drawn = (tag: string) => [
    '╭─ src/ ─────╮',
    '│ ╭────────╮ │',
    '│ │ ● a.ts │ │',
    '│ ╰────┬───╯ │',
    '│    ╭─╯     │',
    tag,
    '╰────────────╯',
  ]
  expect(trimmed(await picture(pane))).toEqual(drawn('│ ⋯ b.ts     │'))
  await pane.press({ key: 'view-back' })
  expect(trimmed(await picture(pane))).toEqual(drawn('│ ● b.ts…    │'))
})

test('F13 a file that did not exist yet, its edges and a folder with none of its files leave their places empty', async ($, on) => {
  const a = node('src/a.ts', 1, { tokens: null }), b = node('lib/b.ts', 2, { tokens: null }), c = node('src/c.ts', 3, { tokens: null })
  const { pane } = await turns($, on, { live: graphOf([a, b, c], [imports('src/a.ts', 'lib/b.ts'), imports('src/a.ts', 'src/c.ts')]), past: graphOf([a]) })
  const live = trimmed(await picture(pane))
  expect(live.join('\n')).toMatch(/ src\/ [^]* lib\/ /)
  await pane.press({ key: 'view-back' })
  expect(trimmed(await picture(pane))).toEqual([
    '╭─ src/ ─────╮',
    '│ ╭────────╮ │',
    '│ │ ● a.ts │ │',
    '│ ╰────────╯ │',
    '│            │',
    '│            │',
    '│            │',
    '│            │',
    '╰────────────╯',
  ])
})

test('F13 a file the cap has dropped since is in the list of its turn, and not in the graph', { options: { maxNodes: 20, importEdges: false } }, async ($, on) => {
  const clock = mock.clock(on)
  engine(on, readWhole) // DERIVED: every Read answers with the recorded one of login.ts
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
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

/** Sixty files in six folders with 120 imports, live and as of turn 1: `then` says what of a file's node was different, null for a file that did not exist yet. */
function sixty(then: (i: number) => Partial<FileNode> | null) {
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/d${i % 6}/f${i}.ts`, i + 1))
  const edges = Array.from({ length: 120 }, (_, i) => imports(nodes[i % 60]!.path, nodes[(i < 60 ? i * 7 + 1 : i * 11 + 3) % 60]!.path)) // no two alike
  const old = nodes.flatMap((n, i) => { const over = then(i); return over ? [{ ...n, ...over }] : [] }), known = new Set(old.map(n => n.path))
  return { live: graphOf(nodes, edges), past: graphOf(old, edges.filter(e => known.has(e.from) && known.has(e.to))), paths: nodes.map(n => n.path) }
}

for (const [columns, rows] of [[64, 30], [80, 24], [120, 50], [200, 80]] as const)
  test(`F13 in a pane of ${columns} by ${rows}, with room for only some folders or for all, the graph draws a file of an earlier turn exactly where it draws it at live, or not at all`, async ($, on) => {
    const { live, past, paths } = sixty(i => (i % 5 === 0 ? null : i % 4 === 0 ? ghost : i % 3 === 0 ? { ...edited, touched: 100 - i } : { state: 'partial', touched: 100 - i }))
    const { pane } = await turns($, on, { live, past, columns, rows })
    const now = places(await picture(pane), paths)
    await pane.press({ key: 'view-back' })
    const then = places(await picture(pane), paths)
    expect(then).toEqual(Object.fromEntries(Object.entries(now).filter(([p]) => p in past.files)))
    expect(Object.keys(then).length).toBeGreaterThan(5)
  })

test('F13 the live graph is drawn as it was before it lent its places to earlier turns, and again after p and 0', async ($, on) => {
  const { pane } = await reference($, on, null, 64, 30)
  const cells = async () => (await pane.find({ type: 'Raster' })).props.cells
  expect((await picture(pane)).map(r => r.trimEnd())).toEqual([
    '╭─ src/routes/ ──╮   ╭─ test/ ─────────────────╮',
    '│ ╭┄┄┄┄┄┄┄┄┄┄┄┄╮ │   │ ● login.test.ts  +7 new │',
    '│ ┆ ○ index.ts ┆ │  ╭┼───────┬────╯            │',
    '│ ╰━━━━━━━━━━━┄╯ │  ││ ● helpers.ts            │',
    '╰────────┼───────╯  │╰─────────────────────────╯',
    '         ╰──────────┤',
    '      ╭─ src/auth/ ─┼────────────────╮',
    '      │ ● login.ts  +2 −0            │',
    '      │       ╭─┴────────────┬───────┼────────────────╮',
    '      │ ● sessions.ts  ○ password.ts │                │',
    '      ╰───────┼──────────────────────╯                │',
    '              ╰─────────╮                             │',
    '            ╭─ src/db/ ─┼────╮   ╭─ src/middleware/ ──┼────────╮',
    '            │ ╭─────────┴──╮ │   │ ╭──────────────────┴──────╮ │',
    '            │ │ ● redis.ts │ │   │ │ ● rateLimit.ts  +12 new │ │',
    '            │ ╰━━━━━━━━────╯ │   │ ╰━━━━━━━━━━━━━────────────╯ │',
    '            ╰────────┼───────╯   ╰─────────────────────────────╯',
    '                     │',
    '            ╭─ src/ ─┼────────╮',
    '            │ ╭──────┴──────╮ │',
    '            │ │ ● config.ts │ │',
    '            │ ╰━━━━━━━━━━━──╯ │',
    '            ╰─────────────────╯',
  ])
  const before = await cells()
  await pane.press({ key: 'view-back' })
  expect(await cells()).not.toBe(before)
  await pane.press({ key: 'view-live' })
  expect(await cells()).toBe(before)
})

test('NFR-P3 a render of 60 nodes and 120 edges takes under 50 ms while scrubbed back over 50 snapshots, with a file selected', { timeoutMs: 90_000 }, async ($, on) => {
  ui(on)
  const { live, past } = sixty(i => (i % 4 === 0 ? ghost : edited))
  expect([Object.keys(past.files).length, new Set(past.edges.map(e => `${e.from} ${e.to}`)).size]).toEqual([60, 120])
  const touched = Object.fromEntries(Object.entries(past.files).slice(0, 20)) // each turn touched 20 files
  const snapshots = Array.from({ length: 50 }, (_, i) => ({ turn: i + 1, at: 0, diff: { seq: past.seq, files: touched, moved: [], edgesAdded: past.edges.slice(0, 5), edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } }))
  seedState(on, { view: 'graph', graph: live, turn: 51, timeline: { base: past, snapshots }, viewTurn: 50, selected: 'src/d1/f1.ts' })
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
