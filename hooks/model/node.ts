// Pure: the one way a reducer touches a node (F01-R9). Every file action goes through here.
import type { Edge, FileNode, Graph } from '../../types'
import { isSameModule } from '../parse/imports'
import { edgeKey } from './edge'

const fresh = (path: string, turn: number): FileNode => ({
  path, state: 'ghost', change: null, reason: null, tokens: null, seen: '', hits: 0, added: 0, removed: 0,
  line: null, readId: null, agents: [], mainLoop: true, firstTurn: turn, lastTurn: turn, touched: 0,
})

// F15-R8: the fields that describe what the main conversation holds.
const owned = ({ state, tokens, seen, readId, hits }: FileNode) => ({ state, tokens, seen, readId, hits })

/**
 * Creates the node when missing, merges `patch(old)` over it, stamps `lastTurn` and `touched`, bumps `seq`.
 * F15-R1: a call from an agent adds its id to `agents` once, and a node it creates is subagent only; a call without one sets `mainLoop`.
 * F11-R3: the first touch of a node nobody touched, a ghost an import brought, is its `firstTurn`.
 * F15-R8: once `mainLoop` is true an agent's call leaves `owned` alone; the main loop's first touch of a subagent-only node sets them as if the node were new.
 */
export function touch(g: Graph, path: string, turn: number, patch: (old: FileNode | undefined) => Partial<FileNode>, agentId?: string): Graph {
  const old = g.files[path]
  const seq = g.seq + 1
  const agents = old?.agents ?? []
  const who = { agents: agentId && !agents.includes(agentId) ? [...agents, agentId] : agents, mainLoop: agentId ? old?.mainLoop ?? false : true }
  // Whose view of `owned` wins over the patch: the main loop's kept one, a new node's, or the patch's own (none).
  const owner = agentId && old?.mainLoop ? old
    : !agentId && old && !old.mainLoop ? { ...fresh(path, turn), ...patch(undefined) }
    : null
  const firstTurn = old && (old.mainLoop || old.agents.length) ? old.firstTurn : turn
  const node = { ...(old ?? fresh(path, turn)), ...patch(old), ...(owner && owned(owner)), ...who, path, firstTurn, lastTurn: turn, touched: seq }
  const isOpened = (!old || old.state === 'ghost') && node.state !== 'ghost'
  return isOpened ? opened({ ...g, seq, files: { ...g.files, [path]: node } }, path) : { ...g, seq, files: { ...g.files, [path]: node } }
}

/**
 * What is known once `path` turns out to be a real file, whichever of the two ends of an import Claude opened first.
 * F07-R4: a ghost that is opened, or changed, is no blind spot. F06-R6: an edge that guessed at this file, or at another name of the same module that nobody opened, leads here now, and a ghost left without an edge was never a file.
 */
function opened(g: Graph, path: string): Graph {
  const isGuessOf = (e: Edge) => e.guessed && e.kind === 'import' && e.from !== path && (e.to === path || (g.files[e.to]?.state === 'ghost' && isSameModule(e.to, path)))
  if (!g.edges.some(e => (e.from === path && e.blind) || isGuessOf(e))) return g
  const left = new Set<string>(), edges = new Map<string, Edge>()
  for (const e of g.edges) {
    const isGuess = isGuessOf(e)
    if (isGuess && e.to !== path) left.add(e.to)
    const now = isGuess ? { ...e, to: path, guessed: false } : e.from === path && e.blind ? { ...e, blind: false } : e
    const key = edgeKey(now), same = edges.get(key)
    edges.set(key, same ? { ...same, blind: same.blind || now.blind, guessed: same.guessed && now.guessed } : now)
  }
  const files = { ...g.files }
  for (const p of left) if (!files[p]!.mainLoop && !files[p]!.agents.length && ![...edges.values()].some(e => e.from === p || e.to === p)) delete files[p]
  return { ...g, files, edges: [...edges.values()] }
}

/** F06-R7: a node for a file nobody has opened. Nobody holds it (`mainLoop` false, no agents), and it shares the event's `seq` rather than bumping it. */
export const ghost = (g: Graph, path: string, turn: number): Graph =>
  g.files[path] ? g : { ...g, files: { ...g.files, [path]: { ...fresh(path, turn), mainLoop: false, touched: g.seq } } }

/** F15-R9: a change in a worktree says so, unless this tree already has a change of its own (`change` set, `reason` null). */
export const worktreeReason = (old: FileNode | undefined, worktree?: string): string | null =>
  worktree && !(old?.change && old.reason === null) ? `in worktree ${worktree}` : null

/** The name of the worktree that holds a node's change, null for a change in the working tree: what its `reason` ends with (`worktreeReason`, F07-R16). A command, always between backticks, can't pass for one. */
export const worktreeName = (n: FileNode): string | null => /(?:^|` )in worktree ([^`/]+)$/.exec(n.reason ?? '')?.[1] ?? null
