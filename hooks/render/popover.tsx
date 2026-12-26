// Pure: the card of the selected file (F11) where the surface draws app UI: a popover at its file in the graph (F10), or the same card above the list. The terminal's is in `card.tsx`.
// The app's font is proportional and wraps by itself: the widths here are estimates, for the card's own width and for where it goes. Nothing depends on two rows lining up.
import type { Elements } from 'claude-code'
import type { FileNode, Graph } from '../../types'
import { fileName } from '../layout/seed'
import { agentWords, changeSegs, contextSegs, importEdges, thoughtLine, thoughtsOn, type Facts } from './card'
import type { Key } from './keys'
import { overlap } from './label'
import { QUIET, segTexts } from './line'
import { GLYPH, STATE_TONE, TONE } from './palette'
import type { Spot } from './place'
import { COLUMN_PX, ROW_PX, cut, segWidth, textWidth, type Seg } from './width'

type Table = Pick<Elements['desktop'], 'Box' | 'Text' | 'Button'>

/** A row of a section: what stands first, the quiet words after it, and for a file the path it leads to. */
type Entry = { key: string; text: string; aside: string; path?: string }
type Section = { title: string; entries: Entry[]; more: number }
/** `sections`: what stands beside each other, by rows. */
export type Popover = { file: FileNode; name: string; folder: string; facts: Seg[][]; answer: { text: string; isFailure: boolean; isPending: boolean } | null; sections: Section[][]; keys: Key[]; columns: number; rows: number }

const MIN_COLUMNS = 34, MAX_COLUMNS = 48 // the keys in one row, and about 60 characters a line
const SIDES = 1.5 // the columns of room at each side of the text
const BETWEEN = 2 // and between two sections beside each other
const NAME = 17, SMALL = 12 // the pixels of the text sizes `heading` and `footnote`; `body` is 14
const PADDING = 0.6, GAP = 0.6 // rows
const FRAME_PX = 2, BUTTONS_PX = 30, ACTIONS_PX = 265 // the keys in one row
/** The rows between a file and its card. */
const AIR = 0.4
// The entries a section shows over the graph: a card that lists all importers of a much used file would hide the graph. Beside the list it has them all.
const MAX_ENTRIES = 5

const entriesOf = (graph: Graph, path: string, end: 'from' | 'to'): Entry[] =>
  importEdges(graph, path, end).map(({ n, guessed }) => {
    const name = fileName(n.path), marks = [...(n.state === 'ghost' ? ['never opened'] : []), ...(guessed ? ['path guessed'] : [])]
    return { key: `card-${end}-${n.path}`, text: name, aside: [...marks, n.path.slice(0, -name.length)].filter(Boolean).join(' · '), path: n.path }
  })

/** The lines a text takes in `room` pixels, broken at its spaces. */
function linesIn(text: string, room: number, size = 14, isBold = false) {
  let lines = 1, left = room
  for (const word of text.split(/\s+/)) {
    const w = textWidth(`${word} `, size, isBold)
    if (w <= left) left -= w
    else { lines += Math.max(1, Math.ceil(w / room)); left = room - (w % room) }
  }
  return lines
}

/** What the card says of a file, and the cells it takes in a pane of `columns`. `max`: the entries it shows of a section. */
export function popoverOf({ graph, file, agents, thinking, why, keys, columns: pane }: Facts, max = MAX_ENTRIES): Popover {
  const name = fileName(file.path), folder = file.path.slice(0, -name.length)
  const change = changeSegs(file), facts = [[{ text: `${GLYPH[file.state]} `, color: STATE_TONE[file.state].key }, ...contextSegs(file)], ...(change.length ? [change] : [])]
  const section = (title: string, entries: Entry[]): Section[] => (entries.length ? [{ title: entries.length > 1 ? `${title} ${entries.length}` : title, entries: entries.slice(0, max), more: Math.max(0, entries.length - max) }] : [])
  const links = [...section('Imports', entriesOf(graph, file.path, 'to')), ...section('Imported by', entriesOf(graph, file.path, 'from'))]
  const isPair = links.length > 1 && pane >= MAX_COLUMNS // side by side they make the card a third lower, and it hides less
  const sections = [...(isPair ? [links] : links.map(s => [s])), ...[
    ...section('Subagents', file.agents.map((id): Entry => { const [text, aside] = agentWords(id, agents[id]); return { key: `agent-${id}`, text, aside } }).reverse()),
    ...section('Thinking', thoughtsOn(thinking, file.path).map((t): Entry => {
      const { text, whole } = thoughtLine(t), aside = `turn ${t.turn} · ${t.chars} characters`, shown = cut(whole ? text : `${text}…`, 14, (Math.min(pane, MAX_COLUMNS) - 2 * SIDES - 2) * COLUMN_PX - textWidth(aside, SMALL))
      return { key: `thought-${t.turn}-${t.step}`, text: shown, aside: shown === text ? `turn ${t.turn}` : aside }
    })),
  ].map(s => [s])]
  const answer = why?.path === file.path ? { text: why.pending ? 'Waiting for the answer…' : why.text ?? why.failure ?? '', isFailure: !!why.failure, isPending: why.pending } : null

  const entryWidth = (e: Entry) => textWidth(e.text, 14) + textWidth(e.aside, SMALL) + COLUMN_PX
  const widest = Math.max(textWidth(name, NAME, true) + 40, textWidth(folder, SMALL), ...facts.map(f => segWidth(f)), ...sections.flatMap(row => Math.max(...row.flatMap(s => s.entries.map(entryWidth))) * row.length + (row.length - 1) * BETWEEN * COLUMN_PX))
  const columns = Math.min(pane, answer ? MAX_COLUMNS : Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.ceil(widest / COLUMN_PX) + 2 * SIDES)))
  const room = (columns - 2 * SIDES) * COLUMN_PX, gap = GAP * ROW_PX, text = (segs: Seg[]) => segs.map(s => s.text).join('')
  const height = FRAME_PX + 2 * PADDING * ROW_PX + ROW_PX * (linesIn(name, room - 40, NAME, true) + (folder ? linesIn(folder, room, SMALL) : 0) + facts.reduce((n, f) => n + linesIn(text(f), room), 0))
    + (answer ? gap + ROW_PX * (1 + linesIn(answer.text, room)) : 0)
    + sections.reduce((h, row) => h + gap + ROW_PX * Math.max(...row.map(s => 1 + s.entries.length + (s.more ? 1 : 0))), 0)
    + 2 * gap + BUTTONS_PX * Math.ceil(ACTIONS_PX / room)
  return { file, name, folder, facts, answer, sections, keys, columns, rows: Math.ceil(height / ROW_PX + AIR) }
}

/** Where a card opened: kept for as long as its file is selected, so that an answer that makes it longer, or Claude's work, doesn't move it to the other side. */
export type Opened = { path: string; isOver: boolean; align: Align }
/** Which side of the card stands where: its left side at the file's, its middle at the file's, its right side at the file's, or only a corner of it under the file, the rest beside. */
type Align = 'start' | 'middle' | 'end' | 'before' | 'after'
const ALIGNS: Align[] = ['start', 'middle', 'end', 'before', 'after'], CORNER = 4

/**
 * F10: the card directly under its file or directly above it, in the place that hides the least: of the files it lists before all, then of the others.
 * Under the file there is always room, as the pane scrolls: past the graph's foot the card makes the pane longer.
 */
export function popoverSpot({ columns, rows }: Pick<Popover, 'columns' | 'rows'>, path: string, box: Spot, files: ({ path: string } & Spot)[], listed: Set<string>, graph: { columns: number; rows: number; margin: number }, before: Opened | null): { spot: Spot; opened: Opened } {
  const end = box.left + box.columns
  const lefts: Record<Align, number> = { start: box.left, middle: box.left + ((box.columns - columns) >> 1), end: end - columns, before: box.left + CORNER - columns, after: end - CORNER }
  const place = ({ isOver, align }: Omit<Opened, 'path'>): Spot => ({ left: Math.max(graph.margin, Math.min(lefts[align], graph.columns - graph.margin - columns)), top: isOver ? box.top - rows : box.top + box.rows, columns, rows })
  const all = [false, true].flatMap(isOver => ALIGNS.map(align => ({ path, isOver, align }))).filter(o => !o.isOver || box.top >= rows)
  // How much of the files a place hides, a listed one for ten others; below the graph's foot a card asks to be scrolled to.
  const cost = (spot: Spot) => files.reduce((n, f) => n + (overlap(spot, f) / (f.columns * f.rows)) * (listed.has(f.path) ? 10 : 1), 0) + Math.max(0, spot.top + rows - graph.rows) / rows
  const kept = before?.path === path && all.find(o => o.isOver === before.isOver && o.align === before.align)
  const opened = kept || all.reduce((best, o) => (cost(place(o)) < cost(place(best)) ? o : best))
  return { spot: place(opened), opened }
}

/** The files a card lists with their places in the graph, by the entries it shows. */
export const listedIn = (p: Popover) => new Set(p.sections.flat().flatMap(s => s.entries.flatMap(e => e.path ?? [])))

/** In `columns`: the quiet words give way first, then the name. */
function entryRow({ Box, Text, Button }: Table, e: Entry, columns: number, select: (path: string) => Promise<unknown>) {
  const row = (
    <Box key={`row-${e.key}`} gap={1}>
      <Box flexShrink={0}><Text wrap="truncate-end" hover={e.path ? { underline: true } : undefined}>{cut(e.text, 14, columns * COLUMN_PX)}</Text></Box>
      {e.aside && <Text {...QUIET} wrap="truncate-end">{e.aside}</Text>}
    </Box>
  )
  return e.path ? <Button plain key={e.key} label={`${e.text} · ${e.aside}`} onPress={() => select(e.path!)}>{row}</Button> : row
}

/**
 * The card: the name and what closes it, the folder, the state and the change, the answer to "Ask why", the files it is linked to, each a button that leads there, and the keys with one main action.
 * At `opened` it floats over a graph of `graphRows`: under its file from that row down, or above it up from there, as high as what it holds and not as an estimate says. Without it the card has its place among the rows of the pane.
 */
export function renderPopover(table: Table, card: Popover, select: (path: string) => Promise<unknown>, over?: { spot: Spot; isOver: boolean; graphRows: number }) {
  const { Box, Text, Button } = table, { file, name, folder, facts, answer, sections, keys, columns } = card
  const widthIn = (row: Section[]) => Math.floor((columns - 2 * SIDES - (row.length - 1) * BETWEEN) / row.length)
  const close = keys.find(k => k.hotkey === 'x'), actions = keys.filter(k => k !== close)
  const at = over && { position: 'absolute' as const, left: over.spot.left, width: columns, ...(over.isOver ? { bottom: over.graphRows - over.spot.top - over.spot.rows, paddingBottom: AIR } : { top: over.spot.top, paddingTop: AIR }) }
  return (
    <Box key="card" flexDirection="column" {...(at ?? { width: columns })}>
      <Box key="card-stand" flexDirection="column">
        {over && <Box key="card-shade" position="absolute" left={0} right={0} top={0} bottom={0} blur={1.2} backgroundColor="inverseText" />}
        <Box key="card-body" flexDirection="column" paddingX={SIDES} paddingY={PADDING} rowGap={GAP} borderStyle="round" borderColor="promptBorder" backgroundColor="userMessageBackground">
          <Box key="card-what" flexDirection="column">
            <Box key="card-head" justifyContent="space-between" alignItems="flex-start" gap={1}>
              <Text key="name" size="heading" weight="semibold" strikethrough={file.change === 'deleted' || undefined}>{name}</Text>
              {close && <Button key={close.key} hotkey={close.hotkey} label={close.label} dimColor onPress={close.press}>✕</Button>}
            </Box>
            {folder && <Text key="folder" {...QUIET}>{folder}</Text>}
          </Box>
          <Box key="card-facts" flexDirection="column">{facts.map((segs, i) => <Text key={`fact-${i}`}>{segTexts(table, segs)}</Text>)}</Box>
          {answer && (
            <Box key="card-answer" flexDirection="column">
              <Text {...QUIET}>Side answer, not added to the conversation</Text>
              <Text color={answer.isFailure ? TONE.blind.key : undefined} dimColor={answer.isPending || undefined}>{answer.text}</Text>
            </Box>
          )}
          {sections.map((row, i) => (
            <Box key={`card-links-${i}`} columnGap={BETWEEN}>{row.map(s => (
              <Box key={`card-${s.title}`} flexDirection="column" width={widthIn(row)}>
                <Text {...QUIET} weight="medium">{s.title}</Text>
                {s.entries.map(e => entryRow(table, e, widthIn(row), select))}
                {s.more > 0 && <Text {...QUIET}>{`+${s.more} more in the list`}</Text>}
              </Box>
            ))}</Box>
          ))}
          <Box key="card-keys" gap={1} flexWrap="wrap">
            {actions.map((k, i) => <Button key={k.key} hotkey={k.hotkey} label={k.label} variant={i === 0 ? 'primary' : 'secondary'} onPress={k.press}>{keyWords(table, k.label)}</Button>)}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

/** `Ask why (1 model call)`: what is in brackets quieter than the rest, and shorter; the button's own label has all of it. */
function keyWords({ Text }: Pick<Table, 'Text'>, label: string) {
  const [, word, aside] = /^(.*) \((.*)\)$/.exec(label) ?? [, label]
  return aside ? [`${word} `, <Text key="aside" dimColor size="footnote">{aside.replace('model ', '')}</Text>] : word
}
