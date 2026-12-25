import out from '../../fixtures/output/outputs'
import reference from '../../fixtures/sessions/reference'
import readWhole from '../../fixtures/tool-results/read-whole'
import { expect, mock, test } from 'claude-code/testing'
import type { Graph, Timeline } from '../../types'
import { ui } from '../ui/kit'
import { commands, complete, engine, replayed, replayTurns, SILENT, start, turn, written } from './kit'

// No recording holds a `turn.complete`: every end of a turn here is DERIVED from the type (`complete` in the kit).

const timeline = (): Timeline => written.timeline
const turns = () => timeline().snapshots.map(s => s.turn)
/** The graph as of the end of `turn`, what `p` shows. */
const asOf = (turn: number) => replayed({ ...timeline(), snapshots: timeline().snapshots.filter(s => s.turn <= turn) })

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
  commands(on)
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
  engine(on, { tool: 'Bash', tool_use_id: 'x', input: {}, result: SILENT })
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

const LOGIN_CHANGED = ' M src/auth/login.ts\0'

/** Turn 1 has run a `sed -i` on login.ts and ended, and the mocked clock stands still, so `git` has not been asked yet. `git status` shows the change from then on, or what `next` holds; `answer` is what the tools give next. */
async function endedBeforeGit($: any, on: any) {
  const clock = mock.clock(on)
  const answer: any = engine(on, { tool: 'Bash', tool_use_id: 'x', input: {}, result: SILENT })
  let status = ''
  const next: string[] = [] // what the next calls of `git status` print, one each
  git(on, () => (status = next.shift() ?? status))
  await start($); await clock.advance(50)
  await turn($); await clock.advance(50)
  answer.result = readWhole.result
  await $.tool.call({ tool: 'Read', file_path: '/w/src/a.ts' })
  status = LOGIN_CHANGED
  answer.result = SILENT
  await $.tool.call({ tool: 'Bash', command: "sed -i '' 's/verify/verifyUser/' src/auth/login.ts" })
  await complete($)
  answer.result = readWhole.result
  return { clock, answer, next }
}
/** Turn 1 holds what `git` found for it, by its own number, and nothing that came after it. */
function expectFirstTurnAlone() {
  expect(asOf(1).files['src/auth/login.ts']).toMatchObject({ change: 'edited', firstTurn: 1, lastTurn: 1 })
  expect(asOf(1).files['src/api/users.ts']).toMatchObject({ state: 'ghost' })
  expect(asOf(1).files['src/a.ts']).toMatchObject({ state: 'read' })
  expect(asOf(1).files['src/b.ts']).toBeUndefined()
}

test('F13 what the next turn reads before git has answered for a command is not in the turn that ended, and the command\'s change is', async ($, on) => {
  const { clock } = await endedBeforeGit($, on)
  await turn($, 't2')
  await $.tool.call({ tool: 'Read', file_path: '/w/src/b.ts' })
  await clock.advance(100)
  expectFirstTurnAlone()
  await complete($); await clock.advance(100)
  expect(turns()).toEqual([1, 2])
  expect(asOf(2).files['src/b.ts']).toMatchObject({ firstTurn: 2 })
  expectExact()
})

test('F13 a file the next prompt mentions before the queue has run is not in the turn that ended', async ($, on) => {
  on('prompt.mention', () => ({ type: 'file' })) // DERIVED: no recording, the type
  const { clock } = await endedBeforeGit($, on)
  await $.prompt.mention({ mention: 'src/b.ts', path: '/w/src/b.ts' })
  await turn($, 't2'); await clock.advance(100)
  expectFirstTurnAlone()
  await complete($); await clock.advance(100)
  expect(Object.keys(asOf(2).files)).toContain('src/b.ts')
  expectExact()
})

test('F13 a compaction before the queue has run hollows the files in the next turn, not in the one that ended', async ($, on) => {
  const compaction = reference.events.find(e => e.event === 'session.compact')!
  on('session.compact', () => compaction.result as any)
  const { clock } = await endedBeforeGit($, on)
  await $.session.compact(compaction.input as any)
  await clock.advance(100)
  expectFirstTurnAlone()
  await turn($, 't2')
  await complete($); await clock.advance(100)
  expect(asOf(2).files['src/a.ts']).toMatchObject({ state: 'compacted' })
  expectExact()
  await turn($, 't3')
  await complete($); await clock.advance(100)
  expectExact() // the compaction is in turn 2's snapshot, and not again in turn 3's
})

test('F13 while the git work of a turn waits, the next turn ends too: both hold the change, each by its own number, and what the second turn\'s own command did is in the second alone', async ($, on) => {
  const { clock, answer, next } = await endedBeforeGit($, on)
  await turn($, 't2')
  await $.tool.call({ tool: 'Read', file_path: '/w/src/b.ts' })
  // `git status` for turn 1's command, at the start of turn 2, and for turn 2's command.
  next.push(LOGIN_CHANGED, LOGIN_CHANGED, `${LOGIN_CHANGED} M src/c.ts\0`)
  answer.result = SILENT
  await $.tool.call({ tool: 'Bash', command: "sed -i '' 's/a/b/' src/c.ts" })
  await complete($)
  expect(turns()).toEqual([1, 2])
  await clock.advance(100)
  expect(turns()).toEqual([1, 2])
  expectFirstTurnAlone()
  expect(asOf(1).files['src/c.ts']).toBeUndefined()
  expect(asOf(2).files['src/auth/login.ts']).toMatchObject({ change: 'edited', firstTurn: 2, lastTurn: 2 })
  expect(asOf(2).files['src/c.ts']).toMatchObject({ change: 'edited', firstTurn: 2 })
  expectExact()
})

test('F13 a turn whose end a hook beneath holds up has its own number, time and files, though the next turn has started and git has answered meanwhile', async ($, on) => {
  const clock = mock.clock(on)
  let release = () => {}
  const held = new Promise<void>(done => { release = done })
  const answer: any = engine(on, { tool: 'Bash', tool_use_id: 'x', input: {}, result: SILENT }, () => held)
  let status = ''
  git(on, () => status)
  await start($); await clock.advance(50)
  await turn($); await clock.advance(50)
  status = LOGIN_CHANGED
  await $.tool.call({ tool: 'Bash', command: "sed -i '' 's/verify/verifyUser/' src/auth/login.ts" })
  const at = clock.now()
  const end = complete($)
  await turn($, 't2')
  answer.result = readWhole.result
  await $.tool.call({ tool: 'Read', file_path: '/w/src/b.ts' })
  await clock.advance(1000)
  expect(written.timeline).toBeUndefined() // nothing is written before the hooks beneath are through
  release()
  await end
  expect(timeline().snapshots.map(s => [s.turn, s.at])).toEqual([[1, at]])
  expect(asOf(1).files['src/auth/login.ts']).toMatchObject({ change: 'edited', lastTurn: 1 })
  expect(asOf(1).files['src/b.ts']).toBeUndefined()
})

for (const source of ['clear', 'resume', 'fork'] as const)
  test(`F13 git work still queued at source ${source} changes nothing in the new conversation, neither its graph nor its first turn`, async ($, on) => {
    on('classic.SessionStart', () => ({}))
    const { clock } = await endedBeforeGit($, on)
    await $.classic.SessionStart({ source })
    await turn($, 't2')
    await $.tool.call({ tool: 'Read', file_path: '/w/src/b.ts' })
    await complete($)
    await clock.advance(100)
    expect(turns()).toEqual([1])
    expect(Object.keys(written.graph.files)).toContain('src/b.ts')
    expect(Object.keys(written.graph.files)).not.toContain('src/auth/login.ts')
    expectExact()
  })

const pause = (ms: number) => new Promise(done => (globalThis as any).setTimeout(done, ms)) // real time: the mocked clock doesn't wait for a job that is held up

// The change lands while the turn's end reads the graph, or the turn ends right after the change was written. Each side is held up for the other, but not for long: they may wait for each other.
for (const [held, wrong] of [['graph', 'missed'], ['notes', 'counted twice']] as const)
  test(`F13 a change git finds at the very moment the turn ends is in its snapshot once, and not ${wrong}`, async ($, on) => {
    const clock = mock.clock(on)
    engine(on, { tool: 'Bash', tool_use_id: 'x', input: {}, result: SILENT })
    let armed = false, end: Promise<unknown> | undefined, drained: Promise<unknown> | undefined
    on('state.get', async (_$, e, next) => {
      const out = await next(e)
      if (!armed || e.key !== held) return out
      armed = false
      // `graph`: read by the end of the turn, before the change. `notes`: read by the job, after the change.
      if (held === 'graph') drained = clock.advance(100)
      else end = complete($)
      await pause(30)
      return out
    })
    let status = ''
    git(on, () => status)
    await start($); await clock.advance(50)
    await turn($); await clock.advance(50)
    status = LOGIN_CHANGED
    await $.tool.call({ tool: 'Bash', command: 'npm run fix' }) // it doesn't name the file, so the same change counted again touches it again
    armed = true
    if (held === 'graph') end = complete($)
    else drained = clock.advance(100)
    await pause(100)
    await end; await drained
    expect(armed).toBe(false)
    expect(Object.keys(written.graph.files)).toContain('src/auth/login.ts')
    expect(asOf(1)).toEqual(written.graph)
  })

test('F13 a change git finds while the snapshot is being written is in it too', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, { tool: 'Bash', tool_use_id: 'x', input: {}, result: SILENT })
  let armed = false, drained: Promise<unknown> | undefined
  on('state.set', { key: 'timeline' }, async (_$, e, next) => {
    if (armed) {
      armed = false
      drained = clock.advance(100) // the job finds the change while the write is on its way
      await pause(30)
    }
    return next(e)
  })
  let status = ''
  git(on, () => status)
  await start($); await clock.advance(50)
  await turn($); await clock.advance(50)
  status = LOGIN_CHANGED
  await $.tool.call({ tool: 'Bash', command: 'npm run fix' })
  armed = true
  await complete($)
  await pause(100)
  await drained
  expect(armed).toBe(false)
  expect(Object.keys(written.graph.files)).toContain('src/auth/login.ts')
  expect(asOf(1)).toEqual(written.graph)
})

test('F13 a change that is landing while /clear runs is not in the new conversation\'s graph', async ($, on) => {
  on('classic.SessionStart', () => ({}))
  let armed = false, cleared: Promise<unknown> | undefined
  on('state.get', async (_$, e, next) => {
    const out = await next(e)
    if (!armed || e.key !== 'turn') return out
    armed = false // the job has read the turn number, and is about to write the graph
    cleared = $.classic.SessionStart({ source: 'clear' })
    await pause(30)
    return out
  })
  const { clock } = await endedBeforeGit($, on)
  armed = true
  await clock.advance(100)
  await pause(100)
  await cleared
  expect(armed).toBe(false)
  expect(written.graph.files).toEqual({})
  expect(timeline().snapshots).toEqual([])
})

test('F13 a command from before /clear doesn\'t keep git from searching for the importers of the same file afterwards', async ($, on) => {
  on('classic.SessionStart', () => ({}))
  const { clock, answer } = await endedBeforeGit($, on)
  await $.classic.SessionStart({ source: 'clear' })
  await turn($, 't2'); await clock.advance(100)
  answer.result = EDITED
  await editLogin($); await clock.advance(100)
  expect(written.graph.files['src/api/users.ts']).toMatchObject({ state: 'ghost' })
})

/** A session in /w whose every `tool.call` is answered with the recorded Read of login.ts, whatever path it names (DERIVED); `read` reads `src/<name>`. */
async function reads($: any, on: any) {
  const clock = mock.clock(on)
  engine(on, readWhole)
  commands(on)
  on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: '' } }) as any) // no repository
  on('classic.SessionStart', () => ({}))
  await start($)
  return { clock, read: (name: string, over: object = {}) => $.tool.call({ tool: 'Read', file_path: `/w/src/${name}`, ...over }) }
}

test('F13 a turn\'s snapshot is there as soon as the turn has ended, with the time it did', async ($, on) => {
  const { clock, read } = await reads($, on)
  await turn($)
  await read('a.ts')
  await clock.advance(1000)
  await complete($)
  expect(timeline().snapshots.map(s => [s.turn, s.at])).toEqual([[1, clock.now()]])
  expect(asOf(1)).toEqual(written.graph)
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
    answer.result = SILENT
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
  test(`F13 source ${source} empties the timeline, also of a turn that has only just ended`, async ($, on) => {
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
