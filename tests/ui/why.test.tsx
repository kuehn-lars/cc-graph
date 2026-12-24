import readWhole from '../../fixtures/tool-results/read-whole'
import { expect, mock, test } from 'claude-code/testing'
import type { FileNode, Graph } from '../../types'
import { replay } from '../events/kit'
import { mount, node, rowButtons, seedState, start, ui } from './kit'

const DRAWN = ['terminal', 'desktop'] as const
const HEADING = 'Side answer, not added to the conversation'

const graphOf = (nodes: FileNode[]): Graph =>
  ({ seq: Math.max(...nodes.map(n => n.touched)), files: Object.fromEntries(nodes.map(n => [n.path, n])), edges: [], decisions: [], compactions: [] })

/** The bottom hook of `$.model.fork`: every call waits until the test answers it, or makes it reject (a hook that throws leaves the call without an answer). */
function forks(on: any) {
  const calls: { prompt: string; answer: (result: unknown) => void; reject: (err: Error) => void }[] = []
  on('model.fork', (_$: any, e: any) => new Promise((resolve, reject) => calls.push({ prompt: e.prompt, answer: value => resolve({ value }), reject })))
  return calls
}
const said = (text: string) => ({ isAnswered: true, text, usage: {} })

/** The card's rows of text, top to bottom, without its keys; null where no card is drawn. */
async function card(pane: any): Promise<string[] | null> {
  const text = (el: any): string => (typeof el === 'string' ? el : el.children.map(text).join(''))
  const drawn = await pane.find({ key: 'card' })
  return drawn ? drawn.children.filter((c: any) => c.type === 'Text').map(text) : null
}

/** A pane over `src/a.ts` and `src/b.ts` with `src/a.ts` picked; `settle` lets everything under way run on, up to the forks the test has not answered. */
async function open($: any, on: any, surface: 'terminal' | 'desktop' = 'terminal', a: Partial<FileNode> = {}) {
  const clock = mock.clock(on)
  const calls = forks(on)
  ui(on)
  seedState(on, { graph: graphOf([node('src/a.ts', 2, a), node('src/b.ts', 1)]) })
  const why: unknown[] = [] // every value `why` took
  const held: (() => void)[] = [] // the writes of `why` waiting, in the order they were sent
  let holds = false
  on('state.set', async (_$: any, e: any, next: any) => {
    if (e.key === 'why' && holds) await new Promise<void>(resolve => held.push(resolve))
    const out = await next(e)
    if (e.key === 'why' && out.value.isSet) why.push(e.value)
    return out
  })
  await start($)
  const pane = await mount($, surface)
  await pane.press({ key: 'src/a.ts' })
  /** Presses w and runs on until its fork is out; `press` settles once the fork is answered. */
  const ask = async () => {
    const press: Promise<unknown> = pane.press({ key: 'card-w' })
    await clock.settle()
    return { press }
  }
  /** Holds every write of `why` until the returned function lets them land, those of `first` before the others. */
  const holdWrites = () => {
    holds = true
    return async (...first: number[]) => {
      holds = false
      for (const i of first) held[i]!()
      await clock.settle()
      for (const land of held) land()
      await clock.settle()
    }
  }
  return { pane, calls, ask, why, held, holdWrites, settle: () => clock.settle() }
}

for (const surface of DRAWN)
  test(`F11-AC3 one press of w makes exactly one fork, and its text shows under "${HEADING}" on ${surface}`, async ($, on) => {
    const { pane, calls, ask } = await open($, on, surface)
    const button = (await pane.findAll({ type: 'Button' })).find((b: any) => b.props.hotkey === 'w')
    expect(button.props.label).toBe('Ask why (1 model call)')
    expect(calls).toHaveLength(0)
    expect(button.key).toBe('card-w')
    const { press } = await ask()
    expect((await card(pane))!.slice(-2)).toEqual([HEADING, '  Waiting for the answer…'])
    calls[0]!.answer(said('To see how the limiter is configured.'))
    await press
    expect(calls).toHaveLength(1)
    expect((await card(pane))!.slice(-2)).toEqual([HEADING, '  To see how the limiter is configured.'])
  })

for (const [turns, when] of [[{ firstTurn: 3, lastTurn: 3 }, 'in turn 3'], [{ firstTurn: 1, lastTurn: 4 }, 'between turns 1 and 4']] as const)
  test(`F11-R3 the question names the file and says it was touched ${when}`, async ($, on) => {
    const o = await open($, on, 'terminal', turns)
    const { press } = await o.ask()
    expect(o.calls.map(c => c.prompt)).toEqual([
      `In one short paragraph, why did you read or change src/a.ts in this conversation? It was touched ${when}. Answer from what you remember; do not plan further work.`,
    ])
    o.calls[0]!.answer(said('Because.'))
    await press
  })

test('F11-R3 a file whose import was found in turn 1 and that Claude first opened in turn 3 was touched in turn 3', async ($, on) => {
  const calls = forks(on), clock = mock.clock(on)
  ui(on)
  on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
  const contents: Record<string, string> = { '/w/src/a.ts': "import { b } from './b'", '/w/src/b.ts': 'export const b = 1' }
  on('tool.call', (_$: any, e: any) => ({ ref: 0, text: '', result: { ...readWhole.result, file: { ...readWhole.result.file, filePath: e.file_path, content: contents[e.file_path]! } } }))
  const turn = (n: number) => $.turn.start({ text: '', turnId: `t${n}` })
  const read = (file_path: string) => $.tool.call({ tool: 'Read', file_path })
  await start($)
  await turn(1)
  await read('/w/src/a.ts')
  await turn(2)
  await turn(3)
  await read('/w/src/b.ts')
  await clock.settle()
  const pane = await mount($, 'terminal')
  await pane.press({ key: 'src/b.ts' })
  const press = pane.press({ key: 'card-w' })
  await clock.settle()
  expect(calls[0]!.prompt).toContain(' It was touched in turn 3. ')
  calls[0]!.answer(said('Because.'))
  await press
})

for (const [reason, words] of [
  [{ reason: 'api-error', status: 529, error: 'overloaded', usage: {} }, 'The request failed (HTTP 529).'],
  [{ reason: 'nothing-to-fork' }, 'Nothing to ask yet: the conversation has no answer so far.'],
  [{ reason: 'empty-reply', usage: {} }, 'The answer was empty.'],
  [{ reason: 'aborted', usage: {} }, 'The request was stopped.'],
  [{ reason: 'api-error', status: null, error: 'unknown', usage: {} }, 'The request failed (no response).'],
  [{ reason: 'a reason of a later Claude Code' }, 'The request failed.'],
] as const)
  for (const surface of DRAWN)
    test(`F11-AC7 a fork that answers ${reason.reason}${'status' in reason ? ` with status ${reason.status}` : ''} shows "${words}" on ${surface}`, async ($, on) => {
      const o = await open($, on, surface)
      const { press } = await o.ask()
      o.calls[0]!.answer({ isAnswered: false, ...reason })
      await press
      expect((await card(o.pane))!.slice(-2)).toEqual([HEADING, `  ${words}`])
    })

test('F11-AC7 an answer of nothing but spaces counts as empty', async ($, on) => {
  const o = await open($, on)
  const { press } = await o.ask()
  o.calls[0]!.answer(said(' \n'))
  await press
  expect((await card(o.pane))!.at(-1)).toBe('  The answer was empty.')
})

for (const surface of DRAWN)
  test(`F11-AC6 pressing w twice while the first answer is pending makes one call on ${surface}; once it is there, w asks again`, async ($, on) => {
    const o = await open($, on, surface)
    const { press } = await o.ask()
    const { press: second } = await o.ask()
    expect(o.calls).toHaveLength(1)
    await second
    o.calls[0]!.answer(said('First.'))
    await press
    expect((await card(o.pane))!.at(-1)).toBe('  First.')
    const { press: again } = await o.ask()
    expect(o.calls).toHaveLength(2)
    expect((await card(o.pane))!.at(-1)).toBe('  Waiting for the answer…')
    o.calls[1]!.answer(said('Second.'))
    await again
    expect((await card(o.pane))!.at(-1)).toBe('  Second.')
  })

test('F11-AC6 two presses before the first write of why has landed make one call', async ($, on) => {
  const o = await open($, on)
  const land = o.holdWrites()
  const { press } = await o.ask()
  const { press: second } = await o.ask()
  expect(o.why).toEqual([]) // nothing has landed yet
  await land()
  expect(o.calls).toHaveLength(1)
  await second
  o.calls[0]!.answer(said('Once.'))
  await press
  expect((await card(o.pane))!.at(-1)).toBe('  Once.')
})

const PENDING = { path: 'src/a.ts', pending: true, text: null, failure: null }
const LATE = 'The late answer.'

for (const surface of DRAWN)
  test(`F11-AC8 the selection moves to src/b.ts before the answer arrives: it is not shown, and why is cleared, on ${surface}`, async ($, on) => {
    const o = await open($, on, surface)
    const { press } = await o.ask()
    await o.pane.press({ key: 'src/b.ts' })
    expect(o.why).toEqual([PENDING, null])
    o.calls[0]!.answer(said(LATE))
    await press
    expect((await card(o.pane))![0]).toBe('src/b.ts')
    expect(await card(o.pane)).not.toContain(HEADING)
    await o.pane.press({ key: 'src/a.ts' })
    expect(await card(o.pane)).not.toContain(HEADING)
    expect(o.why.at(-1)).toBeNull()
  })

for (const surface of DRAWN)
  test(`F11-AC8 back on src/a.ts before the first answer, w asks again; the first answer is dropped, on ${surface}`, async ($, on) => {
    const o = await open($, on, surface)
    const presses = [(await o.ask()).press]
    for (const key of ['src/b.ts', 'src/a.ts']) await o.pane.press({ key })
    expect(await card(o.pane)).not.toContain(HEADING)
    presses.push((await o.ask()).press)
    expect(o.calls).toHaveLength(2)
    o.calls[0]!.answer(said(LATE))
    await presses[0]
    expect((await card(o.pane))!.at(-1)).toBe('  Waiting for the answer…')
    o.calls[1]!.answer(said('The second answer.'))
    await presses[1]
    expect((await card(o.pane))!.slice(-2)).toEqual([HEADING, '  The second answer.'])
  })

test('F11-AC8 the first answer comes after the second: the second stays', async ($, on) => {
  const o = await open($, on)
  const { press: first } = await o.ask()
  for (const key of ['src/b.ts', 'src/a.ts']) await o.pane.press({ key })
  const { press: second } = await o.ask()
  o.calls[1]!.answer(said('The second answer.'))
  await second
  o.calls[0]!.answer(said(LATE))
  await first
  expect((await card(o.pane))!.slice(-2)).toEqual([HEADING, '  The second answer.'])
})

for (const surface of DRAWN)
  test(`F11-AC8 x before the answer arrives drops it, and a file picked again can be asked about at once, on ${surface}`, async ($, on) => {
    const o = await open($, on, surface)
    const { press } = await o.ask()
    await o.pane.press({ key: 'card-x' })
    expect(o.why.at(-1)).toBeNull()
    await o.pane.press({ key: 'src/a.ts' })
    const { press: again } = await o.ask()
    o.calls[0]!.answer(said(LATE))
    await press
    expect((await card(o.pane))!.at(-1)).toBe('  Waiting for the answer…')
    o.calls[1]!.answer(said('The second answer.'))
    await again
    expect((await card(o.pane))!.at(-1)).toBe('  The second answer.')
  })

test('F11-AC8 an answer already there goes with its file, and stays when the same file is picked again', async ($, on) => {
  const o = await open($, on)
  const { press } = await o.ask()
  o.calls[0]!.answer(said('Because of the limiter.'))
  await press
  await o.pane.press({ key: 'src/a.ts' })
  expect((await card(o.pane))!.at(-1)).toBe('  Because of the limiter.')
  await o.pane.press({ key: 'src/b.ts' })
  expect(o.why.at(-1)).toBeNull()
})

test('F11-AC8 the selection moves before the first write of why has landed, and the clear lands first: why ends empty', async ($, on) => {
  const o = await open($, on)
  const land = o.holdWrites()
  const { press } = await o.ask()
  const move = o.pane.press({ key: 'src/b.ts' })
  await o.settle()
  expect(o.held).toHaveLength(2)
  await land(1)
  await Promise.all([press, move])
  expect(o.calls).toHaveLength(0) // nobody is left to read the answer, so the model is not asked
  expect(o.why.at(-1)).toBeNull()
  await o.pane.press({ key: 'src/a.ts' })
  expect(await card(o.pane)).not.toContain(HEADING)
})

test('F11-AC8 the selection moves while the answer is being written, and the clear lands first: the answer is dropped', async ($, on) => {
  const o = await open($, on)
  const { press } = await o.ask()
  const land = o.holdWrites()
  o.calls[0]!.answer(said(LATE))
  await o.settle()
  const move = o.pane.press({ key: 'src/b.ts' })
  await o.settle()
  expect(o.held).toHaveLength(2)
  await land(1)
  await Promise.all([press, move])
  expect(o.why).toEqual([PENDING, null, null])
})

test('F11-AC8 w on src/b.ts while the answer for src/a.ts is still being cleared: the clear leaves the new question alone', async ($, on) => {
  const o = await open($, on)
  const { press: first } = await o.ask()
  const land = o.holdWrites()
  const move = o.pane.press({ key: 'src/b.ts' })
  await o.settle()
  const { press: second } = await o.ask()
  expect(o.held).toHaveLength(2)
  await land(1)
  expect((await card(o.pane))!.slice(-2)).toEqual([HEADING, '  Waiting for the answer…'])
  o.calls[0]!.answer(said(LATE))
  o.calls[1]!.answer(said('Because of a.ts.'))
  await Promise.all([first, move, second])
  expect((await card(o.pane))!.slice(-2)).toEqual([HEADING, '  Because of a.ts.'])
})

for (const source of ['clear', 'resume', 'fork'] as const)
  test(`F11-R4 a reset (${source}) before the answer arrives empties why, and the answer does not bring it back`, async ($, on) => {
    on('classic.SessionStart', () => ({}))
    const o = await open($, on)
    const { press } = await o.ask()
    await $.classic.SessionStart({ source })
    expect(o.why.at(-1)).toBeNull()
    o.calls[0]!.answer(said(LATE))
    await press
    expect(o.why.at(-1)).toBeNull()
    await o.pane.press({ key: 'src/a.ts' })
    expect(await card(o.pane)).not.toContain(HEADING)
    const { press: again } = await o.ask() // the dropped answer does not keep w from asking
    expect(o.calls).toHaveLength(2)
    o.calls[1]!.answer(said('Fresh.'))
    await again
    expect((await card(o.pane))!.at(-1)).toBe('  Fresh.')
  })

test('F11-R4 a reset before the first write of why has landed, and the reset lands first: why ends empty and the model is not asked', async ($, on) => {
  on('classic.SessionStart', () => ({}))
  const o = await open($, on)
  const land = o.holdWrites()
  const { press } = await o.ask()
  const reset = $.classic.SessionStart({ source: 'clear' })
  await o.settle()
  expect(o.held).toHaveLength(2)
  await land(1)
  expect(o.calls).toHaveLength(0)
  await Promise.all([press, reset])
  expect(o.why.at(-1)).toBeNull()
})

for (const surface of DRAWN)
  test(`F11-R5 a fork that rejects says "The request failed.", and w asks again, on ${surface}`, async ($, on) => {
    const o = await open($, on, surface)
    const { press } = await o.ask()
    o.calls[0]!.reject(new Error('malformed request'))
    await press
    expect((await card(o.pane))!.slice(-2)).toEqual([HEADING, '  The request failed.'])
    const { press: again } = await o.ask()
    expect(o.calls).toHaveLength(2)
    o.calls[1]!.answer(said('Because.'))
    await again
    expect((await card(o.pane))!.at(-1)).toBe('  Because.')
  })

test('F11-R4 closing the pane keeps the answer: one that arrives meanwhile is there when it opens again', async ($, on) => {
  const o = await open($, on)
  const { press } = await o.ask()
  await o.pane.unmount()
  o.calls[0]!.answer(said('Because of the limiter.'))
  await press
  expect((await card(await mount($, 'terminal')))!.slice(-2)).toEqual([HEADING, '  Because of the limiter.'])
})

// A reload puts a new copy of the module in place, which knows nothing of the press; `$.state` outlives it.
for (const surface of DRAWN)
  test(`F11-R5 NFR-R6 a hot reload while an answer is pending: the card says "The request was stopped.", and w asks again, on ${surface}`, async ($, on) => {
    const calls = forks(on), clock = mock.clock(on)
    ui(on)
    let left: unknown = PENDING // what the old copy left, until the new one writes
    const values: Record<string, unknown> = { graph: graphOf([node('src/a.ts', 1)]), selected: 'src/a.ts' }
    on('state.get', async (_$: any, e: any, next: any) => (e.key in values ? { value: { value: values[e.key], version: 0 } } : e.key === 'why' && left ? { value: { value: left, version: 0 } } : next(e)))
    on('state.set', (_$: any, e: any, next: any) => (e.key === 'why' && (left = null), next(e)))
    await start($)
    const pane = await mount($, surface)
    expect((await card(pane))!.slice(-2)).toEqual([HEADING, '  The request was stopped.'])
    const press = pane.press({ key: 'card-w' })
    await clock.settle()
    expect(calls).toHaveLength(1)
    calls[0]!.answer(said('Because.'))
    await press
    expect((await card(pane))!.at(-1)).toBe('  Because.')
  })

test('F11-R4 a session.start while this copy waits for an answer leaves it: the answer shows', async ($, on) => {
  const o = await open($, on)
  const { press } = await o.ask()
  await start($)
  expect((await card(o.pane))!.at(-1)).toBe('  Waiting for the answer…')
  o.calls[0]!.answer(said('Because.'))
  await press
  expect((await card(o.pane))!.at(-1)).toBe('  Because.')
})

for (const [what, now] of [
  ['has settled it', { ...PENDING, pending: false, failure: 'The request was stopped.' }],
  ['has dropped it', null],
  ['asks about another file', { ...PENDING, path: 'src/b.ts' }],
] as const)
  test(`F11-R4 an answer that reaches the old copy of the module after the new one ${what} changes nothing`, async ($, on) => {
    const calls = forks(on), clock = mock.clock(on)
    ui(on)
    // The host's store of `why`, which both copies write: this copy through its hooks, the other one by hand.
    const store: { value: unknown; version: number } = { value: undefined, version: 0 }
    const graph = graphOf([node('src/a.ts', 1)])
    on('state.get', async (_$: any, e: any, next: any) => (e.key === 'why' ? { value: { ...store } } : e.key === 'graph' ? { value: { value: graph, version: 0 } } : next(e)))
    on('state.set', (_$: any, e: any, next: any) => {
      if (e.key !== 'why') return next(e)
      const isSet = e.ifVersion === undefined || e.ifVersion === store.version
      if (isSet) Object.assign(store, { value: e.value, version: store.version + 1 })
      return { value: { isSet, version: store.version } }
    })
    await start($)
    const pane = await mount($, 'terminal')
    await pane.press({ key: 'src/a.ts' })
    const press = pane.press({ key: 'card-w' })
    await clock.settle()
    expect(store.value).toEqual(PENDING)
    Object.assign(store, { value: now, version: store.version + 1 })
    calls[0]!.answer(said(LATE))
    await press
    expect(store.value).toEqual(now)
  })

for (const surface of DRAWN)
  test(`F11-AC4 a replay of the reference session, then every file picked in turn and the card closed, makes no model call on ${surface}`, async ($, on) => {
    const calls = forks(on)
    ui(on)
    await replay($, on, 9, true)
    const pane = await mount($, surface, 100)
    const files = (await rowButtons(pane)).map(b => b.key)
    expect(files.length).toBeGreaterThan(5)
    for (const key of files) {
      await pane.press({ key })
      expect((await card(pane))![0]).toBe(key)
    }
    expect(await pane.find({ key: 'card-w' })).toBeDefined()
    await pane.press({ key: 'card-x' })
    expect(calls).toHaveLength(0)
  })

for (const columns of [24, 40, 64])
  test(`F11-R4 in a pane ${columns} columns wide a long answer is whole over several rows, and the graph gives up as many`, async ($, on) => {
    const answer = 'The limiter reads its window from this file, so I changed the default there and left the route alone. 设计文档也提到了这个文件。'
    ui(on)
    const values: Record<string, unknown> = { view: 'graph', graph: graphOf([node('src/a.ts', 1)]), selected: 'src/a.ts' }
    seedState(on, values)
    await start($)
    const rows = async () => {
      const pane = await mount($, 'terminal', columns, 60)
      const drawn = [(await pane.find({ type: 'Raster' })).props.rows, await card(pane)] as const
      await pane.unmount()
      return drawn
    }
    const [before, without] = await rows()
    values.why = { path: 'src/a.ts', pending: false, text: answer, failure: null }
    const [after, withAnswer] = await rows()
    const added = withAnswer!.slice(without!.length)
    expect(added.join('').replace(/ /g, '')).toBe((HEADING + answer).replace(/ /g, ''))
    expect(before - after).toBe(added.length)
  })

// Two columns each on a terminal: an emoji, one made of a text character and the emoji selector, a flag of two letters, a keycap. The answer has 22 columns.
for (const [answer, rows] of [
  ['✅ The limiter is fixed ⚡ and 🚀 ships', ['✅ The limiter is', 'fixed ⚡ and 🚀 ships']],
  ['⚠️ The limiter is fixed', ['⚠️ The limiter is', 'fixed']],
  ['🇩🇪 The limiter is fine', ['🇩🇪 The limiter is fine']],
  ['1️⃣ The limiter is fine', ['1️⃣ The limiter is fine']],
] as const)
  test(`F11-R4 in a pane 24 columns wide the answer "${answer}" takes ${rows.length} rows, none wider than the pane`, async ($, on) => {
    ui(on)
    seedState(on, { graph: graphOf([node('src/a.ts', 1)]), selected: 'src/a.ts', why: { path: 'src/a.ts', pending: false, text: answer, failure: null } })
    await start($)
    const drawn = (await card(await mount($, 'terminal', 24)))!
    expect(drawn.slice(drawn.findIndex(r => r.startsWith('  ')))).toEqual(rows.map(r => `  ${r}`))
  })
