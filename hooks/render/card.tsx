// Pure: the card of the selected file (F11), between the header and the graph or list.
import type { Elements } from 'claude-code'
import type { Agent, Edge, FileNode, Graph, ThinkingNote, Why } from '../../types'
import { plural } from '../parse/measure'
import { segLine } from './graph'
import { CHANGE_WORD, STATE_WORD } from './legend'
import { badge, fit, fitPath } from './list'
import { CHANGE_TONE, STATE_TONE, TONE, solid } from './palette'
import { cols, wrapSegs, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

/** An action on the selected file, drawn as `x: Close` and keyed `card-x`. */
export type CardKey = { hotkey: string; label: string; press: () => Promise<unknown> }

/** What the card shows: its lines and its rows of keys, each one drawn row; `rows` counts both, and is what the graph gives up to it. */
export type Card = { lines: Seg[][]; keys: CardKey[][]; rows: number }

const INDENT = '  '
// The most entries under a heading, so that a file with many importers leaves the graph its rows.
const SHOWN = 3
const KEY_GAP = 2, KEY_COLUMNS = 3

/** A heading and its first entries, one row each, the heading with "3 of 11 shown" when there are more; nothing without entries. */
const section = (title: string, entries: Seg[][]): Seg[][] => (entries.length ? [
  [{ text: title, bold: true }, ...(entries.length > SHOWN ? [dim(`  ${SHOWN} of ${entries.length} shown`)] : [])],
  ...entries.slice(0, SHOWN).map(e => [{ text: INDENT }, ...e]),
] : [])

const dim = (text: string): Seg => ({ text, dim: true })

/** What of the file is in context, a subagent's kept apart from the conversation's: `partly read · ≈100 tokens · first 10 lines`. */
const stateSegs = (n: FileNode): Seg[] => [
  { text: STATE_WORD[n.state], color: STATE_TONE[n.state].key },
  dim(`${solid(n.state) && !n.mainLoop ? ' · subagents only' : ''} · ${n.tokens === null ? 'size unknown' : `≈${plural(n.tokens, 'token')}`}${n.seen && ` · ${n.seen}`}`),
]

/** `edited +3 −1 · changed by …`: the change and its reason; no change, nothing. */
const changeSegs = (n: FileNode): Seg[] => (n.change ? [
  { text: n.change === 'external' || n.change === 'blind' ? CHANGE_WORD[n.change] : badge(n)!, color: CHANGE_TONE[n.change].key },
  ...(n.reason ? [dim(` · ${n.reason}`)] : []),
] : [])

/** The files at the other end of this file's import edges, the never opened first, then the newest: `src/api/users.ts (never opened) (path guessed)`. */
const importEntries = (graph: Graph, edges: Edge[], end: 'from' | 'to', columns: number): Seg[][] =>
  edges.flatMap(e => (graph.files[e[end]] ? [{ n: graph.files[e[end]]!, guessed: e.guessed }] : []))
    .sort((a, b) => Number(b.n.state === 'ghost') - Number(a.n.state === 'ghost') || b.n.touched - a.n.touched)
    .map(({ n, guessed }) => {
      const [text, marks] = fitPath(n.path, [...(n.state === 'ghost' ? [' (never opened)'] : []), ...(guessed ? [' (path guessed)'] : [])], columns)
      return [{ text }, dim(marks)]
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

/** The keys in their order, as many to a row as `columns` hold; a plain Button draws "x: " before its label, and a label wider than the pane is cut. */
function keyRows(keys: CardKey[], columns: number): CardKey[][] {
  const rows: CardKey[][] = []
  let room = 0
  for (const k of keys) {
    const label = fit(k.label, columns - KEY_COLUMNS), width = KEY_COLUMNS + cols(label)
    if (rows.length && room >= KEY_GAP + width) room -= KEY_GAP + width
    else { rows.push([]); room = columns - width }
    rows.at(-1)!.push({ ...k, label })
  }
  return rows
}

/** Everything the card can say; `thinking` oldest first. */
type Facts = { graph: Graph; file: FileNode; agents: Record<string, Agent>; thinking: ThinkingNote[]; why: Why | null; keys: CardKey[]; columns: number }

export function cardOf({ graph, file, agents, thinking, why, keys, columns }: Facts): Card {
  const edges = graph.edges.filter(e => e.kind === 'import'), room = columns - cols(INDENT)
  const slash = file.path.lastIndexOf('/') + 1
  const lines = [
    ...wrapSegs([dim(file.path.slice(0, slash)), { text: file.path.slice(slash), bold: true }], columns), // whole: nowhere else shows a long path to its end
    ...wrapSegs(stateSegs(file), columns),
    ...wrapSegs(changeSegs(file), columns),
    ...section('Imports', importEntries(graph, edges.filter(e => e.from === file.path), 'to', room)),
    ...section('Imported by', importEntries(graph, edges.filter(e => e.to === file.path), 'from', room)),
    ...section('Subagents', file.agents.map(id => agentEntry(id, agents[id])).reverse()),
    ...section('Thinking', thinking.filter(t => t.files.includes(file.path)).slice(-SHOWN).reverse().map(t => thoughtEntry(t, room))),
    ...(why?.path === file.path ? sideAnswer(why, columns) : []),
  ]
  const rows = keyRows(keys, columns)
  return { lines, keys: rows, rows: lines.length + rows.length }
}

export const renderCard = ({ Box, Text, Button }: Table, card: Card, columns: number) => (
  <Box key="card" flexDirection="column">
    {card.lines.map((segs, i) => segLine({ Text }, `line-${i}`, segs, columns))}
    {card.keys.map((row, i) => (
      <Box key={`keys-${i}`} gap={KEY_GAP}>
        {row.map(k => <Button plain key={`card-${k.hotkey}`} hotkey={k.hotkey} onPress={k.press}>{k.label}</Button>)}
      </Box>
    ))}
  </Box>
)
