// Pure: the timeline (F13). A snapshot holds what a turn changed in the graph; replayed over the base, they give the graph as of any turn.
import type { Edge, Graph, GraphDiff, Timeline } from '../../types'
import { edgeKey } from '../layout'
import { emptyGraph } from '.'

export const emptyTimeline: Timeline = { base: emptyGraph, snapshots: [] }

const byKey = (edges: Edge[]) => new Map(edges.map(e => [edgeKey(e), e]))

/**
 * From `before` to `after`: the keys to take out, then the entries to put in. A graph's entries are only ever changed in place, taken out, or put in at the end. So `after` starts with what was kept, in its old order,
 * and from the first entry that breaks that order on, all were put in at the end: one of them that `before` has too was taken out in between (`moved`).
 * ponytail: a file named like an array index (`2024`) comes first in any object, so the turn that adds one stores every node once.
 */
function changes<T>(before: Map<string, T>, after: Map<string, T>) {
  const at = new Map([...before.keys()].map((k, i) => [k, i]))
  const put: [string, T][] = [], moved: string[] = []
  let last = -1, isKept = true
  for (const [k, v] of after) {
    const i = at.get(k)
    isKept &&= i !== undefined && i > last
    if (isKept) last = i!
    else if (i !== undefined) moved.push(k)
    if (!isKept || JSON.stringify(before.get(k)) !== JSON.stringify(v)) put.push([k, v])
  }
  return { gone: [...before.keys()].filter(k => !after.has(k)), moved, put }
}

function diffOf(before: Graph, after: Graph): GraphDiff {
  const old = byKey(before.edges)
  const files = changes(new Map(Object.entries(before.files)), new Map(Object.entries(after.files))), edges = changes(old, byKey(after.edges))
  return {
    seq: after.seq,
    files: Object.fromEntries([...files.gone.map(path => [path, null] as const), ...files.put]), moved: files.moved,
    edgesAdded: edges.put.map(([, e]) => e), edgesRemoved: [...edges.gone, ...edges.moved].map(k => old.get(k)!),
    decisionsAdded: after.decisions.slice(before.decisions.length), compactionsAdded: after.compactions.slice(before.compactions.length),
  }
}

/** `g` with `d` applied, in the order `GraphDiff` gives: an entry put in again keeps its place, in an object as in a Map. */
function applied(g: Graph, d: GraphDiff): Graph {
  const files = { ...g.files }, edges = byKey(g.edges)
  for (const path of d.moved) delete files[path]
  for (const [path, node] of Object.entries(d.files)) if (node) files[path] = node; else delete files[path]
  for (const e of d.edgesRemoved) edges.delete(edgeKey(e))
  for (const e of d.edgesAdded) edges.set(edgeKey(e), e)
  return { seq: d.seq, files, edges: [...edges.values()], decisions: [...g.decisions, ...d.decisionsAdded], compactions: [...g.compactions, ...d.compactionsAdded] }
}

/** The graph as of the end of `turn`; without one, after the newest snapshot. */
export const graphAt = (t: Timeline, turn = Infinity): Graph => t.snapshots.filter(s => s.turn <= turn).reduce((g, s) => applied(g, s.diff), t.base)

const KEPT = 50

/** What a turn left when it ended. */
export type Ended = { turn: number; at: number; graph: Graph }

/**
 * The timeline with `ended`, in place of the snapshot its turn has already. The turns after it keep the graphs they left, so their diffs are taken anew.
 * What is older than the newest 50 is folded into the base, oldest first, so replay stays exact.
 */
export function withSnapshot(t: Timeline, ended: Ended): Timeline {
  const all = t.snapshots.filter(s => s.turn < ended.turn)
  let before = graphAt({ ...t, snapshots: all })
  for (const { turn, at, graph } of [ended, ...t.snapshots.filter(s => s.turn > ended.turn).map(s => ({ ...s, graph: graphAt(t, s.turn) }))]) {
    all.push({ turn, at, diff: diffOf(before, graph) })
    before = graph
  }
  return { base: all.slice(0, -KEPT).reduce((g, s) => applied(g, s.diff), t.base), snapshots: all.slice(-KEPT) }
}

/** The timeline after what these turns left has changed. One without a snapshot yet gets it from the end of its turn. */
export const amended = (t: Timeline, ended: Ended[]): Timeline => ended.reduce((t, e) => (t.snapshots.some(s => s.turn === e.turn) ? withSnapshot(t, e) : t), t)

/** The turn the pane shows for `viewTurn` (null: live): that one, or the oldest kept once it was folded away. `p` and `n` step from it. */
export const turnShown = (t: Timeline, viewTurn: number | null): number | null => viewTurn === null ? null : Math.max(viewTurn, t.snapshots[0]?.turn ?? 0)

/** `p` stops at `turn`, and turns before it are gone: the first turn of a conversation is not "earliest kept". */
export const isEarliestKept = (t: Timeline, turn: number): boolean => turn > 1 && t.snapshots[0]?.turn === turn

/** Whether the live graph changed since it was `left`. Its `seq` doesn't tell: a compaction, a new ghost and an edge that turns blind leave that as it is. */
export const hasChanged = (left: Graph, live: Graph) => JSON.stringify(left) !== JSON.stringify(live)

/** What `p` shows after `shown` (null: live): the turn kept before it, at live the one before `turn`, the current one. */
export const back = (t: Timeline, shown: number | null, turn: number): number | null => t.snapshots.findLast(s => s.turn < (shown ?? turn))?.turn ?? shown

/** What `n` shows after `shown`: the turn kept after it, or live once that is `turn`, the current one. */
export const forward = (t: Timeline, shown: number | null, turn: number): number | null => t.snapshots.find(s => shown !== null && s.turn > shown && s.turn < turn)?.turn ?? null
