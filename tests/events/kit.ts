// Shared setup for event tests: the session runs in /w, tool calls answer with a recorded fixture.
import type { On } from 'claude-code'
import out from '../../fixtures/output/outputs'
import reference from '../../fixtures/sessions/reference'
import type { FileNode, Graph, Timeline } from '../../types'

export type Fixture = { tool: string; tool_use_id: string; input: any; result: any }

/** The test's bottom hooks: cwd `/w`, turns echo their id, and each `tool.call` answers with `fixture.result`. A `turn.complete` is answered once `beforeEnd` is through. */
export function engine(on: On, fixture: Fixture, beforeEnd: () => Promise<unknown> = async () => {}) {
  const answer = { ref: 0, result: fixture.result, text: '' }
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', async () => (await beforeEnd(), ended))
  on('tool.call', (_$, e) => (toolIds.push(e.tool_use_id), answer))
  observe(on)
  return answer
}

/** What a Bash command that prints nothing gives. DERIVED from the type. */
export const SILENT = { stdout: '', stderr: '', interrupted: false }

/** Beneath the mod: its command registers. */
export const commands = (on: On) => on('command.register', (_$, e) => ({ value: { command: e.name } }))

/** Records every `state.set` (see `written`, `writes`) and forgets what an earlier test recorded. */
export function observe(on: On) {
  for (const k of Object.keys(written)) delete written[k]
  writes.length = toolIds.length = 0
  on('state.set', (_$, e, next) => ((written[e.key] = e.value), writes.push(e.key), next(e)))
}

// The test `$` has no `state` noun: what the plugin wrote is read through a hook on `state.set`.
export const written: Record<string, any> = {}
/** The key of every `state.set`, in order, and the `tool_use_id` of every `tool.call` that reached the bottom. */
export const writes: string[] = []
export const toolIds: string[] = []
export const graphOf = async (): Promise<Graph | undefined> => written.graph
export const nodeOf = async (path: string): Promise<FileNode | undefined> => (await graphOf())?.files[path]
export const start = ($: any) => $.session.start({ cwd: '/w', surface: null, isInteractive: false })
export const turn = ($: any, id = 't1') => $.turn.start({ text: '', turnId: id })

/** What the engine answers a `turn.complete` with, beneath the mod. */
const ended = { text: 'done' }
/** The end of a turn. DERIVED from the type: no recording holds a `turn.complete`. */
export const complete = ($: any, over: { reason?: 'answer' | 'aborted' | 'error'; agentId?: string } = {}) =>
  $.turn.complete({ turnId: 't1', answer: 'done', durationMs: 1000, reason: 'answer', isAborted: over.reason === 'aborted', ...over })

/** The graph after the last snapshot: each diff applied to the base in turn, as `GraphDiff` describes it. Written apart from the code under test. */
export function replayed({ base, snapshots }: Timeline): Graph {
  let { seq, files, edges, decisions, compactions } = structuredClone(base)
  for (const { diff } of snapshots) {
    seq = diff.seq
    for (const [path, node] of Object.entries(diff.files)) {
      if (!node || diff.moved.includes(path)) delete files[path]
      if (node) files[path] = node
    }
    const same = (a: Graph['edges'][number]) => (b: Graph['edges'][number]) => a.from === b.from && a.to === b.to && a.kind === b.kind
    for (const e of diff.edgesRemoved) edges = edges.filter(x => !same(e)(x))
    for (const e of diff.edgesAdded) edges = edges.some(same(e)) ? edges.map(x => (same(e)(x) ? e : x)) : [...edges, e]
    decisions = [...decisions, ...diff.decisionsAdded]
    compactions = [...compactions, ...diff.compactionsAdded]
  }
  return { seq, files, edges, decisions, compactions }
}

/** Seeds the graph: a `state.get` hook beneath the mod answers the first read of `graph` with `graph` at version 0, then passes on. The answer is `{ value: StateRead }`, as the kit's own `next(e)` returns it. */
export function seedGraph(on: On, graph: Graph) {
  let seeded = false
  on('state.get', async (_$, e: any, next) => {
    if (e.key !== 'graph' || seeded) return next(e)
    seeded = true
    return { value: { value: graph, version: 0 } } as any
  })
}

/** The bottom hooks a recording is replayed over: cwd and turn ids echo, commands register, and each `tool.call` answers with the result last passed to the returned function, nothing left over from the one before. */
export function beneath(on: On) {
  let result: any
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  commands(on)
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ended)
  on('tool.call', () => result)
  return (recorded: any) => void (result = recorded)
}

/** Replays every row of a recording made with a probe that logs `session.start`, `turn.start` and `tool.call` (wide.ts, many-changes.ts), each answered beneath the mod as recorded. A row `turn.complete` a test puts in ends the turn (see `complete`), and `settle` drains the queue after it. */
export async function replayAll($: any, on: On, recording: { events: readonly { event: string; input?: any; result?: any }[] }, settle: () => Promise<unknown> = async () => {}) {
  const answer = beneath(on)
  observe(on)
  for (const row of recording.events) {
    if (row.event === 'session.start') await $.session.start(row.input)
    else if (row.event === 'turn.start') await $.turn.start(row.input)
    else if (row.event === 'turn.complete') await complete($), await settle()
    else (answer(row.result), await $.tool.call(row.input))
  }
}

/**
 * Replays steps 1 to `upToStep` of the reference session (first process): the session starts in the recorded cwd, the
 * turn starts, and each recorded `tool.call` is sent with its recorded input and answered, beneath the mod, with its
 * recorded result. The test registers its own `session.start` bottom hook (the engine's, or `ui(on)`).
 * With `reattached`, it goes on through process 2 (`session.start`, `session.compact` answered with its recorded result,
 * the summarizer's attachments) and process 3 up to its last `prompt.attachment` of type `file`, each row sent with its
 * recorded input and answered, beneath the mod, as recorded (an attachment with the text it carries).
 */
export async function replay($: any, on: On, upToStep: number, reattached = false) {
  const raise = player($, on)
  await $.session.start({ ...(reference.events[0]!.input as any) })
  await turn($)
  for (const c of reference.events) if (c.event === 'tool.call' && c.process === 1 && c.step! <= upToStep) await raise(c)
  if (!reattached) return
  const rows = reference.events
  const last = rows.findLastIndex(r => r.process === 3 && r.event === 'prompt.attachment' && (r.input as any).type === 'file')
  for (const r of rows.slice(0, last + 1).filter(r => r.process > 1)) await raise(r)
}

/** Replays the whole reference session, both turns completed (see `complete`). `settle` runs after every row, to drain the queue. */
export async function replayTurns($: any, on: On, settle: () => Promise<unknown> = async () => {}) {
  const raise = player($, on)
  for (const [i, r] of reference.events.entries()) {
    await raise(r)
    await settle()
    const next = reference.events[i + 1]
    if (r.event === 'tool.call' && (!next || next.process !== r.process)) await complete($), await settle() // the last call of a turn
  }
}

/** The reference session's bottom hooks, and what raises one of its rows with its recorded input, answered beneath the mod as recorded. */
function player($: any, on: On) {
  const answer = { ref: 0, result: null as any, text: '' }
  const attachment = { text: '' }
  let compacted: any
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ended)
  on('tool.call', () => answer)
  on('session.compact', () => compacted)
  on('prompt.attachment', () => attachment)
  observe(on)
  return async (r: { event: string; input: any; result: any }) => {
    const input = r.input
    if (r.event === 'session.start') await $.session.start({ ...input })
    else if (r.event === 'turn.start') await $.turn.start(input)
    else if (r.event === 'session.compact') (compacted = r.result), await $.session.compact(input)
    else if (r.event === 'prompt.attachment') (attachment.text = input.text), await $.prompt.attachment(input)
    else if (r.event === 'tool.call') {
      for (const k of Object.keys(answer)) delete (answer as any)[k] // nothing left over from the call before (an earlier isReadOnly)
      Object.assign(answer, r.result)
      await $.tool.call(input)
    }
  }
}

/** The test's `git` beneath the mod: the root is /w, there is no HEAD, `status()` is what `git status` prints, and `git grep` finds the captured importers of login.ts. `git ls-files` lists nothing, so imports are guessed. */
export function git(on: any, status = () => '') {
  commands(on)
  on('process.run', (_$: any, e: any) => {
    const [, sub, arg] = e.argv
    const [exitCode, stdout] = arg === 'HEAD' ? [128, ''] : sub === 'rev-parse' ? [0, '/w\n'] : sub === 'grep' ? [0, out['git-grep-importers-login'].stdout] : sub === 'status' ? [0, status()] : [0, '']
    return { value: { exitCode, stdout, stderr: '' } }
  })
}
