// Pure: the list view. Takes the element table from `$.ui.resolve(e)` and the graph; returns a tree.
import type { Elements } from 'claude-code'
import type { FileNode, Fill, Graph, MemoryNote, ThinkingNote } from '../../types'
import { fileName } from '../layout/seed'
import { worktreeName } from '../model/node'
import { blindSpots } from './blind'
import { GLYPH } from './palette'
import { count, meterLine } from './meter'
import { cols, cutSegs, tail } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

// F08-R8: the first nine rows carry a hotkey 1 to 9, and a plain Button draws "N: " (3 columns) before its text.
const HOTKEY_ROWS = 9
const LABEL_COLUMNS = 3
// F08-R13: every row starts with a 2-column slot, "▸ " on the selected one.
const MARK = '▸ '
const MARK_COLUMNS = 2

export const badge = (n: FileNode) =>
  n.change === 'edited' ? (n.added || n.removed ? `edited +${n.added} −${n.removed}` : 'edited') : n.change === 'created' ? (n.added ? `created +${n.added}` : 'created') : n.change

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

/** `● path  edited +3 −1  ≈414 · 49 lines` in at most `columns` columns: the badge is left out when the file has no change; what does not fit goes as `fitPath` says, the size before the badge. */
function row(n: FileNode, columns: number, edge = '') {
  const head = `${GLYPH[n.state]} `
  const parts = [badge(n), n.mainLoop || !n.agents.length ? '' : 'agent', worktreeName(n) ? 'worktree' : '', `≈${n.tokens ?? '?'} · ${n.seen || 'never opened'}`, edge].filter(Boolean) // F15-R2: a ghost nobody touched is no subagent's
  return head + fitPath(n.path, parts.map(p => `  ${p}`), columns - cols(head)).join('')
}

// F08-R6: a line is cut from its end to `columns` and closed by "…"; wide characters count two columns (cutSegs).
export const fit = (line: string, columns: number) => (cols(line) <= columns ? line : cutSegs([{ text: line }], columns).map(s => s.text).join(''))

// F08-R5, docs/data-model.md (Limits): the footer shows the newest five notes, one line each.
export const FOOTER_NOTES = 5

// F04-R4: `Memory  ≈150 (+1 unknown)`; a note of unknown size is counted apart, as the meter does (I1).
function memoryTotal(notes: MemoryNote[]) {
  const unknown = notes.filter(n => n.tokens === null).length
  return `Memory  ≈${count(notes.reduce((s, n) => s + (n.tokens ?? 0), 0))}${unknown ? ` (+${unknown} unknown)` : ''}`
}

const memoryRow = (n: MemoryNote) => `■ ${[n.type, n.path, n.reason, `≈${n.tokens === null ? '?' : count(n.tokens)}`].filter(Boolean).join('  ')}`

// F05-R8: the newest 3 notes, newest first: `turn 4  Check the limiter.  → login.ts, rateLimit.ts`; no arrow part without files.
// The text gives way first, so the files stay; only when not even "…" fits beside them is the whole row cut.
const THINKING_ROWS = 3
function thinkingRow(n: ThinkingNote, columns: number) {
  const head = `turn ${n.turn}  `, line = n.text.split('\n').find(l => l.trim()) ?? ''
  const arrow = n.files.length ? `  → ${n.files.map(fileName).join(', ')}` : ''
  const room = columns - cols(head) - cols(arrow)
  return room < 1 ? fit(head + line + arrow, columns) : head + fit(line, room) + arrow
}

/** `thinking` null: capture is off, and the section is left out (F05-R5). */
export function renderList({ Box, Text, Button }: Table, graph: Graph, fill: Fill | null, memory: MemoryNote[], notes: string[], columns: number, selected: string | null, select: (path: string) => void, showBlind = true, thinking: ThinkingNote[] | null = null) {
  const files = Object.values(graph.files).sort((a, b) => b.touched - a.touched)
  const edges = edgeWords(graph)
  const blind = blindSpots(graph)
  return (
    <Box flexDirection="column">
      <Text>{fit(meterLine(graph, fill), columns)}</Text>
      <Text bold>Files</Text>
      {files.length === 0 && <Text dimColor>Nothing read yet.</Text>}
      {files.map((n, i) => (
        // F08-R8: the first nine rows give up the label's columns.
        <Button plain key={n.path} hotkey={i < HOTKEY_ROWS ? String(i + 1) : undefined} onPress={() => select(n.path)}>
          <Text>{n.path === selected ? MARK : ' '.repeat(MARK_COLUMNS)}</Text>
          <Text>{row(n, columns - MARK_COLUMNS - (i < HOTKEY_ROWS ? LABEL_COLUMNS : 0), edges.get(n.path))}</Text>
        </Button>
      ))}
      {memory.length > 0 && <Text bold>{fit(memoryTotal(memory), columns)}</Text>}
      {memory.map(n => <Text key={n.path}>{fit(memoryRow(n), columns)}</Text>)}
      {thinking && <Text bold>Thinking</Text>}
      {thinking && thinking.length === 0 && <Text dimColor>{fit('No thinking captured yet.', columns)}</Text>}
      {thinking?.slice(-THINKING_ROWS).reverse().map(n => <Text key={`thinking-${n.turn}-${n.step}`}>{thinkingRow(n, columns)}</Text>)}
      {showBlind && <Text bold>Blind spots</Text>}
      {showBlind && blind.length === 0 && <Text dimColor>No blind spots.</Text>}
      {showBlind && blind.map(b => <Text key={b}>{fit(b, columns)}</Text>)}
      {notes.slice(-FOOTER_NOTES).map((n, i) => <Text key={`note-${i}`} dimColor>{fit(n, columns)}</Text>)}
    </Box>
  )
}
