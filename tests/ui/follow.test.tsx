import { expect, mock, test } from 'claude-code/testing'
import readWhole from '../../fixtures/tool-results/read-whole'
import { complete, turn } from '../events/kit'
import { boxOf, cardRows, decode, graphOf, imports, mountFullscreen, node, pageKey, pickInList, rowsAbove, run, seedState, shown, start, turnShown, ui, wheel, whole, writes } from './kit'

// F17: a graph that scrolls shows the file Claude is working on, until the person scrolls. The state here is the mod's own, written by its hooks.

const FILES = Array.from({ length: 16 }, (_, i) => `d${String(i + 1).padStart(2, '0')}/f${i + 1}.ts`)
const ROWS = 10 // of the graph that are on the screen
// Where the layout puts two of them, at the top and further down.
const HIGH = 'd10/f10.ts', LOW = 'd02/f2.ts'
const MORE = Array.from({ length: 12 }, (_, i) => `a${i}/new${i}.ts`) // their folders come before the others, so all else moves down
const nameOf = (path: string) => path.split('/')[1]!

/** A pane with `ROWS` for the graph, after Claude has read `FILES`; `read` reads files as Claude does, and waits for the light to end. */
async function working($: any, on: any, columns = 40) {
  const clock = mock.clock(on), frames: any[] = []
  ui(on, { isPlaced: true }, ['terminal'], null)
  on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: 'done' }))
  on('tool.call', () => ({ ref: 0, result: readWhole.result, text: '' })) // DERIVED: every Read answers with the recorded one of login.ts
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '' } }) as any)
  on('ui.blit', (_$: any, e: any) => (frames.push(e), { value: {} }))
  on('classic.SessionStart', () => ({}))
  await start($)
  const read = async (...files: string[]) => {
    for (const f of files) await $.tool.call({ tool: 'Read', file_path: `/w/${f}` })
    await clock.advance(1500)
  }
  await read(...FILES)
  return { pane: await mountFullscreen($, columns, ROWS + 6), clock, frames, read }
}

/** The files of `FILES` that are whole in view above the last row, whose words can lie over one, and under the title of their folder. */
const inView = async (pane: any) => {
  const { rows } = await shown(pane), names = await whole(pane, FILES.map(nameOf), rows.length - 1)
  return FILES.filter(path => names.includes(nameOf(path)) && rows.some(r => r.includes(` ${path.split('/')[0]}/ `)))
}

test('F17-AC8 a file Claude reads out of view comes into view, one that is in view moves nothing, and after one wheel tick the first visible row stays', { options: { importEdges: false } }, async ($, on) => {
  const { pane, read } = await working($, on), moved = new Set<boolean>()
  expect((await shown(pane)).rows).toHaveLength(ROWS)
  expect(await inView(pane)).toContain(FILES.at(-1))
  for (const path of [...FILES, ...FILES.toReversed(), FILES[3]!, FILES[12]!, FILES[7]!]) {
    const before = (await shown(pane)).rows, wasInView = (await inView(pane)).includes(path)
    await read(path)
    expect([path, (await inView(pane)).includes(path)]).toEqual([path, true])
    if (wasInView) expect([path, (await shown(pane)).rows]).toEqual([path, before])
    moved.add(wasInView)
  }
  expect(moved.size).toBe(2)
  await wheel($, 1)
  const { says } = await shown(pane), seen = await inView(pane), gone = FILES.filter(path => !seen.includes(path))
  for (const path of [gone[0]!, gone.at(-1)!]) {
    await read(path)
    expect((await shown(pane)).says).toBe(says)
    expect(await inView(pane)).not.toContain(path)
  }
})

for (const [what, move, by] of [
  ['wheel tick down', ($: any) => wheel($, 1), 1], ['wheel tick up', ($: any) => wheel($, -1), -1],
  ['page key', ($: any) => pageKey($, -1, ROWS + 6), 1 - ROWS], ['page key after a click', (_$: any, pane: any) => pane.key({ key: 'pageup' }), 1 - ROWS],
] as const)
  test(`F17 the first ${what} goes on from what is on the screen`, { options: { importEdges: false } }, async ($, on) => {
    const { pane, read } = await working($, on)
    await read(LOW)
    const before = await rowsAbove(pane)
    expect(before).toBeGreaterThan(ROWS)
    await move($, pane)
    expect(await rowsAbove(pane)).toBe(before + by)
  })

test('F17 a file that is whole in view without the title of its folder moves nothing when Claude reads it', { options: { importEdges: false } }, async ($, on) => {
  const { pane, read } = await working($, on)
  let untitled = 0
  for (const path of [...FILES, ...FILES.toReversed()]) {
    await read(path)
    const { rows } = await shown(pane), titled = await inView(pane), names = await whole(pane, FILES.map(nameOf), ROWS - 1)
    for (const other of FILES.filter(f => names.includes(nameOf(f)) && !titled.includes(f))) {
      untitled++
      await read(other)
      expect([path, other, (await shown(pane)).rows]).toEqual([path, other, rows])
    }
  }
  expect(untitled).toBeGreaterThan(0)
})

/** Whether Claude's reads move the graph: one of a file at the top, and one of a file further down. */
async function follows(pane: any, read: (...files: string[]) => Promise<void>) {
  const seen: boolean[] = []
  for (const path of [HIGH, LOW, HIGH]) { await read(path); seen.push((await inView(pane)).includes(path)) }
  return seen.every(Boolean)
}

const followsAfter = (source: 'clear' | 'resume' | 'fork') => async ($: any, on: any) => {
  const { pane, read } = await working($, on)
  await wheel($, 1)
  expect(await follows(pane, read)).toBe(false)
  await $.classic.SessionStart({ hook_event_name: 'SessionStart', source } as any)
  await read(...FILES)
  expect(await follows(pane, read)).toBe(true)
}
test('F17-AC11 after /clear a graph that was scrolled follows the now node again', { options: { importEdges: false } }, followsAfter('clear'))
for (const [command, source] of [['/resume', 'resume'], ['/branch', 'fork']] as const)
  test(`F17 after ${command} a graph that was scrolled follows the now node again`, { options: { importEdges: false } }, followsAfter(source))

for (const args of ['', 'graph'])
  test(`F17 /cc-graph ${args} shows the file Claude is on in a graph that was scrolled, and it follows again`, { options: { importEdges: false } }, async ($, on) => {
    const { pane, read } = await working($, on)
    await read(LOW)
    await wheel($, -300)
    expect(await inView(pane)).not.toContain(LOW)
    await run($, args)
    expect(await inView(pane)).toContain(LOW)
    expect(await follows(pane, read)).toBe(true)
  })

// NFR-P3: a write draws the pane, also one of what is there already, and this one would do it in the first frame of the light.
test('F17 /cc-graph writes no row where nobody has scrolled', { options: { importEdges: false } }, async ($, on) => {
  const all = writes(on)
  await working($, on)
  await run($)
  expect(all.map(w => w.key)).not.toContain('firstRow')
})

/** The person clicks the file at `path`, which is in view. */
async function click(pane: any, path: string) {
  const { cells, columns } = await shown(pane), box = boxOf(cells, columns, nameOf(path))!
  await pane.pointer({ type: 'down', x: box.left, y: box.top, button: 'left' })
  expect((await cardRows(pane))?.[0]).toBe(path)
}

/** What the pane says while it shows turn 1 and turn 2, and live again, the graph's part of each. */
async function throughTurns(pane: any, keys: string[]) {
  const seen: { turn: string; rows: string[] }[] = []
  for (const key of keys) { await pane.press({ key }); seen.push({ turn: await turnShown(pane), rows: (await shown(pane)).rows }) }
  return seen
}

for (const [what, act] of [['a graph that was scrolled', ($: any) => wheel($, -3)], ['a graph that follows Claude', async () => {}]] as const)
  test(`F17-AC10 in ${what}, p and then n leave the first visible row and every place as before, and 0 too`, { options: { importEdges: false } }, async ($, on) => {
    const { pane, read } = await working($, on)
    await turn($, 't1'); await read(HIGH); await complete($)
    await turn($, 't2'); await read(LOW); await complete($)
    await turn($, 't3')
    await act($)
    const { rows, says } = await shown(pane)
    expect(await rowsAbove(pane)).toBeGreaterThan(ROWS)
    const seen = await throughTurns(pane, ['view-back', 'view-back', 'view-forward', 'view-forward', 'view-back', 'view-back', 'view-live'])
    expect(seen.map(s => s.turn)).toEqual(['turn 2 of 3', 'turn 1 of 3', 'turn 2 of 3', 'live', 'turn 2 of 3', 'turn 1 of 3', 'live'])
    for (const s of seen) expect(s.rows).toEqual(rows)
    await pane.press({ key: 'view-back' })
    await read(HIGH) // Claude works on: the turn that is shown stays as it is
    expect((await shown(pane)).says).toBe(says)
  })

for (const isScrolled of [false, true])
  test(`F17 a click on a file in view moves nothing, and the graph ${isScrolled ? 'stays where it was scrolled to' : 'still follows Claude'}`, { options: { importEdges: false } }, async ($, on) => {
    const all = writes(on), { pane, read } = await working($, on)
    await read(LOW)
    if (isScrolled) await wheel($, -1)
    const { rows, says } = await shown(pane), other = (await inView(pane)).find(path => path !== LOW)!, before = all.length
    await click(pane, other)
    expect((await shown(pane)).rows.map(r => r.trimEnd())).toEqual(rows.map(r => r.trimEnd()))
    expect(all.slice(before).map(w => w.key)).toEqual(['selected'])
    await read(HIGH)
    expect((await inView(pane)).includes(HIGH)).toBe(!isScrolled)
    expect((await shown(pane)).says === says).toBe(isScrolled)
  })

test('F17 when the graph moves to the file Claude reads, the light runs on that file in its new place', { options: { importEdges: false } }, async ($, on) => {
  const { pane, clock, frames, read } = await working($, on)
  await read(HIGH)
  const before = (await shown(pane)).says
  frames.length = 0
  await $.tool.call({ tool: 'Read', file_path: `/w/${LOW}` })
  await clock.advance(1500)
  const { cells, columns, says } = await shown(pane), box = boxOf(cells, columns, nameOf(LOW))!
  expect(says).not.toBe(before)
  expect(frames).toHaveLength(10)
  const [first, last] = [frames[0], frames.at(-1)].map(f => decode({ props: f }))
  expect(last).toEqual(cells)
  const lit = first!.flatMap((c, i) => (c.fg !== last![i]!.fg || c.bg !== last![i]!.bg ? [[i % columns, Math.floor(i / columns)] as const] : []))
  expect(lit.length).toBeGreaterThan(5)
  for (const [x, y] of lit) expect([y, x >= box.left - 2 && x <= box.right + 2]).toEqual([box.top, true])
})

test('F17 drawing the pane writes no state, wherever the graph has moved to', { options: { importEdges: false } }, async ($, on) => {
  const all = writes(on), { pane, clock, read } = await working($, on)
  await pane.unmount()
  for (const path of [LOW, HIGH]) {
    await read(path)
    const before = all.length
    for (const [columns, bodyRows] of [[40, ROWS + 6], [50, 30], [40, 10]] as const) {
      const again = await mountFullscreen($, columns, bodyRows)
      await again.redraw()
      await clock.advance(1500) // the engine refuses a write while it draws; one put off until later would land by then
      await again.unmount()
    }
    expect(all.slice(before)).toEqual([])
  }
  expect(all.map(w => w.key)).not.toContain('firstRow')
})

/** `graph` as it is drawn first in a pane with `ROWS` for it. */
async function first($: any, on: any, graph: ReturnType<typeof graphOf>) {
  ui(on, { isPlaced: true }, ['terminal'], null)
  seedState(on, { graph })
  await start($)
  return mountFullscreen($, 40, ROWS + 5)
}

// One folder, each file importing the next: a box or a tag in each row of it, 40 rows of them.
const CHAIN = Array.from({ length: 20 }, (_, i) => `src/c${i}.ts`), LINKS = CHAIN.slice(1).map((to, i) => imports(CHAIN[i]!, to))
for (const i of [0, 9, 19])
  test(`F17-AC8 in a folder higher than the pane the file Claude is on is in view, file ${i + 1} of 20`, async ($, on) => {
    const pane = await first($, on, graphOf(CHAIN.map((path, k) => node(path, k === i ? 99 : k + 1)), LINKS))
    expect((await shown(pane)).rows).toHaveLength(ROWS)
    expect(await whole(pane, [`c${i}.ts`], ROWS - 1)).toEqual([`c${i}.ts`])
  })

test('F17 without a file that Claude opened the graph is at its top', async ($, on) => {
  const pane = await first($, on, graphOf(CHAIN.map((path, i) => node(path, i, { state: 'ghost', tokens: null })), LINKS))
  expect((await shown(pane)).says).toMatch(/^↓ \d+ rows$/)
})

test('F17 while the file Claude is on has no place, as its folder is wider than the pane, the graph stays at the one before', async ($, on) => {
  const files = [...CHAIN.map((path, i) => node(path, i + 1)), node(`w/${'x'.repeat(80)}.ts`, 99)]
  const pane = await first($, on, graphOf(files, LINKS))
  expect(await whole(pane, ['c19.ts'], ROWS - 1)).toEqual(['c19.ts'])
})

test('F17-AC9 src/z.ts, out of view, is in view after it is selected in the list and g is pressed, and no read of Claude moves the graph away from it', { options: { importEdges: false } }, async ($, on) => {
  const { pane, read } = await working($, on), sees = () => whole(pane, ['z.ts'], ROWS - 1)
  await read('src/z.ts')
  expect(await sees()).toEqual(['z.ts'])
  await read(...FILES.filter(path => path !== HIGH), HIGH)
  expect(await sees()).toEqual([])
  await pickInList(pane, 'src/z.ts')
  expect(await sees()).toEqual(['z.ts'])
  const { says } = await shown(pane)
  expect(await follows(pane, read)).toBe(false)
  expect([await sees(), (await shown(pane)).says]).toEqual([['z.ts'], says])
})

test('F17 a file picked in the list that is in view already moves nothing, and a read by Claude does not move the graph either', { options: { importEdges: false } }, async ($, on) => {
  const { pane, read } = await working($, on)
  await read(LOW)
  const { says } = await shown(pane), other = (await inView(pane)).find(path => path !== LOW)!
  await pickInList(pane, other)
  expect((await shown(pane)).says).toBe(says)
  await read(HIGH)
  expect((await shown(pane)).says).toBe(says)
})

test('F17 a file picked in the list is in view in the graph also when Claude worked on while the list was shown, in the places it has by then', { options: { importEdges: false } }, async ($, on) => {
  const { pane, read } = await working($, on)
  await read(HIGH)
  for (const key of ['view-list', LOW]) await pane.press({ key })
  await read(...MORE)
  await pane.press({ key: 'view-graph' })
  expect(await inView(pane)).toContain(LOW)
})

for (const [how, pick] of [['clicked', click], ['picked in the list', pickInList]] as const)
  test(`F17 a graph that was scrolled since a file was ${how} stays there through the list and back`, { options: { importEdges: false } }, async ($, on) => {
    const { pane, read } = await working($, on)
    await read(LOW)
    await pick(pane, LOW)
    await wheel($, -300)
    for (const key of ['view-list', 'view-graph']) await pane.press({ key })
    expect(await rowsAbove(pane)).toBe(0)
  })

/** A file at the top is the newest, one further down was picked in the list of a pane too low for the graph, and the pane has become higher since. */
async function lowered($: any, on: any) {
  const { pane: before, read } = await working($, on)
  await read(HIGH)
  await before.unmount()
  const low = await mountFullscreen($, 40, 9)
  await low.press({ key: LOW })
  await low.unmount()
  return { pane: await mountFullscreen($, 40, ROWS + 6), read }
}

test('F17 a file picked in the list of a pane too low for the graph is in view once the pane is higher', { options: { importEdges: false } }, async ($, on) => {
  const { pane } = await lowered($, on)
  expect(await inView(pane)).toContain(LOW)
})

for (const [what, act, isFollowing] of [
  ['the person scrolled', ($: any) => wheel($, -300), false],
  ['the card was closed and another file clicked', async (_$: any, pane: any, read: any) => { await pane.key({ key: 'x' }); await click(pane, 'd06/f6.ts'); await read(...MORE) }, false],
  ['/clear', async ($: any, _pane: any, read: any) => { await $.classic.SessionStart({ hook_event_name: 'SessionStart', source: 'clear' }); await read(...FILES, HIGH) }, true],
  ['/cc-graph', ($: any) => run($), true],
] as const)
  test(`F17 g brings a file picked in the list no longer in view after ${what}`, { options: { importEdges: false } }, async ($, on) => {
    const { pane, read } = await lowered($, on)
    await act($, pane, read)
    const before = await rowsAbove(pane)
    expect(await inView(pane)).not.toContain(LOW) // or the test would prove nothing
    for (const key of ['view-list', 'view-graph']) await pane.press({ key })
    expect(await rowsAbove(pane)).toBe(before)
    expect(await follows(pane, read)).toBe(isFollowing)
  })

test('F17 a file picked in the list where the graph fits writes no row, as the wheel does not', { options: { importEdges: false } }, async ($, on) => {
  const all = writes(on), { pane } = await working($, on, 160)
  expect((await shown(pane)).says).toBe('')
  await pickInList(pane, LOW)
  expect(all.map(w => w.key)).not.toContain('firstRow')
})
