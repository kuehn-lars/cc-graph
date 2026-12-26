// Pure: one row of coloured text, the only way the views draw one.
import type { Elements } from 'claude-code'
import { TONE } from './palette'
import { cols, cutSegs, tail, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Text'>

/** What the surfaces that draw app UI say beside the point: a folder, a heading, a count. */
export const QUIET = { size: 'footnote', color: TONE.inactive.key } as const

export const segTexts = ({ Text }: Table, segs: Seg[]) =>
  segs.map((s, i) => <Text key={`s${i}`} color={s.color} backgroundColor={s.bg} dimColor={s.dim} bold={s.bold} underline={s.underline}>{s.text}</Text>)

/** A line of segments cut to `columns` (F09-R21), `key` for the test and the engine; an empty line keeps its row, and one with a character wider than `cols` knows still takes one row. */
export function segLine(table: Table, key: string, segs: Seg[], columns: number) {
  const { Text } = table, line = cutSegs(segs, columns)
  return <Text key={key} wrap="truncate-end">{line.length ? segTexts(table, line) : ' '}</Text>
}

/** A path with its folders dimmed and its file name bold, `…` for what leaves from its start in `columns`. */
export function pathSegs(path: string, columns = Infinity): Seg[] {
  const shown = cols(path) <= columns ? path : `…${tail(path, columns - 1)}` // ponytail: a file name wider than the pane loses its start too
  const slash = shown.lastIndexOf('/') + 1
  return [...(slash ? [{ text: shown.slice(0, slash), dim: true }] : []), { text: shown.slice(slash), bold: true }]
}
