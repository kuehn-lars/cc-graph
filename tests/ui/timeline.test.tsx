import readWhole from '../../fixtures/tool-results/read-whole'
import { expect, mock, test } from 'claude-code/testing'
import { complete, engine, replayTurns, start, turn, written, writes } from '../events/kit'
import { cardRows, decode, height, lines, mount, node, graphOf, rowButtons, seedState, turnShown, ui } from './kit'

// No recording holds a `turn.complete`: every end of a turn here is DERIVED from the type (`complete` in the events kit).

/** Presses the Button that carries `hotkey`, so that a wrong hotkey fails. */
const press = async (pane: any, hotkey: string) => pane.press({ key: (await pane.findAll({ type: 'Button' })).find((b: any) => b.props.hotkey === hotkey).key })

/** The reference session, both turns completed, in a mounted pane with room for every file. */
async function reference($: any, on: any, columns = 120, rows = 60) {
  const clock = mock.clock(on)
  ui(on)
  await replayTurns($, on, () => clock.advance(50))
  return { clock, pane: await mount($, 'terminal', columns, rows) }
}

test('F13-AC5 in the list, one p after the reference session shows turn 1: no test/login.test.ts, and "turn 1 of 2 · compacted" in the header', async ($, on) => {
  const { pane } = await reference($, on)
  const files = async () => (await rowButtons(pane)).map((b: any) => b.key)
  expect(await turnShown(pane)).toBe('live')
  expect(await files()).toContain('test/login.test.ts')
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 1 of 2 · compacted') // the compaction between the turns counts for the one before it
  expect(await files()).toContain('src/auth/login.ts')
  expect(await files()).not.toContain('test/login.test.ts')
})

test('F13-AC5 in the graph too', async ($, on) => {
  const { pane } = await reference($, on)
  await press(pane, 'g')
  const drawn = async () => lines(decode(await pane.find({ type: 'Raster' })), 120).join('\n')
  expect(await drawn()).toContain(' login.test.ts')
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 1 of 2 · compacted')
  expect(await drawn()).toContain(' login.ts')
  expect(await drawn()).not.toContain(' login.test.ts')
})

/** A session in a mounted pane whose turns each read one file, `src/<its number>.ts`, with the recorded Read of login.ts (DERIVED); the last of `turns` turns stays open when `isOpen`. `goOn` adds turns that end. */
async function turnsOf($: any, on: any, turns: number, isOpen = false) {
  const clock = mock.clock(on)
  engine(on, readWhole)
  on('command.register', (_$: any, e: any) => ({ value: { command: e.name } }))
  await start($)
  let n = 0
  const one = async (ends: boolean) => {
    await turn($, `t${++n}`)
    await $.tool.call({ tool: 'Read', file_path: `/w/src/${n}.ts` })
    if (ends) await complete($)
    await clock.advance(100)
  }
  const goOn = async (more: number) => { for (let i = 0; i < more; i++) await one(true) }
  await goOn(turns - 1)
  await one(!isOpen)
  return { clock, goOn, pane: await mount($, 'terminal') }
}

test('F13-AC4 NFR-A2 0 after scrubbing back sets viewTurn to null and shows the live graph', async ($, on) => {
  const { pane } = await reference($, on)
  await press(pane, 'p')
  expect(written.viewTurn).toBe(1)
  await press(pane, '0')
  expect(written.viewTurn).toBeNull()
  expect(await turnShown(pane)).toBe('live')
  expect((await rowButtons(pane)).map((b: any) => b.key)).toContain('test/login.test.ts')
})

test('F13 NFR-A2 p goes back a turn at a time and stops at the first, n goes forward and ends at live, 0 goes to live from anywhere', async ($, on) => {
  const { pane } = await turnsOf($, on, 4)
  const seen: string[] = []
  for (const key of ['p', 'p', 'p', 'p', 'n', 'n', 'n', 'n', 'p', 'p', '0', '0']) {
    await press(pane, key)
    seen.push(await turnShown(pane))
  }
  const [one, two, three] = ['turn 1 of 4', 'turn 2 of 4', 'turn 3 of 4']
  expect(seen).toEqual([three, two, one, one, two, three, 'live', 'live', three, two, 'live', 'live'])
})

test('F13 in the middle of a turn, p shows the one before it', async ($, on) => {
  const { pane } = await turnsOf($, on, 3, true)
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 2 of 3')
  await press(pane, 'n')
  expect(await turnShown(pane)).toBe('live')
})

test('F13 with no earlier turn p changes nothing', async ($, on) => {
  const { pane } = await turnsOf($, on, 1)
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('live')
  expect((await rowButtons(pane)).map((b: any) => b.key)).toContain('src/1.ts')
})

/** The numbers of the turns whose file the list has, and the numbers up to `n`. */
const filesRead = async (pane: any) => (await rowButtons(pane)).flatMap((b: any) => b.key.match(/^src\/(\d+)\.ts$/)?.[1] ?? []).map(Number).sort((a: number, b: number) => a - b)
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const presses = async (pane: any, hotkey: string, times: number) => { for (let i = 0; i < times; i++) await press(pane, hotkey) }

test('F13-AC6 after 60 turns, p pressed 60 times stops at the oldest kept turn with "earliest kept" in the header, and once more changes nothing', { timeoutMs: 60_000 }, async ($, on) => {
  const { pane } = await turnsOf($, on, 60)
  await presses(pane, 'p', 60)
  for (let once = 0; once < 2; once++) {
    expect(await turnShown(pane)).toBe('turn 11 of 60 · earliest kept')
    expect(await filesRead(pane)).toEqual(upTo(11))
    await press(pane, 'p')
  }
  await press(pane, 'n')
  expect(await turnShown(pane)).toBe('turn 12 of 60')
})

for (const [turns, words] of [[50, 'turn 1 of 50'], [51, 'turn 2 of 51 · earliest kept']] as const)
  test(`F13 the oldest turn of ${turns} reads "${words}": only where turns before it were folded away is it the earliest kept`, { timeoutMs: 60_000 }, async ($, on) => {
    const { pane } = await turnsOf($, on, turns)
    await presses(pane, 'p', turns)
    expect(await turnShown(pane)).toBe(words)
  })

test('F13 when the turn shown is folded away, the oldest kept one is shown with "earliest kept", and p and n step from there', { timeoutMs: 60_000 }, async ($, on) => {
  const { goOn, pane } = await turnsOf($, on, 50)
  await presses(pane, 'p', 48)
  expect(await turnShown(pane)).toBe('turn 2 of 50')
  await goOn(1) // turn 1 is folded away, and the one shown is the oldest now
  expect(await turnShown(pane)).toBe('turn 2 of 51 · earliest kept')
  await goOn(3)
  expect(await turnShown(pane)).toBe('turn 5 of 54 · earliest kept')
  expect(await filesRead(pane)).toEqual(upTo(5))
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 5 of 54 · earliest kept')
  await goOn(2)
  expect(await turnShown(pane)).toBe('turn 7 of 56 · earliest kept')
  await press(pane, 'n')
  expect(await turnShown(pane)).toBe('turn 8 of 56')
  expect(await filesRead(pane)).toEqual(upTo(8))
})

test('F13 a press writes viewTurn and nothing else', async ($, on) => {
  const { clock, pane } = await turnsOf($, on, 3)
  writes.length = 0
  for (const key of ['p', 'p', 'n', '0']) await press(pane, key)
  await clock.advance(1000)
  expect(writes).toEqual(['viewTurn', 'viewTurn', 'viewTurn', 'viewTurn'])
})

for (const view of ['l', 'g'])
  test(`F13 the card shows the file as of the turn shown, and none for a file that did not exist yet, beside the ${view === 'l' ? 'list' : 'graph'}`, async ($, on) => {
    const { pane } = await reference($, on)
    await press(pane, 'l')
    await pane.press({ key: 'src/routes/index.ts' })
    await press(pane, view)
    expect((await cardRows(pane))![1]).toMatch(/^compacted · /)
    await press(pane, 'p')
    expect((await cardRows(pane))!.slice(0, 2)).toEqual(['src/routes/index.ts', expect.stringMatching(/^partly read · .* · lines 1 to 40 of 121$/)])
    await press(pane, '0')
    await press(pane, 'l')
    await pane.press({ key: 'test/login.test.ts' })
    await press(pane, view)
    expect((await cardRows(pane))![0]).toBe('test/login.test.ts')
    await press(pane, 'p')
    expect(await cardRows(pane)).toBeNull()
    await press(pane, '0')
    expect((await cardRows(pane))![0]).toBe('test/login.test.ts') // still selected
  })

for (const view of ['l', 'g'])
  test(`F13 while scrubbed back the window reads "window –", and memory, thinking and footer notes stay, in the ${view === 'l' ? 'list' : 'graph'}`, async ($, on) => {
    seedState(on, {
      fill: { tokens: 82000, window: 200000, percent: 41 }, notes: ['a footer note'],
      memory: [{ path: 'CLAUDE.md', type: 'Project', tokens: 10, reason: null }],
      thinking: [{ turn: 2, step: 0, text: 'Add the test.', chars: 13, files: [] }],
    })
    const { pane } = await reference($, on)
    await press(pane, view)
    const texts = async () => (await pane.findAll({ type: 'Text' })).map((t: any) => t.text)
    const window = async () => (await texts()).find((t: string) => t.includes('41%') || t.includes('window –'))
    const stay = view === 'l' ? ['a footer note', '■ Project  CLAUDE.md  ≈10', 'turn 2  Add the test.'] : ['a footer note', 'CLAUDE.md']
    expect(await window()).toContain('41%')
    expect(await texts()).toEqual(expect.arrayContaining(stay))
    await press(pane, 'p')
    expect(await window()).toContain('window –')
    expect(await texts()).toEqual(expect.arrayContaining(stay))
  })

for (const [columns, headerRows] of [[24, 4], [40, 3], [64, 2], [100, 2]] as const)
  test(`F13 the header takes ${headerRows} rows of a pane ${columns} columns wide, at live and at a long turn number, and with the graph fills the pane exactly, or the list is drawn`, async ($, on) => {
    ui(on)
    const graph = { ...graphOf([node('src/a.ts', 1)]), compactions: [{ turn: 147, trigger: 'auto' as const, tokensBefore: null, tokensAfter: null, kept: 0 }] }
    const oldest = { turn: 147, at: 0, diff: { seq: graph.seq, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } }
    const values: Record<string, unknown> = { view: 'graph', graph, turn: 160, notes: ['one'], timeline: { base: graph, snapshots: [oldest] } }
    seedState(on, values)
    await start($)
    for (const [viewTurn, words] of [[null, 'live  what Claude knows'], [147, 'turn 147 of 160 · compacted · earliest kept']] as const) {
      values.viewTurn = viewTurn
      const drawn: string[] = []
      for (let bodyRows = headerRows + 12; bodyRows <= headerRows + 13; bodyRows++) { // less the header, the meter, the now line, two legend lines and the note: 7 rows for the graph, one too few, then 8
        const pane = await mount($, 'terminal', columns, bodyRows)
        expect(height(await pane.find({ key: 'header' }), columns)).toBe(headerRows)
        const raster = await pane.find({ type: 'Raster' })
        drawn.push(raster ? 'graph' : 'list')
        if (raster) {
          expect(await turnShown(pane)).toBe([...words].length > columns ? `${words.slice(0, columns - 1)}…` : words)
          expect(raster.props.rows).toBe(8)
          expect(height(await pane.drawn(), columns)).toBe(bodyRows)
        }
        await pane.unmount()
      }
      expect(drawn).toEqual(['list', 'graph'])
    }
  })
