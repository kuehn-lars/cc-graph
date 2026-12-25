// Pure: the pane's first rows: the graph view's title, the keys, and which turn is shown (F13).
import type { Elements } from 'claude-code'
import type { Graph } from '../../types'
import { segLine } from './graph'
import { KEY_GAP, buttons, keyRows, type Key } from './keys'
import { cols, dim, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

const TITLE = '✻ CC Graph'

/** The rows of keys and the line under them, each one drawn row. The line is there at live too, or every box would move when the person steps back: a box's place depends on the raster's height. */
export type Header = { isGraph: boolean; keys: Key[][]; turn: Seg[]; rows: number }

/** `shown`: the turn shown, null at live; `turn`: the current one; `live`: the live graph, also while an earlier turn is shown; `isEarliest`: the turns before the one shown were folded away; `hasMovedOn`: live changed since the person left it. */
type Facts = { keys: Key[]; shown: number | null; turn: number; live: Graph; isEarliest: boolean; hasMovedOn: boolean; columns: number }

/** `turn 11 of 60 · compacted · earliest kept · live has moved on`: the turn shown, of the current one. The marks of `live` say whether it holds a compaction, because one that came after the turn is in the live graph alone. */
function turnWords({ shown, turn, live, isEarliest, hasMovedOn }: Facts) {
  const isCompacted = live.compactions.some(c => c.turn === shown)
  return [`turn ${shown} of ${turn}`, ...(isCompacted ? ['compacted'] : []), ...(isEarliest ? ['earliest kept'] : []), ...(hasMovedOn ? ['live has moved on'] : [])].join(' · ')
}

/** `isGraph`: with the graph view's title and tagline, which the list has not (F09-R11). */
export function headerOf(facts: Facts, isGraph: boolean): Header {
  const rows = keyRows(facts.keys, facts.columns, isGraph ? cols(TITLE) : 0)
  const atLive = [{ text: 'live' }, ...(isGraph ? [dim('  '), dim('what Claude knows')] : [])]
  return { isGraph, keys: rows, turn: facts.shown === null ? atLive : [{ text: turnWords(facts), bold: true }], rows: rows.length + 1 }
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
