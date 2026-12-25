// Pure: F06. The import edges and ghosts that the text of a file brings, and what git says of the files it names.
import type { Edge, Graph } from '../../types'
import type { FileAction } from '.'
import { ghost } from './node'

/** One import: the paths it can mean are each of `names` in each of `folders`, in this order. Kept apart, because an alias can mean hundreds. `existing` links only to a file something vouches for (F06-R3, R4, R5). */
export type ImportTarget = { folders: string[]; names: string[]; existing?: boolean }
/** By file, the imports of its newest text. */
export type Imports = ReadonlyMap<string, ImportTarget[]>

/** F06-R6: the first path the import can mean that `has` knows. */
export function targetOf({ folders, names }: ImportTarget, has: (path: string) => boolean): string | undefined {
  for (const f of folders) for (const n of names) if (has(f + n)) return f + n
}

const canMean = ({ folders, names }: ImportTarget, path: string) => names.some(n => path.endsWith(n) && folders.includes(path.slice(0, path.length - n.length)))

/** A file that is there: a ghost may itself be a guess, and a deleted file is gone. */
const isOpen = (g: Graph) => (path: string) => { const n = g.files[path]; return !!n && n.state !== 'ghost' && n.change !== 'deleted' }

/** The graph with only the edges `keep` says, and without the ghosts that lose their last edge and that nobody ever touched. */
function pruned(g: Graph, keep: (e: Edge) => boolean): Graph {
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
  const out = ghost(g, edge.to, turn), old = out.edges.find(e => e.to === edge.to && e.from === edge.from && e.kind === edge.kind)
  if (!old) return { ...out, edges: [...out.edges, edge] }
  return old.guessed && !edge.guessed ? { ...out, edges: out.edges.map(e => (e === old ? { ...e, guessed: false } : e)) } : out
}

/** What is known where the imports are linked: `has`, the files that are there; `settled`, the imports git has answered for, so no other file counts; `canGuess`, whether the first path stands for an import nothing is known of. */
type Known = { has: (path: string) => boolean; settled?: ReadonlySet<ImportTarget>; canGuess: boolean; isWhole?: boolean }

/**
 * F06-R6/R7/R10: each import leads `from` to one file: the first that is there, else the one it led to with certainty before, else the first it can mean, marked `guessed` (a new ghost when it has no node). One edge per pair, never a self-edge; an edge to another path the same import can mean goes.
 * With `isWhole` the imports are all of the file's, so an edge that none of them explains goes too.
 */
function link(g: Graph, from: string, imports: ImportTarget[], { has, settled, canGuess, isWhole }: Known, turn: number): Graph {
  const own = g.edges.filter(e => e.kind === 'import' && e.from === from)
  const [certain, guesses] = [false, true].map(guessed => new Set(own.filter(e => e.guessed === guessed).map(e => e.to))) as [Set<string>, Set<string>]
  const isDeleted = (path: string) => g.files[path]?.change === 'deleted'
  let out = g
  const kept = new Set<string>()
  for (const target of imports) {
    const isSettled = !!settled?.has(target)
    const known = targetOf(target, p => has(p) || (!isSettled && certain.has(p) && !isDeleted(p))) ?? targetOf(target, p => certain.has(p) && isDeleted(p)) // an import of a file that was deleted is worth seeing
    const to = known ?? (canGuess && !isSettled && !target.existing ? targetOf(target, () => true) : undefined)
    if (to === undefined) {
      const guess = canGuess || isSettled ? undefined : targetOf(target, p => guesses.has(p)) // git is about to be asked: an earlier guess stays until it answers
      if (guess !== undefined) kept.add(guess)
      continue
    }
    if (to === from) continue
    kept.add(to)
    out = linked(out, { from, to, kind: 'import', blind: false, guessed: known === undefined }, turn)
  }
  return pruned(out, e => e.kind !== 'import' || e.from !== from || kept.has(e.to) || !(isWhole || imports.some(i => canMean(i, e.to))))
}

/** The imports a read, write or edit of `from` brought. `isAsked`: git is about to say which files there are (`linked`), so nothing is guessed: a file that isn't there would come and go. */
export const withImports = (g: Graph, from: string, imports: ImportTarget[] | undefined, turn: number, { isWhole, isAsked }: { isWhole?: boolean; isAsked?: boolean } = {}): Graph =>
  imports ? link(g, from, imports, { has: isOpen(g), canGuess: !isAsked, isWhole }, turn) : g

/** The action, and those in a batch, for when git is about to be asked. */
export const asked = (a: FileAction): FileAction => (a.type === 'batch' ? { ...a, actions: a.actions.map(asked) } : 'imports' in a ? { ...a, isAsked: true } : a)

/** The imports of `known` with those an action brings: a whole text replaces what an earlier one had, a part adds. */
export function noted(known: Map<string, ImportTarget[]>, a: FileAction): void {
  if (a.type === 'batch') return a.actions.forEach(x => noted(known, x))
  if (!('imports' in a) || !a.imports) return
  const isWhole = a.type === 'fileWritten' || (a.type === 'fileRead' ? a.state === 'read' : a.isWhole)
  const first = (i: ImportTarget) => targetOf(i, () => true)
  const before = isWhole ? [] : (known.get(a.path) ?? []), brought = new Set(a.imports.map(first))
  known.set(a.path, [...before.filter(i => !brought.has(first(i))), ...a.imports])
}

/** What git says of the files that these imports can mean: those that exist, and the imports it can answer for. It can't for a file outside the repository or in a submodule. */
export type Linked = { type: 'linked'; importers: [from: string, imports: ImportTarget[]][]; exists: ReadonlySet<string>; settled: ReadonlySet<ImportTarget> }

/** F06-R6: every import leads to the file that is there, opened or not; a guess at one that isn't goes, with its ghost. An importer without a node was evicted since. */
export const linkedFiles = (g: Graph, { importers, exists, settled }: Linked, turn: number): Graph =>
  importers.reduce((g, [from, imports]) => {
    const open = isOpen(g)
    return g.files[from] ? link(g, from, imports, { has: p => exists.has(p) || open(p), settled, canGuess: true }, turn) : g
  }, g)

/** F06-R6: `after` with an edge to each file opened since `before` from the files whose imports mean it, whichever of the two Claude opened first. */
export function relinked(before: Graph, after: Graph, known: Imports, turn: number): Graph {
  const [was, is] = [isOpen(before), isOpen(after)], opened = Object.keys(after.files).filter(p => is(p) && !was(p))
  if (!opened.length) return after
  return [...known].reduce((g, [from, imports]) => {
    const meant = g.files[from] ? imports.filter(i => opened.some(p => canMean(i, p))) : []
    return meant.length ? link(g, from, meant, { has: isOpen(g), canGuess: false }, turn) : g
  }, after)
}
