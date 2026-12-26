// Pure: the list view. Takes the element table from `$.ui.resolve(e)` and the graph; returns a tree.
import type { Elements } from 'claude-code'
import type { FileNode, Fill, Graph, MemoryNote, ThinkingNote } from '../../types'
import { fileName } from '../layout/seed'
import { worktreeName } from '../model/node'
import { blindSpots } from './blind'
import { CHANGE_WORD } from './legend'
import { pathSegs, segLine, segTexts } from './line'
import { count, meterSegs } from './meter'
import { CHANGE_TONE, GLYPH, STATE_TONE, TONE } from './palette'
import { cols, cutSegs, dim, segCols, tail, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

// F08-R8: the first nine files carry a hotkey 1 to 9, and a plain Button draws "N: " (3 columns) before its text.
const HOTKEY_ROWS = 9
const LABEL_COLUMNS = 3
// F08-R13: every row starts with a 2-column slot, "▸ " on the selected one.
const MARK = '▸ '
const MARK_COLUMNS = 2
const GAP = 2

/** The files in the order of the list. */
const byNewest = (graph: Graph) => Object.values(graph.files).sort((a, b) => b.touched - a.touched)

type Changed = Pick<FileNode, 'change' | 'added' | 'removed'>
/** The change of a file in words, the same in the list, on the card and on the label: `edited +3 −1`. */
export const badge = (n: Changed) =>
  n.change === 'edited' ? (n.added || n.removed ? `edited +${n.added} −${n.removed}` : 'edited') : n.change === 'created' ? (n.added ? `created +${n.added}` : 'created') : n.change && CHANGE_WORD[n.change]

/** The badge in its colours: the word in the change's own, the counts as a diff colours them. */
export const badgeSegs = (n: Changed): Seg[] =>
  n.change ? badge(n)!.split(/(?= [+−])/).map((text, i) => ({ text, color: (i === 0 ? CHANGE_TONE[n.change!] : text[1] === '+' ? TONE.created : TONE.blind).key })) : []

/** F09-R10 (NFR-A3): per path, "imports 2" for a file that imports, "imported by login.ts +1" for a ghost: its most recently touched importer and the count of the others. */
export function edgeWords(graph: Graph) {
  const words = new Map<string, string>()
  const importers = new Map<string, string[]>(), imports = new Map<string, number>()
  for (const e of graph.edges)
    if (e.kind === 'import' && graph.files[e.from]) {
      importers.set(e.to, [...(importers.get(e.to) ?? []), e.from])
      imports.set(e.from, (imports.get(e.from) ?? 0) + 1)
    }
  for (const n of Object.values(graph.files)) {
    const by = (importers.get(n.path) ?? []).sort((a, b) => graph.files[b]!.touched - graph.files[a]!.touched)
    if (n.state === 'ghost' && by.length) words.set(n.path, `imported by ${fileName(by[0]!)}${by.length > 1 ? ` +${by.length - 1}` : ''}`)
    else if (imports.has(n.path)) words.set(n.path, `imports ${imports.get(n.path)}`)
  }
  return words
}

/**
 * F08-R6: `path` and the words `after` it in at most `columns` columns. The path gives way first, cut from its start and led by "…"; while not even "…" and the file name fit, the last of `after` is dropped.
 */
export function fitPath(path: string, after: string[], columns: number): [path: string, after: string] {
  const parts = [...after]
  const room = () => columns - cols(parts.join(''))
  while (parts.length && cols(path) > room() && cols(fileName(path)) + 1 > room()) parts.pop()
  return [cols(path) <= room() ? path : `…${tail(path, room() - 1)}`, parts.join('')] // ponytail: a file name wider than the pane loses its start too
}

const pad = (segs: Seg[], width: number): Seg[] => (segCols(segs) < width ? [...segs, { text: ' '.repeat(width - segCols(segs)) }] : segs)

/** What a row says of a file after its path: its size, then what else, the most important first. */
function facts(n: FileNode, edge: string | undefined) {
  const tone = STATE_TONE[n.state].key, size: Seg = n.tokens === null ? dim('≈?') : { text: `≈${count(n.tokens)}`, color: tone }
  const flag = (text: string): Seg[] => [{ text, color: TONE.search.key }]
  return {
    size,
    flags: [...(n.change ? [badgeSegs(n)] : []), ...(n.mainLoop || !n.agents.length ? [] : [flag('agent')]), ...(worktreeName(n) ? [flag('worktree')] : [])], // F15-R2: a ghost nobody touched is no subagent's
    more: [[dim(n.seen || 'never opened')], ...(edge ? [[dim(edge)]] : [])],
  }
}
const spaced = (parts: Seg[][]): Seg[] => parts.flatMap(p => [{ text: ' '.repeat(GAP) }, ...p])

/**
 * The file rows as a table in at most `columns` columns: `● path  ≈414  edited +3 −1  49 lines  imports 2`. The paths stand under each other, and so do the sizes and what follows them; a size nobody knows is `≈?`.
 * F08-R6: the path column leaves room for every size and every change; a longer path is cut from its start and led by "…". In a row whose file name is too long for that column, the size leaves first and the change last, until the name fits. What Claude saw and the imports follow where there is room. Without `isGrid`, as the desktop's font is proportional and nothing can be lined up by columns, every row is one of those.
 */
export function fileRows(files: FileNode[], edges: Map<string, string>, columns: number, isGrid: boolean): Seg[][] {
  const widest = (widths: number[]) => Math.max(0, ...widths)
  const cells = files.map(n => ({ n, ...facts(n, edges.get(n.path)) }))
  const sizeWidth = widest(cells.map(c => cols(c.size.text))), room = columns - MARK_COLUMNS
  const pathWidth = !isGrid ? 0 : Math.min(widest(files.map(n => cols(n.path))), room - GAP - sizeWidth - widest(cells.map(c => segCols(spaced(c.flags)))))
  return cells.map(({ n, size, flags, more }) => {
    const glyph: Seg[] = [{ text: GLYPH[n.state], color: STATE_TONE[n.state].key }, { text: ' ' }]
    const name = Math.min(cols(n.path), 1 + cols(fileName(n.path))) // with the "…" for its folders
    const inTable = name <= pathWidth, all = [[size], ...flags]
    const after = inTable ? all : [all, ...flags.map((_, i) => flags.slice(0, flags.length - i))].find(a => name + segCols(spaced(a)) <= room) ?? []
    const path = pathSegs(n.path, inTable ? pathWidth : room - segCols(spaced(after)))
    const row = [...glyph, ...(inTable ? pad(path, pathWidth + sizeWidth - cols(size.text)) : path), ...spaced(after)]
    if (after[0]?.[0] !== size) return row
    let left = columns - segCols(row)
    for (const part of more) if ((left -= GAP + segCols(part)) >= 0) row.push(...spaced([part])); else break
    return row
  })
}

// F08-R6: a line is cut from its end to `columns` and closed by "…"; wide characters count two columns (cutSegs).
export const fit = (line: string, columns: number) => (cols(line) <= columns ? line : cutSegs([{ text: line }], columns).map(s => s.text).join(''))

// F08-R5, docs/data-model.md (Limits): the footer shows the newest five notes, one line each.
export const FOOTER_NOTES = 5
const MAX_BLIND = 5 // F07-R10

// F04-R4: `≈150 (+1 unknown)`; a note of unknown size is counted apart, as the meter does (I1).
function memoryTotal(notes: MemoryNote[]) {
  const unknown = notes.filter(n => n.tokens === null).length
  return `≈${count(notes.reduce((s, n) => s + (n.tokens ?? 0), 0))}${unknown ? ` (+${unknown} unknown)` : ''}`
}

const memoryRow = (n: MemoryNote): Seg[] => [
  { text: '■ ', color: 'planMode' }, dim(n.type), { text: '  ' }, ...pathSegs(n.path), dim(`${n.reason ? `  ${n.reason}` : ''}  ≈${n.tokens === null ? '?' : count(n.tokens)}`),
]

// F05-R8: the newest 3 notes, newest first: `turn 4  Check the limiter.  → login.ts, rateLimit.ts`; no arrow part without files.
// The text gives way first, so the files stay; only when not even "…" fits beside them is the whole row cut.
const THINKING_ROWS = 3
function thinkingRow(n: ThinkingNote, columns: number): Seg[] {
  const head = `turn ${n.turn}  `, line = n.text.split('\n').find(l => l.trim()) ?? ''
  const arrow = n.files.length ? `  → ${n.files.map(fileName).join(', ')}` : ''
  const room = columns - cols(head) - cols(arrow)
  return room < 1 ? [{ text: fit(head + line + arrow, columns) }] : [dim(head), { text: fit(line, room) }, { text: arrow, color: STATE_TONE.read.key }]
}

type Drawn = { graph: Graph; fill: Fill | null; memory: MemoryNote[]; notes: string[]; columns: number; selected: string | null; select: (path: string) => void; showBlind: boolean; thinking: ThinkingNote[] | null; warning: string | null; isAwake: boolean; isGrid: boolean }

/** `isGrid`: the surface draws every character in one cell, so columns, rules and bars line up; the others have the meter in their toolbar. `thinking` null: capture is off, and the section is left out (F05-R5). `warning`: why the list is drawn and not the graph, where the person sees it at once. */
export function renderList(table: Table, { graph, fill, memory, notes, columns, selected, select, showBlind, thinking, warning, isAwake, isGrid }: Drawn) {
  const { Box, Text, Button } = table
  const files = byNewest(graph), rows = fileRows(files, edgeWords(graph), columns - MARK_COLUMNS - LABEL_COLUMNS, isGrid), blind = showBlind ? blindSpots(graph) : []
  /** `Files ─────────`: a heading, what it counts, and a rule to the edge. */
  const heading = (title: string, aside = '', color?: string) => {
    const room = columns - cols(title) - (aside ? cols(aside) + 1 : 0) - 1
    return (
      <Box key={`heading-${title}`} gap={1} {...(!isGrid && { paddingTop: 0.5 })}>
        <Text bold color={color} wrap="truncate-end">{fit(title, columns)}</Text>
        {!!aside && room >= 0 && <Text dimColor>{aside}</Text>}
        {isGrid && room > 0 && <Text wrap="truncate-end" color={TONE.subtle.key}>{'─'.repeat(room)}</Text>}
      </Box>
    )
  }
  const none = (text: string) => <Text key={text} dimColor>{fit(text, columns)}</Text>
  const blindSection = showBlind && [
    heading('Blind spots', blind.length ? String(blind.length) : '', blind.length ? CHANGE_TONE.blind.key : undefined),
    blind.length === 0 && none('No blind spots.'),
    ...blind.slice(0, MAX_BLIND).map(({ file, reason }) => segLine(table, `blind-${file.path}`, [...pathSegs(file.path), dim(`  ${reason}`)], columns)),
  ]
  return (
    <Box flexDirection="column">
      {warning && <Text key="warning" color="warning">{fit(warning, columns)}</Text>}
      {isGrid && segLine(table, 'meter', meterSegs(graph, fill, showBlind), columns)}
      {blind.length > 0 && blindSection}
      {heading('Files', files.length ? String(files.length) : '')}
      {files.length === 0 && none('Nothing read yet.')}
      {files.length === 0 && none('Every file Claude reads, searches or changes appears here.')}
      {files.map((n, i) => isGrid ? (
        // F08-R8: a row without a hotkey leaves the label's columns empty, so all rows line up.
        <Button plain key={n.path} hotkey={i < HOTKEY_ROWS ? String(i + 1) : undefined} dimColor={!isAwake} onPress={() => select(n.path)}>
          {i >= HOTKEY_ROWS && <Text>{' '.repeat(LABEL_COLUMNS)}</Text>}
          <Text color="claude" bold>{n.path === selected ? MARK : ' '.repeat(MARK_COLUMNS)}</Text>
          <Text>{segTexts(table, rows[i]!)}</Text>
        </Button>
      ) : (
        // With a Box in it the app draws the row as it is, not as a button of its own around it.
        <Button plain key={n.path} hotkey={i < HOTKEY_ROWS ? String(i + 1) : undefined} label={n.path} onPress={() => select(n.path)}>
          <Box key={`row-${n.path}`} backgroundColor={n.path === selected ? 'userMessageBackground' : undefined} hover={{ backgroundColor: 'userMessageBackground' }}>
            <Box width={MARK_COLUMNS}><Text color={n.path === selected ? 'claude' : 'inactive'}>{n.path === selected ? '▸' : i < HOTKEY_ROWS ? String(i + 1) : ' '}</Text></Box>
            <Text wrap="truncate-end">{segTexts(table, rows[i]!)}</Text>
          </Box>
        </Button>
      ))}
      {memory.length > 0 && heading('Memory', memoryTotal(memory))}
      {memory.map(n => segLine(table, `memory-${n.path}`, memoryRow(n), columns))}
      {thinking && heading('Thinking')}
      {thinking && thinking.length === 0 && none('No thinking captured yet.')}
      {thinking?.slice(-THINKING_ROWS).reverse().map(n => segLine(table, `thinking-${n.turn}-${n.step}`, thinkingRow(n, columns), columns))}
      {blind.length === 0 && blindSection}
      {notes.slice(-FOOTER_NOTES).map((n, i) => <Text key={`note-${i}`} dimColor>{fit(n, columns)}</Text>)}
    </Box>
  )
}
