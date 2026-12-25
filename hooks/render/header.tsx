// Pure: the pane's first rows: the graph view's title, the keys, and which turn is shown (F13).
import type { Elements } from 'claude-code'
import type { EarlierTurn } from '../model/timeline'
import { segLine } from './graph'
import { KEY_GAP, buttons, keyRows, type Key } from './keys'
import { cols, dim, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

const TITLE = '✻ CC Graph'

/** The rows of keys and the line under them, each one drawn row. The line is there at live too, or every box would move when the person steps back: a box's place depends on the raster's height. */
export type Header = { isGraph: boolean; keys: Key[][]; turn: Seg[]; rows: number }

/** `turn 11 of 60 · compacted · earliest kept · live has moved on` */
const turnWords = ({ turn, of, isCompacted, isEarliest, hasMovedOn }: EarlierTurn) =>
  [`turn ${turn} of ${of}`, ...(isCompacted ? ['compacted'] : []), ...(isEarliest ? ['earliest kept'] : []), ...(hasMovedOn ? ['live has moved on'] : [])].join(' · ')

/** `earlier`: the earlier turn shown, null at live. `isGraph`: with the graph view's title and tagline, which the list has not (F09-R11). */
export function headerOf(keys: Key[], earlier: EarlierTurn | null, columns: number, isGraph: boolean): Header {
  const rows = keyRows(keys, columns, isGraph ? cols(TITLE) : 0)
  const atLive = [{ text: 'live' }, ...(isGraph ? [dim('  '), dim('what Claude knows')] : [])]
  return { isGraph, keys: rows, turn: earlier ? [{ text: turnWords(earlier), bold: true }] : atLive, rows: rows.length + 1 }
}

export const renderHeader = ({ Box, Text, Button }: Table, header: Header, columns: number) => (
  <Box key="header" flexDirection="column">
    {header.keys.map((row, i) => (
      <Box key={`keys-${i}`} gap={KEY_GAP}>
        {i === 0 && header.isGraph && <Text bold><Text color="claude">✻</Text>{TITLE.slice(1)}</Text>}
        {buttons({ Button }, row)}
      </Box>
    ))}
    {segLine({ Text }, 'turn', header.turn, columns)}
  </Box>
)
