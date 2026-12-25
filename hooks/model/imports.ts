// Pure: F06. The import edges and ghosts that the text of a file brings, and what git says of the files it names.
import type { Edge, Graph } from '../../types'
import type { FileAction } from '.'
import { edgeKey } from './edge'
import { ghost } from './node'

/** The candidate paths of one import; `existing` links only to a file something vouches for (F06-R3, R4, R5). */
export type ImportTarget = { candidates: string[]; existing?: boolean }

/** F06-R6: the first candidate that `has` knows: what the import means once the files are known. */
export const targetOf = ({ candidates }: ImportTarget, has: (path: string) => boolean) => candidates.find(has)

/** The graph with only the edges `keep` says, and without the ghosts that lose their last edge and that nobody ever touched. */
export function pruned(g: Graph, keep: (e: Edge) => boolean): Graph {
  const gone = g.edges.filter(e => !keep(e))
  if (!gone.length) return g
  const edges = g.edges.filter(keep), linked = new Set(edges.flatMap(e => [e.from, e.to]))
  const files = { ...g.files }
  for (const path of gone.flatMap(e => [e.from, e.to])) {
    const n = files[path]
    if (n?.state === 'ghost' && !n.mainLoop && !n.agents.length && !linked.has(path)) delete files[path]
  }
  return { ...g, files, edges }
}

/** An edge from `from` to `to`, one per pair: a new one, or the old one made certain. */
function linked(g: Graph, edge: Edge, turn: number): Graph {
  const out = ghost(g, edge.to, turn), key = edgeKey(edge), old = out.edges.find(e => edgeKey(e) === key)
  if (!old) return { ...out, edges: [...out.edges, edge] }
  return old.guessed && !edge.guessed ? { ...out, edges: out.edges.map(e => (e === old ? { ...e, guessed: false } : e)) } : out
}

/**
 * F06-R6/R7/R10: each import links `from` to its first candidate that is a confirmed (non-ghost) node, else to the first, marked `guessed` (a new ghost when it has no node); one edge per pair, never a self-edge.
 * With `isWhole` the text is all of the file, so an edge that none of its imports explains is gone.
 */
export function withImports(g: Graph, from: string, imports: ImportTarget[] | undefined, turn: number, isWhole = false): Graph {
  if (!imports) return g
  const isOpen = (path: string) => !!g.files[path] && g.files[path]!.state !== 'ghost' // a ghost may itself be a guess
  const isCertain = (path: string) => g.edges.some(e => e.kind === 'import' && e.from === from && e.to === path && !e.guessed)
  let out = g
  const kept = new Set<string>()
  for (const target of imports) {
    const known = targetOf(target, isOpen) ?? targetOf(target, isCertain) // read again, an import keeps the file git found for it
    const to = known ?? (target.existing ? undefined : target.candidates[0])
    if (to === undefined || to === from) continue
    kept.add(to)
    out = linked(out, { from, to, kind: 'import', blind: false, guessed: known === undefined }, turn)
  }
  return isWhole ? pruned(out, e => e.kind !== 'import' || e.from !== from || kept.has(e.to)) : out
}

/** The action without its guesses, for when git is about to say which files there are (`linked`): a file that isn't there would come and go. */
export const unguessed = (a: FileAction): FileAction =>
  a.type === 'batch' ? { ...a, actions: a.actions.map(unguessed) } : 'imports' in a && a.imports ? { ...a, imports: a.imports.map(i => ({ ...i, existing: true })) } : a

/** What git says of the files that the imports of these files could mean: the paths of `exists` and no other; null when it couldn't, which leaves the guesses. */
export type Linked = { type: 'linked'; importers: [from: string, imports: ImportTarget[]][]; exists: string[] | null }

/** F06-R6: every import leads to the file that is there, opened or not; a guess at one that isn't goes, with its ghost. */
export function linkedFiles(g: Graph, a: Linked, turn: number): Graph {
  const exists = new Set(a.exists)
  return a.importers.reduce((g, [from, imports]) => {
    if (!g.files[from]) return g // evicted since
    if (!a.exists) return withImports(g, from, imports, turn)
    const has = (path: string) => exists.has(path) || (!!g.files[path] && g.files[path]!.state !== 'ghost')
    let out = g
    const found = new Set<string>(), asked = new Set(imports.flatMap(i => i.candidates))
    for (const target of imports) {
      const to = targetOf(target, has)
      if (to === undefined || to === from) continue
      found.add(to)
      out = linked(out, { from, to, kind: 'import', blind: false, guessed: false }, turn)
    }
    return pruned(out, e => !e.guessed || e.from !== from || !asked.has(e.to) || found.has(e.to))
  }, g)
}
