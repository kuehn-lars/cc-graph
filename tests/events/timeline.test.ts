import out from '../../fixtures/output/outputs'
import reference from '../../fixtures/sessions/reference'
import readWhole from '../../fixtures/tool-results/read-whole'
import { expect, mock, test } from 'claude-code/testing'
import type { Graph, Timeline } from '../../types'
import { ui } from '../ui/kit'
import { complete, engine, replayTurns, replayed, start, turn, written } from './kit'

// No recording holds a `turn.complete`: every end of a turn here is DERIVED from the type (`complete` in the kit).

const timeline = (): Timeline => written.timeline
const turns = () => timeline().snapshots.map(s => s.turn)

/** F13-AC1: the snapshots over the base give `live` exactly, the order of its files included, which `toEqual` doesn't see. */
function expectExact(live: Graph = written.graph) {
  const graph = replayed(timeline())
  expect(graph).toEqual(live)
  expect(Object.keys(graph.files)).toEqual(Object.keys(live.files))
}

test('F13-AC1 the reference session leaves a snapshot for each of its two turns, and replaying them gives the live graph, its compaction included', async ($, on) => {
  const clock = mock.clock(on)
  ui(on)
  await replayTurns($, on, () => clock.advance(50))
  expect(turns()).toEqual([1, 2])
  expect(written.graph.compactions).toHaveLength(1)
  expect(Object.keys(written.graph.files)).toContain('test/login.test.ts')
  expectExact()
})

const edit = reference.events.find(e => e.event === 'tool.call' && e.step === 8)!.result as any
/** The Edit of login.ts the reference session recorded, for the path `/w/src/auth/login.ts`. */
const EDITED = { ...edit.result, filePath: '/w/src/auth/login.ts' }
const editLogin = ($: any) => $.tool.call({ tool: 'Edit', file_path: '/w/src/auth/login.ts', old_string: 'a', new_string: 'b' })

/** The test's `git` beneath the mod: the root is /w, there is no HEAD, `status()` is what `git status` prints, and `git grep` finds the captured importers of login.ts. */
function git(on: any, status = () => '') {
  on('command.register', (_$: any, e: any) => ({ value: { command: e.name } }))
  on('process.run', (_$: any, e: any) => {
    const [, sub, arg] = e.argv
    const [exitCode, stdout] = arg === 'HEAD' ? [128, ''] : sub === 'rev-parse' ? [0, '/w\n'] : sub === 'grep' ? [0, out['git-grep-importers-login'].stdout] : [0, status()]
    return { value: { exitCode, stdout, stderr: '' } }
  })
}
const inTurn = (n: number) => timeline().snapshots.find(s => s.turn === n)!.diff

test('F13 a blind spot git finds just after an Edit\'s turn has ended is in that turn\'s snapshot', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, { tool: 'Edit', tool_use_id: 'x', input: {}, result: EDITED })
  git(on)
  await start($); await clock.advance(50)
  await turn($); await clock.advance(50)
  await editLogin($)
  await complete($) // the search for importers is still queued
  await clock.advance(100)
  expect(turns()).toEqual([1])
  expect(inTurn(1).files['src/api/users.ts']).toMatchObject({ state: 'ghost' })
  expect(inTurn(1).edgesAdded).toContainEqual(expect.objectContaining({ from: 'src/api/users.ts', blind: true }))
  expectExact()
})

test('F13 a blind spot of a shell command, whose search is queued only once git status has shown the change, is in that turn\'s snapshot too', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, { tool: 'Bash', tool_use_id: 'x', input: {}, result: { stdout: '', stderr: '', interrupted: false } })
  let status = ''
  git(on, () => status)
  await start($); await clock.advance(50)
  await turn($); await clock.advance(50)
  status = ' M src/auth/login.ts\0'
  await $.tool.call({ tool: 'Bash', command: "sed -i '' 's/verify/verifyUser/' src/auth/login.ts" })
  await complete($)
  await clock.advance(100)
  expect(turns()).toEqual([1])
  expect(inTurn(1).files['src/auth/login.ts']).toMatchObject({ change: 'edited' })
  expect(inTurn(1).files['src/api/users.ts']).toMatchObject({ state: 'ghost' })
  expectExact()
})

/** A session in /w whose every `tool.call` is answered with the recorded Read of login.ts, whatever path it names (DERIVED); `read` reads `src/<name>`. */
async function reads($: any, on: any) {
  const clock = mock.clock(on)
  engine(on, readWhole)
  on('command.register', (_$: any, e: any) => ({ value: { command: e.name } }))
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '' } }) as any) // no repository
  on('classic.SessionStart', () => ({}))
  await start($)
  return { clock, read: (name: string, over: object = {}) => $.tool.call({ tool: 'Read', file_path: `/w/src/${name}`, ...over }) }
}

test('F13 a snapshot still queued when the next turn starts belongs to the turn that ended, at the time it ended', async ($, on) => {
  const { clock, read } = await reads($, on)
  await turn($)
  await read('a.ts')
  await clock.advance(1000)
  const ended = clock.now()
  await complete($)
  await turn($, 't2')
  await clock.advance(1000)
  expect(timeline().snapshots.map(s => [s.turn, s.at])).toEqual([[1, ended]])
})

test('F13 a subagent\'s turn.complete takes no snapshot; what it read is in the main loop\'s next', async ($, on) => {
  const { clock, read } = await reads($, on)
  await turn($)
  await complete($); await clock.advance(100)
  await read('b.ts', { agentId: 'a1' })
  await complete($, { agentId: 'a1' }); await clock.advance(100)
  expect(turns()).toEqual([1])
  await turn($, 't2')
  await complete($); await clock.advance(100)
  expect(turns()).toEqual([1, 2])
  expect(inTurn(2).files['src/b.ts']).toMatchObject({ agents: ['a1'], mainLoop: false })
  expectExact()
})

for (const reason of ['answer', 'aborted', 'error'] as const)
  test(`F13 a turn that changed nothing leaves a snapshot too, ended by ${reason}`, async ($, on) => {
    const { clock, read } = await reads($, on)
    await turn($)
    await read('a.ts')
    await complete($); await clock.advance(100)
    await turn($, 't2')
    await complete($, { reason }); await clock.advance(100)
    expect(turns()).toEqual([1, 2])
    expect(inTurn(2)).toEqual({ seq: 1, files: {}, moved: [], edgesAdded: [], edgesRemoved: [], decisionsAdded: [], compactionsAdded: [] })
  })

test('F13-AC1 files evicted at the cap, one of them read again in the same turn, replay in the live graph\'s order, and so do their edges', { options: { maxNodes: 20 } }, async ($, on) => {
  const { clock, read } = await reads($, on)
  const last = Array.from({ length: 15 }, (_, i) => `f${String(i + 4).padStart(2, '0')}.ts`)
  // Every file read imports password.ts and sessions.ts. The third turn's first read evicts f01, and reading that again evicts f02.
  for (const [id, files] of [['t1', ['f01.ts', 'f02.ts', 'f03.ts']], ['t2', ['password.ts', 'sessions.ts', ...last]], ['t3', ['new.ts', 'f01.ts']]] as const) {
    await turn($, id)
    for (const f of files) await read(f)
    await complete($); await clock.advance(100)
    expectExact()
  }
  expect(inTurn(3).files).toMatchObject({ 'src/f01.ts': { firstTurn: 3 }, 'src/f02.ts': null })
  expect(Object.keys(written.graph.files).at(-1)).toBe('src/f01.ts')
  expect(written.graph.edges.at(-1).from).toBe('src/f01.ts')
  expect(Object.keys(inTurn(3).files)).toHaveLength(3) // the others kept their place, so the snapshot doesn't hold them
})

test('F13-AC2 after 60 turns the newest 50 snapshots remain, and replaying them over the base, the graph as of turn 10, gives the live graph', { options: { maxNodes: 20 }, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, read } = await reads($, on)
  let tenth!: Graph
  for (let n = 1; n <= 60; n++) {
    await turn($, `t${n}`)
    // From turn 7 on a read evicts files, and one of turn 1 comes back, so what is folded away holds files that moved.
    for (const f of [`${n}-a.ts`, `${n}-b.ts`, n % 3 ? `${n}-c.ts` : '1-a.ts']) await read(f)
    await complete($); await clock.advance(100)
    if (n === 10) tenth = structuredClone(written.graph)
    expect(turns()).toHaveLength(Math.min(n, 50))
    expectExact()
  }
  expect(turns()).toEqual(Array.from({ length: 50 }, (_, i) => i + 11))
  expect(timeline().base).toEqual(tenth)
  expect(Object.keys(timeline().base.files)).toEqual(Object.keys(tenth.files))
})

test('F13-AC1 an edge that turns blind, is no longer, and turns blind again replays in its place among the edges', async ($, on) => {
  const clock = mock.clock(on)
  let status = ''
  const answer: any = engine(on, { tool: 'Edit', tool_use_id: 'x', input: {}, result: EDITED })
  git(on, () => status)
  await start($); await clock.advance(50)
  const users = () => written.graph.edges.findIndex((e: any) => e.from === 'src/api/users.ts')
  const blind: boolean[] = [], places: number[] = []
  const inATurn = async (id: string, work: () => Promise<unknown>) => {
    await turn($, id); await clock.advance(50)
    await work(); await clock.advance(100)
    await complete($); await clock.advance(100)
    expectExact()
    places.push(users())
    blind.push(written.graph.edges[users()].blind)
  }
  await inATurn('t1', async () => {
    status = ' M src/auth/login.ts\0'
    await editLogin($); await clock.advance(100)
    answer.result = readWhole.result
    await $.tool.call({ tool: 'Read', file_path: '/w/src/b.ts' }) // newer edges, after it
  })
  await inATurn('t2', () => {
    status = ''
    answer.result = { stdout: '', stderr: '', interrupted: false }
    return $.tool.call({ tool: 'Bash', command: 'git checkout -- src/auth/login.ts' })
  })
  await inATurn('t3', () => {
    status = ' M src/auth/login.ts\0'
    answer.result = EDITED
    return editLogin($)
  })
  expect(blind).toEqual([true, false, true])
  expect(new Set(places).size).toBe(1)
  expect(places[0]).toBeLessThan(written.graph.edges.length - 1)
  expect(inTurn(3).edgesRemoved).toEqual([])
})

for (const source of ['clear', 'resume', 'fork'] as const)
  test(`F13 source ${source} empties the timeline, and a snapshot still queued does not bring the old one back`, async ($, on) => {
    const { clock, read } = await reads($, on)
    await turn($)
    await read('a.ts')
    await complete($); await clock.advance(100)
    await turn($, 't2')
    await complete($)
    await $.classic.SessionStart({ source })
    await clock.advance(100)
    expect(timeline()).toEqual({ base: { seq: 0, files: {}, edges: [], decisions: [], compactions: [] }, snapshots: [] })
    // The new conversation counts from turn 1.
    await turn($, 't3')
    await read('b.ts')
    await complete($); await clock.advance(100)
    expect(turns()).toEqual([1])
    expect(Object.keys(inTurn(1).files)).toContain('src/b.ts')
    expectExact()
  })

test('F13 the end of a turn a reset cut off is no turn of the new conversation', async ($, on) => {
  const { clock, read } = await reads($, on)
  await turn($)
  await read('a.ts')
  await $.classic.SessionStart({ source: 'clear' })
  await complete($, { reason: 'aborted' }); await clock.advance(100)
  expect(timeline().snapshots).toEqual([])
})
