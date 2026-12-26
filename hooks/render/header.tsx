// Pure: the pane's first rows: its name and the keys, and the timeline with the turn that is shown (F13).
import type { Elements } from 'claude-code'
import type { EarlierTurn } from '../model/timeline'
import { KEY_GAP, buttons, keyRows, type Key } from './keys'
import { segLine, segTexts } from './line'
import { dim, segCols, type Seg } from './width'

type Table = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

// From Claude's orange to the colour of what is in context. Theme keys, so it follows the person's theme.
const GRADIENT = ['claude', 'bashBorder', 'autoAccept', 'suggestion']
/** `text` in the colours of the gradient, as far as it reaches over `width` columns. */
const graded = (text: string, width = text.length): Seg[] =>
  GRADIENT.flatMap((color, i) => {
    const part = text.slice(Math.round((i * width) / GRADIENT.length), Math.round(((i + 1) * width) / GRADIENT.length))
    return part ? [{ text: part, color }] : []
  })

// F09-R11
const TITLE: Seg[] = [{ text: '✻ ', color: 'claude', bold: true }, ...graded('CC Graph').map(s => ({ ...s, bold: true }))]

/** The rows of keys and the timeline under them, each one drawn row. The timeline is there at live too, or every box would move when the person steps back: a box's place depends on the raster's height. */
export type Header = { keys: Key[][]; earlier: EarlierTurn | null; rows: number }

/** `earlier`: the earlier turn shown, null at live. */
export function headerOf(keys: Key[], earlier: EarlierTurn | null, columns: number): Header {
  const inGroups = keyRows(keys, columns, segCols(TITLE))
  const rows = inGroups.length > 1 ? keyRows(keys.map(k => ({ ...k, isApart: false })), columns, segCols(TITLE)) : inGroups // the line between the groups goes before a key does
  return { keys: rows, earlier, rows: rows.length + 1 }
}

/** `turn 11 of 60 · compacted · earliest kept · live has moved on` */
const turnWords = ({ turn, of, isCompacted, isEarliest, hasMovedOn }: EarlierTurn) =>
  [`turn ${turn} of ${of}`, ...(isCompacted ? ['compacted'] : []), ...(isEarliest ? ['earliest kept'] : []), ...(hasMovedOn ? ['live has moved on'] : [])].join(' · ')

const MIN_TRACK = 8
/** The conversation as a line of `width` columns with a point where the shown turn is, at live its end: `━━━━━━●──────`. */
function track(earlier: EarlierTurn | null, width: number): Seg[] {
  const last = width - 1, at = !earlier ? last : earlier.of > 1 ? Math.round(((earlier.turn - 1) / (earlier.of - 1)) * last) : 0
  return [...graded('━'.repeat(at), width), { text: '●', color: earlier ? 'claude' : 'success' }, ...(at < last ? [{ text: '─'.repeat(last - at), color: 'subtle' }] : [])]
}

/** `isAwake`: whether the keys can be used now: false in a terminal pane without the keyboard. `isInLayer`: the pointer layer has the keyboard, so Escape gives it back to the prompt and the pane stays open (F10). `isGrid`: whether the surface is a terminal, where the timeline is drawn in characters and a line says how to reach and leave the keys. */
export type Keyboard = { isAwake: boolean; isInLayer: boolean; isGrid: boolean }

export function renderHeader(table: Table, { keys, earlier }: Header, columns: number, { isAwake, isInLayer, isGrid }: Keyboard) {
  const { Box, Text } = table
  const turn: Seg[] = [{ text: earlier ? turnWords(earlier) : 'live', color: earlier ? 'claude' : 'success', bold: true }]
  const hint = isGrid ? [dim(isInLayer ? 'esc for the prompt' : isAwake ? 'esc closes' : 'ctrl+x tab for the keys')] : []
  const room = columns - segCols(turn) - KEY_GAP - (isGrid ? segCols(hint) + KEY_GAP : 0)
  return (
    <Box key="header" flexDirection="column">
      {keys.map((row, i) => (
        <Box key={`keys-${i}`} gap={KEY_GAP}>
          {i === 0 && <Text>{segTexts(table, TITLE)}</Text>}
          {buttons(table, row, isAwake)}
        </Box>
      ))}
      <Box key="where" gap={KEY_GAP}>
        {segLine(table, 'turn', turn, columns)}
        {isGrid && room >= MIN_TRACK && segLine(table, 'track', track(earlier, room), room)}
        {isGrid && room >= 0 && segLine(table, 'hint', hint, columns)}
      </Box>
    </Box>
  )
}
