import session from '../../fixtures/sessions/reference'
import fileUnchanged from '../../fixtures/tool-results/file-unchanged'
import notebook from '../../fixtures/tool-results/read-notebook'
import readWhole from '../../fixtures/tool-results/read-whole'
import { expect, mock, test } from 'claude-code/testing'
import { commands, complete, engine, replayTurns, start, turn, writes, written } from '../events/kit'
import { cardRows, decode, height, lines, listByDefault, mount, node, graphOf, rowButtons, seedState, textRows, turnShown, ui } from './kit'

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

const MOVED = ' · live has moved on'
/** The recorded Edit of login.ts. */
const login = session.events.find(e => e.event === 'tool.call' && e.step === 8)! as any
const compaction = session.events.find(e => e.event === 'session.compact')!

test('F13-AC1 the list of an earlier turn has the order it had then, also of files that the cap dropped and the turn brought back', { options: { maxNodes: 20 } }, async ($, on) => {
  const clock = mock.clock(on)
  const answer: any = engine(on, readWhole)
  commands(on)
  await start($)
  const pane = await mount($, 'terminal', 100, 60)
  await pane.press({ key: 'view-list' })
  const files = async () => (await rowButtons(pane)).map((b: any) => b.key)
  const inATurn = async (n: number, work: () => Promise<unknown>) => { await turn($, `t${n}`); await work(); await complete($); await clock.advance(100) }
  // The recorded Read of login.ts, which imports password.ts and sessions.ts, for whatever path it names; and one of a notebook, which imports nothing (DERIVED).
  const read = (path: string, result: unknown = readWhole.result) => ((answer.result = result), $.tool.call({ tool: 'Read', file_path: `/w/src/auth/${path}` }))
  const fill = async (from: number, to: number) => { for (let i = from; i <= to; i++) await read(`n${i}.ipynb`, notebook.result) }
  await inATurn(1, async () => { await read('first.ts'); await read('login.ts') }) // the imports come before login.ts
  await inATurn(2, () => fill(1, 16))
  await inATurn(3, async () => {
    await fill(17, 20) // drops all four files of turn 1
    answer.result = login.result.result
    await $.tool.call({ tool: 'Edit', file_path: '/w/src/auth/login.ts', old_string: 'a', new_string: 'b' })
    await read('login.ts') // its imports are back, of the same age as login.ts, and after it
  })
  const then = await files()
  expect(then.slice(0, 3)).toEqual(['src/auth/login.ts', 'src/auth/password.ts', 'src/auth/sessions.ts'])
  await inATurn(4, () => fill(21, 22))
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 3 of 4')
  expect(await files()).toEqual(then)
})

/** A session in a mounted pane whose turns each read one file, `src/<its number>.ts`, with the recorded Read of login.ts (DERIVED); the last of `turns` turns stays open when `isOpen`. `goOn` adds turns that end. A compaction is answered as recorded. */
async function turnsOf($: any, on: any, turns: number, isOpen = false) {
  listByDefault(on)
  const clock = mock.clock(on)
  const answer = engine(on, readWhole)
  on('session.compact', () => compaction.result as any)
  commands(on)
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
  return { answer, clock, goOn, pane: await mount($, 'terminal') }
}

test('F13-AC4 NFR-A2 0 from an earlier turn sets viewTurn to null and shows the live graph', async ($, on) => {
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

test('F13 p shows the turn that has just ended, also before the queue has run', async ($, on) => {
  const { pane } = await turnsOf($, on, 1)
  for (const id of ['t2', 't3']) {
    await turn($, id)
    await $.tool.call({ tool: 'Read', file_path: `/w/src/${id}.ts` })
    if (id === 't2') await complete($)
  }
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 2 of 3')
  expect((await rowButtons(pane)).map((b: any) => b.key)).toContain('src/t2.ts')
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
  const { goOn, pane } = await turnsOf($, on, 5)
  await $.session.compact(compaction.input as any) // counts for turn 5
  await goOn(45)
  await presses(pane, 'p', 48)
  expect(await turnShown(pane)).toBe('turn 2 of 50')
  await goOn(1) // turn 1 is folded away, and the one shown is the oldest now
  expect(await turnShown(pane)).toBe(`turn 2 of 51 · earliest kept${MOVED}`)
  await goOn(3)
  expect(await turnShown(pane)).toBe(`turn 5 of 54 · compacted · earliest kept${MOVED}`)
  expect(await filesRead(pane)).toEqual(upTo(5))
  await press(pane, 'p') // still away from live: the note counts from when the person left it
  expect(await turnShown(pane)).toBe(`turn 5 of 54 · compacted · earliest kept${MOVED}`)
  await goOn(2)
  expect(await turnShown(pane)).toBe(`turn 7 of 56 · earliest kept${MOVED}`)
  await press(pane, 'n')
  expect(await turnShown(pane)).toBe(`turn 8 of 56${MOVED}`)
  expect(await filesRead(pane)).toEqual(upTo(8))
  await press(pane, '0')
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 55 of 56')
})

// Pressed faster than the state is read: no press waits for the one before it.
for (const [keys, words] of [['p0', 'live'], ['pp0', 'live'], ['pp', 'turn 2 of 4'], ['pn', 'live'], ['ppn', 'turn 3 of 4'], ['p0p', 'turn 3 of 4']] as const)
  test(`F13 the keys ${[...keys].join(', ')} in quick succession end at "${words}"`, async ($, on) => {
    const { pane } = await turnsOf($, on, 4)
    const buttons = Object.fromEntries((await pane.findAll({ type: 'Button' })).map((b: any) => [b.props.hotkey, b.key]))
    await Promise.all([...keys].map(k => pane.press({ key: buttons[k] })))
    expect(await turnShown(pane)).toBe(words)
  })

test('F13 a press that fails does not keep the next one from working', async ($, on) => {
  let isBroken = false
  on('state.get', (_$, e, next) => (isBroken && e.key === 'timeline' ? ({ value: null } as any) : next(e))) // DERIVED: a read without a value, which throws in the mod
  const { pane } = await turnsOf($, on, 3)
  isBroken = true
  await press(pane, 'p').catch(() => {})
  expect(await turnShown(pane)).toBe('live')
  isBroken = false
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 2 of 3')
})

test('F13 a press that /clear overtakes shows no turn of the old conversation in the new one', async ($, on) => {
  on('classic.SessionStart', () => ({}))
  let armed = false, cleared: Promise<unknown> | undefined
  on('state.get', async (_$, e, next) => {
    const out = await next(e)
    if (!armed || e.key !== 'turn') return out
    armed = false // the press has read the old timeline and turn
    cleared = $.classic.SessionStart({ source: 'clear' })
    await new Promise(done => (globalThis as any).setTimeout(done, 30))
    return out
  })
  const { pane } = await turnsOf($, on, 3)
  armed = true
  await press(pane, 'p')
  await cleared
  expect(armed).toBe(false)
  expect(written.viewTurn).toBeNull()
  expect(await turnShown(pane)).toBe('live')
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
  test(`F13 while an earlier turn is shown nothing is said of the window, and memory, thinking and footer notes stay, in the ${view === 'l' ? 'list' : 'graph'}`, async ($, on) => {
    seedState(on, {
      fill: { tokens: 82000, window: 200000, percent: 41 }, notes: ['a footer note'],
      memory: [{ path: 'CLAUDE.md', type: 'Project', tokens: 10, reason: null }],
      thinking: [{ turn: 2, step: 0, text: 'Add the test.', chars: 13, files: [] }],
    })
    const { pane } = await reference($, on)
    await press(pane, view)
    const texts = async () => textRows(await pane.drawn()).join('\n')
    const stay = view === 'l' ? ['a footer note', '■ Project  CLAUDE.md  ≈10', 'turn 2  Add the test.'] : ['a footer note', '■ CLAUDE.md']
    expect(await texts()).toContain('41% of 200k context')
    for (const words of stay) expect(await texts()).toContain(words)
    await press(pane, 'p')
    expect(await texts()).not.toMatch(/41%|window/)
    for (const words of stay) expect(await texts()).toContain(words)
  })

for (const [columns, headerRows] of [[24, 4], [40, 3], [64, 2], [100, 2]] as const)
  test(`F13 the header takes ${headerRows} rows of a pane ${columns} columns wide, at live and at a long turn number, and with the graph fills the pane exactly, or the list is drawn`, async ($, on) => {
    ui(on)
    const graph = { ...graphOf([node('src/a.ts', 1)]), compactions: [{ turn: 147, trigger: 'auto' as const, tokensBefore: null, tokensAfter: null, kept: 0 }] }
    const oldest = { turn: 147, at: 0, diff: { seq: graph.seq, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] } }
    const values: Record<string, unknown> = { view: 'graph', graph, turn: 160, notes: ['one'], timeline: { base: graph, snapshots: [oldest] } }
    seedState(on, values)
    await start($)
    for (const [viewTurn, words] of [[null, 'live'], [147, 'turn 147 of 160 · compacted · earliest kept']] as const) {
      values.viewTurn = viewTurn
      const drawn: string[] = []
      for (let bodyRows = headerRows + 6; bodyRows <= headerRows + 7; bodyRows++) { // less the header and the now line, as the note and the meter give way (F17): 5 rows for the graph, one too few, then 6
        const pane = await mount($, 'terminal', columns, bodyRows)
        expect(height(await pane.find({ key: 'header' }), columns - (columns >= 56 ? 2 : 0))).toBe(headerRows)
        const raster = await pane.find({ type: 'Raster' })
        drawn.push(raster ? 'graph' : 'list')
        if (raster) {
          expect(await turnShown(pane)).toBe([...words].length > columns ? `${words.slice(0, columns - 1)}…` : words)
          expect(raster.props.rows).toBe(6)
          expect(height(await pane.drawn(), columns)).toBe(bodyRows)
        }
        await pane.unmount()
      }
      expect(drawn).toEqual(['list', 'graph'])
    }
  })

test('F13 the header draws the conversation as a line with a point at the turn shown, at its end while live; it fills the row', async ($, on) => {
  const { pane } = await turnsOf($, on, 5)
  const track = async () => textRows(await pane.drawn()).find(t => /^[━─]*●[━─]*$/.test(t))!
  const live = await track()
  expect(live).toMatch(/^━+●$/)
  expect(live.length).toBe(62 - 'live'.length - 'esc closes'.length - 4) // between the turn and the way out
  const at: number[] = []
  for (let i = 0; i < 4; i++) { await press(pane, 'p'); const t = await track(); at.push(t.indexOf('●') / (t.length - 1)) }
  expect(at.map(a => Math.round(a * 4))).toEqual([3, 2, 1, 0])
})

const read = ($: any, path: string) => $.tool.call({ tool: 'Read', file_path: `/w/${path}` })

for (const view of ['l', 'g'])
  test(`F13-AC3 while an earlier turn is shown a tool call updates the live graph, and the ${view === 'l' ? 'list' : 'graph'} stays at its turn and says "live has moved on"`, async ($, on) => {
    const { clock, pane } = await turnsOf($, on, 3, true)
    await press(pane, view)
    await press(pane, 'p')
    expect(await turnShown(pane)).toBe('turn 2 of 3')
    await read($, 'src/new.ts')
    await clock.advance(100)
    expect(Object.keys(written.graph.files)).toContain('src/new.ts')
    expect(written.viewTurn).toBe(2)
    expect(await turnShown(pane)).toBe(`turn 2 of 3${MOVED}`)
    const raster = await pane.find({ type: 'Raster' })
    const drawn = raster ? lines(decode(raster), 64).join('\n') : (await rowButtons(pane)).map((b: any) => b.key).join('\n')
    expect(!!raster).toBe(view === 'g')
    expect(drawn).toContain('2.ts')
    expect(drawn).not.toContain('new.ts')
    expect(drawn).not.toContain('3.ts')
  })

test('F13 stepping back in the middle of a turn that already read a file, and further back, says nothing of live: nothing is new since', async ($, on) => {
  const { clock, pane } = await turnsOf($, on, 3, true)
  await press(pane, 'p')
  await press(pane, 'p')
  await clock.advance(100)
  expect(await turnShown(pane)).toBe('turn 1 of 3')
})

test('F13 what leaves the live graph as it is has not moved it on: a file_unchanged Read, the end of the turn and the start of the next', async ($, on) => {
  const { answer, clock, pane } = await turnsOf($, on, 3, true)
  await press(pane, 'p')
  answer.result = fileUnchanged.result
  await read($, 'src/3.ts')
  await complete($)
  await turn($, 't4')
  await clock.advance(100)
  expect(await turnShown(pane)).toBe('turn 2 of 4')
})

test('F13 a compaction alone moves live on, and the note is still there after the turn completes and further back', async ($, on) => {
  const { clock, pane } = await turnsOf($, on, 3, true)
  await press(pane, 'p')
  await $.session.compact(compaction.input as any)
  await clock.advance(100)
  expect(await turnShown(pane)).toBe(`turn 2 of 3${MOVED}`)
  await complete($)
  await clock.advance(100)
  expect(written.timeline.snapshots).toHaveLength(3)
  expect(await turnShown(pane)).toBe(`turn 2 of 3${MOVED}`)
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe(`turn 1 of 3${MOVED}`)
})

test('F13 0 shows the new work without the note, and stepping back again starts afresh', async ($, on) => {
  const { clock, pane } = await turnsOf($, on, 3, true)
  await press(pane, 'p')
  await read($, 'src/new.ts')
  await clock.advance(100)
  expect(await turnShown(pane)).toBe(`turn 2 of 3${MOVED}`)
  await press(pane, '0')
  expect(await turnShown(pane)).toBe('live')
  expect((await rowButtons(pane)).map((b: any) => b.key)).toContain('src/new.ts')
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 2 of 3')
  await read($, 'src/newer.ts')
  await clock.advance(100)
  expect(await turnShown(pane)).toBe(`turn 2 of 3${MOVED}`)
  await press(pane, 'n') // the other way back to live
  expect(await turnShown(pane)).toBe('live')
  await press(pane, 'p')
  expect(await turnShown(pane)).toBe('turn 2 of 3')
})

// A reload puts a new copy of the module in place, which knows nothing of the press; `$.state` outlives it.
test('F13 NFR-R6 a hot reload while an earlier turn is shown keeps it, and the note starts afresh: it is there from the next change on', async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  on('tool.call', () => ({ ref: 0, result: readWhole.result, text: '' }) as any)
  const old = node('src/1.ts', 1)
  // What the old copy left, each key until the new one writes it.
  const values: Record<string, unknown> = { turn: 2, viewTurn: 1, timeline: { base: graphOf([old]), snapshots: [] }, graph: graphOf([old, node('src/2.ts', 2, { firstTurn: 2 })]) }
  seedState(on, values)
  on('state.set', (_$: any, e: any, next: any) => (delete values[e.key], next(e)))
  await start($)
  const pane = await mount($, 'terminal')
  expect(await turnShown(pane)).toBe('turn 1 of 2')
  await read($, 'src/new.ts')
  await clock.advance(100)
  expect(await turnShown(pane)).toBe(`turn 1 of 2${MOVED}`)
  expect((await rowButtons(pane)).map((b: any) => b.key)).toEqual(['src/1.ts'])
})
