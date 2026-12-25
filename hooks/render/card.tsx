// Pure: the card of the selected file (F11), between the header and the graph or list.
import type { Elements } from 'claude-code'
import type { Agent, Edge, FileNode, Graph, ThinkingNote, Why } from '../../types'
import { plural } from '../parse/measure'
import { KEY_GAP, buttons, keyRows, type Key } from './keys'
import { pathSegs, segLine } from './line'
import { STATE_WORD } from './legend'
import { badgeSegs, fit, fitPath } from './list'
import { CHANGE_TONE, STATE_TONE, TONE, solid } from './palette'
import { cols, dim, wrapSegs, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

/** What the card shows: its lines and its rows of keys, each one drawn row, and the colour of its frame, null where the pane is too narrow for one; `rows` counts them all. The graph gives up the rows of the live card, also to an earlier turn's (`cardWithin`). */
export type Card = { lines: Seg[][]; keys: Key[][]; frame: string | null; columns: number; rows: number }

const FRAME_FROM = 48 // the pane's columns below which the card has no frame: its text needs them
const FRAME_ROWS = 2, FRAME_COLUMNS = 4 // the sides and a column of room inside each

const INDENT = '  '
const THOUGHTS = 3 // the newest thinking notes shown

/** A heading and its entries, one row each; nothing without entries. */
const section = (title: string, entries: Seg[][]): Seg[][] => (entries.length ? [[{ text: title, bold: true, color: 'suggestion' }], ...entries.map(e => [{ text: INDENT }, ...e])] : [])

/** What of the file is in context, a subagent's kept apart from the conversation's: `partly read · ≈100 tokens · first 10 lines`. */
const stateSegs = (n: FileNode): Seg[] => [
  { text: STATE_WORD[n.state], color: STATE_TONE[n.state].key, bold: true },
  dim(`${solid(n.state) && !n.mainLoop ? ' · subagent only' : ''} · ${n.tokens === null ? 'size unknown' : `≈${plural(n.tokens, 'token')}`}${n.seen && ` · ${n.seen}`}`),
]

/** `edited +3 −1 · changed by …`: the change and its reason; no change, nothing. */
const changeSegs = (n: FileNode): Seg[] => (n.change ? [
  ...badgeSegs(n).map(s => ({ ...s, bold: true })),
  ...(n.reason ? [dim(` · ${n.reason}`)] : []),
] : [])

/** The files at the other end of this file's import edges, the never opened first, then the newest: `src/api/users.ts (never opened) (path guessed)`. */
const importEntries = (graph: Graph, edges: Edge[], end: 'from' | 'to', columns: number): Seg[][] =>
  edges.flatMap(e => (graph.files[e[end]] ? [{ n: graph.files[e[end]]!, guessed: e.guessed }] : []))
    .sort((a, b) => Number(b.n.state === 'ghost') - Number(a.n.state === 'ghost') || b.n.touched - a.n.touched)
    .map(({ n, guessed }) => {
      const [text, marks] = fitPath(n.path, [...(n.state === 'ghost' ? [' (never opened)'] : []), ...(guessed ? [' (path guessed)'] : [])], columns)
      return [...pathSegs(text), dim(marks)]
    })

/** `Explore: Find the callers`; an agent whose name is still on its way goes by the start of its id. */
const agentEntry = (id: string, a?: Agent): Seg[] => [{ text: a?.type ?? 'agent' }, dim(`: ${a?.description ?? id.slice(0, 8)}`)]

/** `turn 4  Start with the types.… of 1234 characters`, on one row of `columns`: a note cut there, or already when it was kept, says how long it was. */
function thoughtEntry(n: ThinkingNote, columns: number): Seg[] {
  const head = `turn ${n.turn}  `, text = n.text.trim().replace(/\s+/g, ' ')
  const whole = n.chars <= [...n.text].length
  if (whole && cols(head + text) <= columns) return [dim(head), { text }]
  const of = ` of ${n.chars} characters`
  const room = columns - cols(head) - cols(of)
  return [dim(head), { text: fit(whole ? text : `${text}…`, room) }, dim(of)]
}

/** The answer to "Ask why", whole, over as many rows as it takes: what it is, then its text, that it is on its way, or why there is none. */
const sideAnswer = (w: Why, columns: number): Seg[][] => [
  ...wrapSegs([{ text: 'Side answer, not added to the conversation', bold: true }], columns),
  ...wrapSegs([w.pending ? dim('Waiting for the answer…') : { text: w.text ?? w.failure ?? '', color: w.failure ? TONE.blind.key : undefined }], columns - cols(INDENT)).map(l => [{ text: INDENT }, ...l]),
]

/** Everything the card can say; `thinking` oldest first. */
type Facts = { graph: Graph; file: FileNode; agents: Record<string, Agent>; thinking: ThinkingNote[]; why: Why | null; keys: Key[]; columns: number }

export function cardOf({ graph, file, agents, thinking, why, keys, columns: paneColumns }: Facts): Card {
  const hasFrame = paneColumns >= FRAME_FROM, columns = paneColumns - (hasFrame ? FRAME_COLUMNS : 0)
  const edges = graph.edges.filter(e => e.kind === 'import'), room = columns - cols(INDENT)
  const lines = [
    ...wrapSegs(pathSegs(file.path), columns), // whole: nowhere else shows a long path to its end
    ...wrapSegs(stateSegs(file), columns),
    ...wrapSegs(changeSegs(file), columns),
    ...section('Imports', importEntries(graph, edges.filter(e => e.from === file.path), 'to', room)),
    ...section('Imported by', importEntries(graph, edges.filter(e => e.to === file.path), 'from', room)),
    ...section('Subagents', file.agents.map(id => agentEntry(id, agents[id])).reverse()),
    ...section('Thinking', thinking.filter(t => t.files.includes(file.path)).slice(-THOUGHTS).reverse().map(t => thoughtEntry(t, room))),
    ...(why?.path === file.path ? sideAnswer(why, columns) : []),
  ]
  const rows = keyRows(keys, columns)
  const frame = hasFrame ? (file.change ? CHANGE_TONE[file.change] : STATE_TONE[file.state]).key : null
  return { lines, keys: rows, frame, columns, rows: lines.length + rows.length + (hasFrame ? FRAME_ROWS : 0) }
}

export function renderCard(table: Table, { lines, keys, frame, columns }: Card, isAwake: boolean) {
  const { Box } = table
  return (
    <Box key="card" flexDirection="column" {...(frame && { borderStyle: 'round', borderColor: frame, paddingX: 1 })}>
      {lines.map((segs, i) => segLine(table, `line-${i}`, segs, columns))}
      {keys.map((row, i) => (
        <Box key={`keys-${i}`} gap={KEY_GAP}>{buttons(table, row, isAwake)}</Box>
      ))}
    </Box>
  )
}

/** F13: an earlier turn's card in the `rows` the live one takes, so that the graph keeps its own: the last line that fits says how many are left out. No live card, for a file dropped since, no row to put this one in. */
export function cardWithin(card: Card, rows: number): Card | undefined {
  if (card.rows <= rows) return card
  const room = rows - card.keys.length - (card.frame ? FRAME_ROWS : 0)
  if (room < 1) return undefined
  const kept = card.lines.slice(0, room - 1)
  return { ...card, lines: [...kept, [dim(`… ${card.lines.length - kept.length} more lines in the list`)]], rows }
}

/** F13: the rows an earlier turn's card leaves of the live one's, empty, so that the graph under them stays where it is. */
export const renderGap = ({ Box, Text }: Pick<Table, 'Box' | 'Text'>, rows: number, columns: number) => rows > 0 && (
  <Box key="gap" flexDirection="column">{Array.from({ length: rows }, (_, i) => segLine({ Text }, `gap-${i}`, [], columns))}</Box>
)
