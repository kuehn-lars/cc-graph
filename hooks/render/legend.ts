// Pure: the two legend lines under the graph (F09-R28): each entry looks like what it explains.
import type { Change, FileNode, Graph, MemoryNote, NodeState } from '../../types'
import { CHANGE_TONE, FILL, GLYPH, NAME, STATE_TONE, TONE, hex, solid } from './palette'
import { cutSegs, dim, segCols, type Seg } from './width'

// F09-R28: the states in GLYPH's order, and what each glyph says.
export const STATE_WORD: Record<NodeState, string> = { read: 'in context', partial: 'partly read', search: 'search hits only', compacted: 'compacted', unread: 'unread', ghost: 'never opened' }
export const CHANGE_WORD: Record<Change, string> = { edited: 'edited', created: 'created', deleted: 'deleted', external: 'changed', blind: 'changed unseen' }

/** The state of a file in words and in its colour, and whether only subagents have it. */
export const stateSegs = (n: Pick<FileNode, 'state' | 'mainLoop'>): Seg[] => [{ text: STATE_WORD[n.state], color: STATE_TONE[n.state].key, bold: true }, ...(solid(n.state) && !n.mainLoop ? [dim(' · subagent only')] : [])]

// In the colours the graph itself has, which can't follow the person's theme: a legend in others would explain nothing.
const [name, side, grey] = [NAME, TONE.border.rgb, TONE.inactive.rgb].map(hex) as [string, string, string]

/** A small box of the graph for a state: filled in context, a dashed outline when not, bare for a file never opened. */
function stateBox(s: NodeState): Seg[] {
  const glyph = { text: GLYPH[s], color: hex(STATE_TONE[s].rgb) }, word = ` ${STATE_WORD[s]}`
  if (solid(s)) {
    const bg = hex(FILL[s as 'read' | 'partial' | 'search'])
    return [{ text: ' ', bg }, { ...glyph, bg }, { text: `${word} `, color: name, bg }]
  }
  return s === 'ghost' ? [glyph, { text: word, color: grey }] : [{ text: '┆ ', color: side }, glyph, { text: word, color: grey }, { text: ' ┆', color: side }]
}

/** What is on screen, and no other: the states, the changes, `▼ imports`, `▀▀ size` and the memory files, as many to each of the two lines as `columns` hold; what is left over is cut and closed by "…". */
export function legendLines(graph: Graph, memory: MemoryNote[], columns: number): [Seg[], Seg[]] {
  const files = Object.values(graph.files)
  const entries: Seg[][] = [
    ...(Object.keys(GLYPH) as NodeState[]).filter(s => files.some(n => n.state === s)).map(stateBox),
    ...(Object.keys(CHANGE_TONE) as Change[]).filter(c => files.some(n => n.change === c)).map(c => [{ text: ` ${CHANGE_WORD[c]} `, color: name, bg: hex(FILL[c]) }]),
    ...(graph.edges.some(e => e.kind === 'import') ? [[{ text: '▼', color: hex(TONE.wire.rgb) }, { text: ' imports', color: grey }]] : []),
    ...(files.some(n => n.state !== 'ghost' && n.tokens !== null) ? [[{ text: '▀▀', color: hex(STATE_TONE.read.rgb) }, { text: ' size', color: grey }]] : []), // the bar along a box's bottom
    ...memory.map(n => n.path).sort().map(path => [{ text: '■', color: 'planMode' }, { text: ` ${path}`, color: grey }]),
  ]
  const lines: [Seg[], Seg[]] = [[], []]
  let at: 0 | 1 = 0
  for (const entry of entries) {
    if (at === 0 && segCols(lines[0]) + 1 + segCols(entry) > columns) at = 1
    lines[at].push(...(lines[at].length ? [{ text: ' ' }] : []), ...entry)
  }
  return [cutSegs(lines[0], columns), cutSegs(lines[1], columns)]
}
