// Pure: the terminal graph view. Takes the element table from `$.ui.resolve(e)` and the graph; returns a tree.
import type { Elements } from 'claude-code'
import type { Fill, Graph, MemoryNote } from '../../types'
import { fileName } from '../layout/seed'
import { cardOver, renderCard, type Facts, type Spot } from './card'
import { encode, type Scene } from './cells'
import { hoverOf, type Target } from './hover'
import { KEY_GAP, buttons, keyRows, type Key } from './keys'
import { legendLines } from './legend'
import { pathSegs, segLine } from './line'
import { FOOTER_NOTES, HOTKEY_ROWS, byNewest, edgeWords, fit } from './list'
import { meterSegs } from './meter'
import { TONE, changeParts, nowNode } from './palette'
import type { PointerProps } from './pointer'
import { cols, dim, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Raster' | 'Button' | 'Client'>

// The meter line above the graph (F09-R11), the now line (R18), the row of files with their keys and the two legend lines (R28) under it.
const METER_ROWS = 1
const NOW_ROWS = 1
const PICK_ROWS = 1
const LEGEND_ROWS = 2
// F09-R2
export const MIN_ROWS = 8
export const TOO_SHORT = 'Graph needs a taller pane'
// The raster's rows below which the legend, and then the row of files, make room for it.
const LEGEND_FROM = 14
const PICKS_FROM = 10
// F09-R1: the most a Raster can be.
const MAX_COLUMNS = 512
const MAX_ROWS = 256
// The most characters of props a Client can have: with more, Claude Code refuses the whole pane.
const MAX_PROPS = 100_000

/** F10: the `key` of the pointer layer, by which its posts and faults name it. */
export const POINTER = 'pointer'

/** The rows the raster gets, and what is drawn under it. */
export type Room = { rows: number; hasPicks: boolean; hasLegend: boolean }

/** How the graph view shares `bodyRows`, less `above`, the rows of the header (F13): in a short pane the raster comes first. Below `MIN_ROWS` the list is drawn. */
export function graphRoom(bodyRows: number, above: number, notes: string[], hasFiles: boolean): Room {
  const left = bodyRows - above - METER_ROWS - NOW_ROWS - Math.min(notes.length, FOOTER_NOTES)
  const hasPicks = hasFiles && left - PICK_ROWS >= PICKS_FROM, picks = hasPicks ? PICK_ROWS : 0
  const hasLegend = left - picks - LEGEND_ROWS >= LEGEND_FROM
  return { rows: Math.min(left - picks - (hasLegend ? LEGEND_ROWS : 0), MAX_ROWS), hasPicks, hasLegend }
}

/** The columns the raster gets of `bodyColumns`. */
export const graphColumns = (bodyColumns: number) => Math.min(bodyColumns, MAX_COLUMNS)

/** F08-R8: the files the keys 1 to 9 open, in the order of the list, as many as one row names; the folder goes with a name that says nothing by itself. */
export function pickKeys(graph: Graph, columns: number, select: (path: string) => Promise<unknown>): Key[] {
  const files = byNewest(graph).slice(0, HOTKEY_ROWS), names = files.map(n => fileName(n.path))
  const label = (path: string, name: string) => (/^(index|__init__)\./.test(name) || names.filter(n => n === name).length > 1 ? path.split('/').slice(-2).join('/') : name)
  return keyRows(files.map((n, i) => ({ key: n.path, hotkey: String(i + 1), label: label(n.path, names[i]!), press: () => select(n.path) })), columns)[0] ?? []
}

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

/** Where the `cells` of a box lie on a graph `width` columns wide. */
const spotOf = (cells: number[], width: number): Spot => {
  const [first, last] = [cells[0]!, cells.at(-1)!], left = first % width, top = Math.floor(first / width)
  return { left, top, columns: (last % width) - left + 1, rows: Math.floor(last / width) - top + 1 }
}

/** What the pointer layer is handed. Where it would be too much, the import lines are the first to go and then the rest of the hover, so that a click still opens a card; null where the paths alone are too much. */
function pointerProps(graph: Graph, scene: Scene, rows: number, files: Target[], card: Target | null): PointerProps | null {
  const hover = hoverOf(graph, scene, files)
  for (const kept of [hover, { ...hover, lines: [] }, null]) {
    const props = { columns: scene.columns, rows, files, card, hover: kept }
    if (JSON.stringify(props).length <= MAX_PROPS) return props
  }
  return null
}

type Drawn = { graph: Graph; scene: Scene; memory: MemoryNote[]; fill: Fill | null; notes: string[]; columns: number; margin: number; room: Room; selected: string | null; picks: Key[]; card: Facts | null; showBlind: boolean; isAwake: boolean; hasPointer: boolean }

/** `scene` is what the raster shows. `columns` are the text's, with a `margin` at each side; the raster has the margins too. */
export function renderGraph(table: Table, { graph, scene, memory, fill, notes, columns, margin, room, selected, picks, card, showBlind, isAwake, hasPointer }: Drawn) {
  const { Box, Text, Raster, Client } = table, width = scene.columns
  const files = [...scene.boxes].map(([path, cells]) => ({ path, ...spotOf(cells, width) }))
  const box = card && files.find(f => f.path === card.file.path)
  const over = card && cardOver(card, box ? { top: box.top, bottom: box.top + box.rows - 1 } : null, { columns: width, rows: room.rows, margin })
  const pointer = hasPointer && pointerProps(graph, scene, room.rows, files, card && over && { path: card.file.path, ...over.spot })
  return (
    <Box flexDirection="column">
      <Box key="above" paddingX={margin}>{segLine(table, 'meter', meterSegs(graph, fill, showBlind), columns)}</Box>
      <Box key="stage" flexDirection="column">
        <Raster key="graph" columns={width} rows={room.rows} cells={encode(scene.cells)} />
        {pointer && (
          <Box key="pointer-box" position="absolute" left={0} top={0} width={width} height={room.rows}>
            <Client key={POINTER} module="./pointer.tsx" width={width} height={room.rows} props={pointer} />
          </Box>
        )}
        {over && renderCard(table, over.card, isAwake, over.spot)}
      </Box>
      <Box key="below" flexDirection="column" paddingX={margin}>
        {segLine(table, 'now', nowSegs(graph, columns, selected), columns)}
        {room.hasPicks && <Box key="picks" gap={KEY_GAP}>{picks.length ? buttons(table, picks, isAwake) : <Text> </Text>}</Box>}
        {room.hasLegend && legendLines(graph, memory, columns).map((segs, i) => segLine(table, `legend-${i + 1}`, segs, columns))}
        {notes.slice(-FOOTER_NOTES).map((n, i) => <Text key={`note-${i}`} dimColor>{fit(n, columns)}</Text>)}
      </Box>
    </Box>
  )
}
