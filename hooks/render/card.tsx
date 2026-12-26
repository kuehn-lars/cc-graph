// Pure: the card of the selected file (F11): above the list, or floating over the graph (F10).
import type { Elements } from 'claude-code'
import type { Agent, Edge, FileNode, Graph, ThinkingNote, Why } from '../../types'
import { plural } from '../parse/measure'
import { KEY_GAP, buttons, inPairs, keyRows, type Key } from './keys'
import { pathSegs, segLine } from './line'
import { stateSegs } from './legend'
import { badgeSegs, fit, fitPath } from './list'
import { CHANGE_TONE, STATE_TONE, TONE } from './palette'
import type { Spot } from './place'
import { cols, dim, wrapSegs, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

/** What the card shows: its lines and its rows of keys, each one drawn row, and the colour of its frame, null where the pane is too narrow for one; `rows` counts them all. `isBrief`: it is cut so short that it doesn't say the state and the change. */
export type Card = { lines: Seg[][]; keys: Key[][]; frame: string | null; columns: number; rows: number; isBrief: boolean }

const FRAME_FROM = 48 // the pane's columns below which the card has no frame: its text needs them
const FRAME_ROWS = 2, FRAME_COLUMNS = 4 // the sides and a column of room inside each
const FRAME_LINES = 3 // the lines below which a card that is cut gives up its frame: the path, the state and what is left out

const INDENT = '  '
const THOUGHTS = 3 // the newest thinking notes shown

/** A heading and its entries, one row each; nothing without entries. */
const section = (title: string, entries: Seg[][]): Seg[][] => (entries.length ? [[{ text: title, bold: true, color: 'suggestion' }], ...entries.map(e => [{ text: INDENT }, ...e])] : [])

/** What of the file is in context, a subagent's kept apart from the conversation's: `partly read · ≈100 tokens · first 10 lines`. */
const contextSegs = (n: FileNode): Seg[] => [
  ...stateSegs(n),
  dim(` · ${n.tokens === null ? 'size unknown' : `≈${plural(n.tokens, 'token')}`}${n.seen && ` · ${n.seen}`}`),
]

/** `edited +3 −1 · changed by …`: the change and its reason; no change, nothing. */
const changeSegs = (n: FileNode): Seg[] => (n.change ? [
  ...badgeSegs(n).map(s => ({ ...s, bold: true })),
  ...(n.reason ? [dim(` · ${n.reason}`)] : []),
] : [])

/** How many of the card's first lines it takes to say the path, the state and the change. */
const linesToChange = (n: FileNode, columns: number) => [pathSegs(n.path), ...(n.change ? [contextSegs(n), badgeSegs(n)] : [stateSegs(n)])].reduce((sum, segs) => sum + wrapSegs(segs, columns).length, 0)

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

/** Everything the card can say, in a pane of `columns`; `thinking` oldest first. */
export type Facts = { graph: Graph; file: FileNode; agents: Record<string, Agent>; thinking: ThinkingNote[]; why: Why | null; keys: Key[]; columns: number }

export function cardOf({ graph, file, agents, thinking, why, keys, columns: paneColumns }: Facts, hasFrame = paneColumns >= FRAME_FROM): Card {
  const columns = paneColumns - (hasFrame ? FRAME_COLUMNS : 0)
  const edges = graph.edges.filter(e => e.kind === 'import'), room = columns - cols(INDENT)
  const lines = [
    ...wrapSegs(pathSegs(file.path), columns), // whole: nowhere else shows a long path to its end
    ...wrapSegs(contextSegs(file), columns),
    ...wrapSegs(changeSegs(file), columns),
    ...(why?.path === file.path ? sideAnswer(why, columns) : []), // before the lists: a card that is cut loses its end, and this was asked for
    ...section('Imports', importEntries(graph, edges.filter(e => e.from === file.path), 'to', room)),
    ...section('Imported by', importEntries(graph, edges.filter(e => e.to === file.path), 'from', room)),
    ...section('Subagents', file.agents.map(id => agentEntry(id, agents[id])).reverse()),
    ...section('Thinking', thinking.filter(t => t.files.includes(file.path)).slice(-THOUGHTS).reverse().map(t => thoughtEntry(t, room))),
  ]
  const rows = keyRows(keys, columns)
  const frame = hasFrame ? (file.change ? CHANGE_TONE[file.change] : STATE_TONE[file.state]).key : null
  return { lines, keys: rows, frame, columns, rows: lines.length + rows.length + (hasFrame ? FRAME_ROWS : 0), isBrief: false }
}

/** The card in at most `rows`: one that needs more says in its last line how many it leaves out. In a low place the frame goes first, then the ends of the keys' labels: from 3 rows and 10 columns on there is a line and every key. */
function cardWithin(facts: Facts, rows: number): Card {
  const linesOf = (c: Card) => rows - (c.rows - c.lines.length)
  let card = cardOf(facts)
  if (card.rows > rows && linesOf(card) < FRAME_LINES) card = cardOf(facts, false)
  if (linesOf(card) < 1) card = cardOf({ ...facts, keys: inPairs(facts.keys, facts.columns) }, false)
  if (card.rows <= rows) return card
  const kept = card.lines.slice(0, linesOf(card) - 1)
  return { ...card, lines: [...kept, [dim(`… ${card.lines.length - kept.length} more lines in the list`)]], rows, isBrief: kept.length < linesToChange(facts.file, card.columns) }
}

/**
 * F10-AC8: the card over a graph of `columns × rows`, `margin` columns in from each side: above or below its file's box, which takes the rows `top` to `bottom`, wherever there is more room, and at the far edge there.
 * `isBeside`: directly under or above the box instead, for a graph that can be higher than the pane, whose far edge may be out of sight.
 * `box` is null for a file without a place in the graph: the last row counts it, so the card leaves that one free.
 */
export function cardOver(facts: Facts, box: { top: number; bottom: number } | null, { columns, rows, margin, isBeside = false }: { columns: number; rows: number; margin: number; isBeside?: boolean }): { card: Card; spot: Spot } {
  const above = box ? box.top : rows - 1, below = box ? rows - box.bottom - 1 : 0, inside = columns - 2 * margin
  const card = cardWithin({ ...facts, columns: inside }, Math.max(above, below))
  const top = isBeside && box ? (above >= below ? box.top - card.rows : box.bottom + 1) : above >= below ? 0 : rows - card.rows
  return { card, spot: { left: margin, top, columns: inside, rows: card.rows } }
}

/** With a `spot` the card floats there, on a ground of its own that hides the graph under it; without one it has its place among the rows of the pane. */
export function renderCard(table: Table, { lines, keys, frame, columns }: Card, isAwake: boolean, spot?: Spot) {
  const { Box } = table
  return (
    <Box
      key="card" flexDirection="column" {...(frame && { borderStyle: 'round', borderColor: frame, paddingX: 1 })}
      {...(spot && { position: 'absolute', left: spot.left, top: spot.top, width: spot.columns, height: spot.rows, backgroundColor: 'userMessageBackground' })}
    >
      {lines.map((segs, i) => segLine(table, `line-${i}`, segs, columns))}
      {keys.map((row, i) => (
        <Box key={`keys-${i}`} gap={KEY_GAP}>{buttons(table, row, isAwake)}</Box>
      ))}
    </Box>
  )
}
