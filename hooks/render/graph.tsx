// Pure: the terminal graph view. Takes the element table from `$.ui.resolve(e)` and the graph; returns a tree.
import type { Elements } from 'claude-code'
import type { Fill, Graph, MemoryNote } from '../../types'
import { fileName } from '../layout/seed'
import { cardOver, renderCard, type Facts } from './card'
import { encode, type Scene } from './cells'
import { hoverOf, type Target } from './hover'
import { legendLines } from './legend'
import { pathSegs, segLine } from './line'
import { FOOTER_NOTES, edgeWords, fit } from './list'
import { meterSegs } from './meter'
import { TONE, changeParts, nowNode } from './palette'
import { MAX_ROWS } from './place'
import type { PointerProps } from './pointer'
import { cardRoom } from './scroll'
import { MIN_ROWS } from './shown'
import { cols, dim, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Raster' | 'Button' | 'Client'>

// The meter line above the graph (F09-R11), the now line (R18) and the two legend lines (R28) under it.
const METER_ROWS = 1
const NOW_ROWS = 1
const LEGEND_ROWS = 2
// The raster's rows below which the legend makes room for it.
const LEGEND_FROM = 14
// F09-R1: the most columns a Raster can have.
const MAX_COLUMNS = 512
// The most characters of props a Client can have: with more, Claude Code refuses the whole pane.
export const MAX_PROPS = 100_000

/** F10: the `key` of the pointer layer, by which its posts and faults name it. */
export const POINTER = 'pointer'

/** The rows the raster gets, and what is drawn around it: of the `notes` that many, the newest. */
export type Room = { rows: number; hasLegend: boolean; hasMeter: boolean; notes: number }

/**
 * How the graph view shares `bodyRows`, less `above`, the rows of the header (F13): in a short pane the raster comes first.
 * F17: so that it has `MIN_ROWS`, the legend gives way, then the notes, then the meter. With fewer the list is drawn.
 */
export function graphRoom(bodyRows: number, above: number, notes: string[]): Room {
  const all = bodyRows - above - NOW_ROWS, hasMeter = all - METER_ROWS >= MIN_ROWS, left = all - (hasMeter ? METER_ROWS : 0)
  const shown = Math.min(notes.length, FOOTER_NOTES, Math.max(left - MIN_ROWS, 0)), hasLegend = left - shown - LEGEND_ROWS >= LEGEND_FROM
  return { rows: Math.min(left - shown - (hasLegend ? LEGEND_ROWS : 0), MAX_ROWS), hasLegend, hasMeter, notes: shown }
}

/** The columns the raster gets of `bodyColumns`. */
export const graphColumns = (bodyColumns: number) => Math.min(bodyColumns, MAX_COLUMNS)

/** F09-R18: ` ⏺ now   src/auth/login.ts  +2 −0  · 49 lines · imports 3`, of the selected node (`⏺ selected`) or else the now node; the mark a pill in Claude's colour, the folder dimmed and the file name bold. The now node's reason and what Claude saw follow, dimmed; a selected node's are in its card (F11). What does not fit leaves from the end, then the path gives way, cut from its start. */
function nowSegs(graph: Graph, columns: number, selected: string | null): Seg[] {
  const n = (selected && graph.files[selected]) || nowNode(graph)
  if (!n) return [dim('Nothing read yet.')]
  const isSelected = n.path === selected
  const mark = isSelected ? ' ⏺ selected ' : ' ⏺ now ', head = `${mark}  `, parts = changeParts(n), edge = edgeWords(graph).get(n.path)
  let change = parts.length ? `  ${parts.map(([t]) => t).join('')}` : ''
  const details = [...(isSelected ? [] : [n.reason, n.seen || (n.state === 'ghost' ? 'never opened' : '')]), edge].filter((d): d is string => !!d)
  const words = () => (details.length ? `  · ${details.join(' · ')}` : '')
  // The details leave before the path gives way; the reason, last, first shortens the command between its backticks, so a worktree's name stays.
  while (details.length && cols(head + n.path + change + words()) > columns) {
    const m = details.length === 1 && details[0] === n.reason ? /^([^`]*`)(.*)(`[^`]*)$/s.exec(details[0]) : null
    const keep = m ? [...m[2]!].length - (cols(head + n.path + change + words()) - columns) - 1 : 0
    if (m && keep > 0) details[0] = `${m[1]}${[...m[2]!].slice(0, keep).join('')}…${m[3]}`
    else details.pop()
  }
  if (cols(head + fileName(n.path) + change) > columns) change = ''
  return [
    { text: mark, color: 'inverseText', bg: TONE.claude.key, bold: true }, { text: '  ' }, ...pathSegs(n.path, columns - cols(head + change + words())),
    ...(change ? [{ text: '  ' }, ...parts.map(([text, tone]) => ({ text, color: tone.key }))] : []), ...(words() ? [dim(words())] : []),
  ]
}

/** What the pointer layer is handed. Where it would be too much, the import lines are the first to go and then the rest of the hover, so that a click still opens a card; null where the paths alone are too much. */
function pointerProps(graph: Graph, scene: Scene, rows: number, files: Target[], card: PointerProps['card']): PointerProps | null {
  const hover = hoverOf(graph, scene)
  for (const kept of [hover, { ...hover, lines: '' }, null]) {
    const props = { columns: scene.columns, rows, files, card, hover: kept }
    if (JSON.stringify(props).length <= MAX_PROPS) return props
  }
  return null
}

type Drawn = Around & { scene: Scene; memory: MemoryNote[]; room: Room; card: Facts | null; isAwake: boolean; hasPointer: boolean }

/** The graph and what lies over it, and the side the card is at, the one from before where none is drawn. `scene` is what the raster shows. `columns` are the text's, with a `margin` at each side; the raster has the margins too. */
export function renderGraph(table: Table, { graph, scene, memory, fill, notes, columns, margin, room, selected, card, showBlind, isAwake, hasPointer }: Drawn) {
  const { Box, Raster, Client } = table, width = scene.columns
  const files = Array.from(scene.boxes, ([path, { left, top, columns, rows }]) => ({ path, left, top, columns, rows }))
  const over = card && cardOver(card, cardRoom(scene.stand, scene.boxes.get(card.file.path)), { columns: width, rows: room.rows, margin })
  const pointer = hasPointer && pointerProps(graph, scene, room.rows, files, card && over && { path: card.file.path, ...over.spot, isBrief: over.card.isBrief })
  const legend = room.hasLegend ? legendLines(graph, memory, columns) : []
  const tree = graphView(table, { graph, fill, notes: room.notes ? notes.slice(-room.notes) : [], columns, margin, selected, showBlind }, room.hasMeter, legend, (
    <Box key="stage" flexDirection="column">
      {/* Without this Box Claude Code 2.1.352 and 2.1.358 leave the old graph on the screen when only the cells are new, as after a scroll, and the pointer layer has drawn nothing. terminal-check.py sees that. */}
      <Box key="graph-box" flexDirection="column"><Raster key="graph" columns={width} rows={room.rows} cells={encode(scene.cells)} /></Box>
      {pointer && (
        <Box key="pointer-box" position="absolute" left={0} top={0} width={width} height={room.rows}>
          <Client key={POINTER} module="./pointer.tsx" width={width} height={room.rows} props={pointer} />
        </Box>
      )}
      {over && renderCard(table, over.card, isAwake, over.spot)}
    </Box>
  ))
  return { tree, side: over ? over.side : scene.stand.side }
}

/** What the view says around its `stage`: the meter above, and under it the now line, the legend's lines and the notes. */
type Around = { graph: Graph; fill: Fill | null; notes: string[]; columns: number; margin: number; selected: string | null; showBlind: boolean }
function graphView(table: Pick<Table, 'Box' | 'Text'>, { graph, fill, notes, columns, margin, selected, showBlind }: Around, hasMeter: boolean, legend: Seg[][], stage: ReturnType<Table['Box']>) {
  const { Box, Text } = table
  return (
    <Box flexDirection="column">
      {hasMeter && <Box key="above" paddingX={margin}>{segLine(table, 'meter', meterSegs(graph, fill, showBlind), columns)}</Box>}
      {stage}
      <Box key="below" flexDirection="column" paddingX={margin}>
        {segLine(table, 'now', nowSegs(graph, columns, selected), columns)}
        {legend.map((segs, i) => segLine(table, `legend-${i + 1}`, segs, columns))}
        {notes.map((n, i) => <Text key={`note-${i}`} dimColor>{fit(n, columns)}</Text>)}
      </Box>
    </Box>
  )
}
