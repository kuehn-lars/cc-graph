// Pure: the terminal graph view. Takes the element table from `$.ui.resolve(e)` and the graph; returns a tree.
import type { Elements } from 'claude-code'
import type { Fill, Graph, Layout, MemoryNote } from '../../types'
import { fileName } from '../layout/seed'
import { encode, paint } from './cells'
import { legendLines } from './legend'
import { FOOTER_NOTES, edgeWords, fit } from './list'
import { meterSegs } from './meter'
import { TONE, changeParts, nowNode } from './palette'
import { cols, cutSegs, tail, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Raster'>

// The meter line above the graph (F09-R11), the now line (R18) and two legend lines (R28) under it.
const METER_ROWS = 1
const NOW_ROWS = 1
const LEGEND_ROWS = 2
// F09-R2
export const MIN_ROWS = 8
export const TOO_SHORT = 'Graph needs a taller pane'
// F09-R1: the most a Raster can be.
const MAX_COLUMNS = 512
const MAX_ROWS = 256

/** The rows the raster gets of `bodyRows`, less `above`, the rows of the header (F13) and the card (F11), and the meter line, the now line, the legend and the footer notes; below `MIN_ROWS` the list is drawn. */
export const graphRows = (bodyRows: number, above: number, notes: string[]) => Math.min(bodyRows - above - METER_ROWS - NOW_ROWS - LEGEND_ROWS - Math.min(notes.length, FOOTER_NOTES), MAX_ROWS)

/** The columns the raster gets of `bodyColumns`. */
export const graphColumns = (bodyColumns: number) => Math.min(bodyColumns, MAX_COLUMNS)

/** The frame the pane draws, with the pulse's border `step` on each node in `pulse` (F09-R27); an earlier turn's `graph` goes in the places of the `live` one (F13). */
export const frame = (graph: Graph, layout: Layout, columns: number, rows: number, selected: string | null, pulse: string[] = [], step = 0, live = graph) =>
  encode(paint(graph, layout, columns, rows, selected, pulse, step, live))

/** F09-R18: `⏺ now  src/auth/login.ts  +2 −0  · 49 lines · imports 3`, of the selected node (`⏺ selected`) or else the now node; the mark in Claude's colour, the folder dimmed and the file name bold. The now node's reason and what Claude saw follow, dimmed; a selected node's are in its card (F11). What does not fit leaves from the end, then the path gives way, cut from its start. */
function nowLine({ Text }: Pick<Table, 'Text'>, graph: Graph, columns: number, selected: string | null) {
  const n = (selected && graph.files[selected]) || nowNode(graph)
  if (!n) return <Text dimColor>Nothing read yet.</Text>
  const isSelected = n.path === selected
  const head = isSelected ? '⏺ selected  ' : '⏺ now  ', parts = changeParts(n), edge = edgeWords(graph).get(n.path)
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
  const room = columns - cols(head + change + words())
  const path = cols(n.path) <= room ? n.path : `…${tail(n.path, room - 1)}` // ponytail: a file name wider than the pane loses its start too
  const slash = path.lastIndexOf('/') + 1
  return (
    <Text>
      <Text color={TONE.claude.key}>⏺</Text>
      <Text dimColor>{head.slice(1)}</Text>
      <Text dimColor>{path.slice(0, slash)}</Text>
      <Text bold>{path.slice(slash)}</Text>
      {change && <Text>{'  '}{parts.map(([t, tone], i) => <Text key={`c${i}`} color={tone.key}>{t}</Text>)}</Text>}
      {words() && <Text dimColor>{words()}</Text>}
    </Text>
  )
}

/** A line of segments cut to `columns` (F09-R21), `key` for the test and the engine; an empty line keeps its row, and one with a character wider than `cols` knows still takes one row. */
export function segLine({ Text }: Pick<Table, 'Text'>, key: string, segs: Seg[], columns: number) {
  const line = cutSegs(segs, columns)
  return (
    <Text key={key} wrap="truncate-end">
      {line.length ? line.map((s, i) => <Text key={`s${i}`} color={s.color} dimColor={s.dim} bold={s.bold}>{s.text}</Text>) : ' '}
    </Text>
  )
}

export function renderGraph({ Box, Text, Raster }: Table, graph: Graph, live: Graph, layout: Layout, memory: MemoryNote[], fill: Fill | null, notes: string[], columns: number, rows: number, selected: string | null) {
  const width = graphColumns(columns)
  return (
    <Box flexDirection="column">
      {segLine({ Text }, 'meter', meterSegs(graph, fill), columns)}
      <Raster key="graph" columns={width} rows={rows} cells={frame(graph, layout, width, rows, selected, [], 0, live)} />
      {nowLine({ Text }, graph, columns, selected)}
      {legendLines(graph, memory).map((segs, i) => segLine({ Text }, `legend-${i + 1}`, segs, columns))}
      {notes.slice(-FOOTER_NOTES).map((n, i) => <Text key={`note-${i}`} dimColor>{fit(n, columns)}</Text>)}
    </Box>
  )
}
