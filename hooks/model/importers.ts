// Pure: F07-R4. The files that import a changed one.
import type { Graph } from '../../types'
import { ghost } from './node'

/** `onlyBlind`: with `importEdges` off, only the importers nobody opened are shown (F06-AC12). */
export type Importers = { type: 'importers'; path: string; importers: string[]; onlyBlind: boolean }

/** Each importer gets an import edge to the changed `path`, certain because git found the line. One with no node (or only a ghost) is a ghost and its edge is `blind`; one Claude has opened is no blind spot. */
export const importers = (g: Graph, a: Importers, turn: number): Graph =>
  a.importers.reduce((g, from) => {
    const blind = !g.files[from] || g.files[from]!.state === 'ghost'
    if (a.onlyBlind && !blind) return g
    const out = ghost(g, from, turn), old = out.edges.find(e => e.kind === 'import' && e.from === from && e.to === a.path)
    if (!old) return { ...out, edges: [...out.edges, { from, to: a.path, kind: 'import' as const, blind, guessed: false }] }
    return old.guessed || (blind && !old.blind) ? { ...out, edges: out.edges.map(e => (e === old ? { ...e, blind: blind || e.blind, guessed: false } : e)) } : out
  }, g)
