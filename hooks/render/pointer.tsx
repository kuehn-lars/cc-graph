// The pointer layer (F10): a transparent `Client` over the graph. It runs on the drawing thread, without `$`: it lights up what is under the pointer by itself, and posts what it hears.
import type { ClientPointerEvent, ClientSurface } from 'claude-code'
import type { Post } from '../parse/post'
import { boxRows, wireCells, type Hover, type Ink, type Target } from './hover'
import { isIn, labelRows, labelSpot } from './label'
import { segLine } from './line'
import { DEFAULT, NAME, TONE, brighter, hex, mix } from './palette'
import { segCols, type Seg } from './width'

/** The size of the graph under the layer, the files in it, each with its cells, the card that floats over both with its file, and what a hover draws, null where that is too much for the props. */
export type PointerProps = { columns: number; rows: number; files: Target[]; card: Target | null; hover: Hover | null }

/** Where the pointer is, the file its left button went down on, whether it is still down, and whether the window had the focus then. */
type Memory = { at: [x: number, y: number] | null; pressed: string | null; isDown: boolean; hadFocus: boolean }

const GREYS = [TONE.subtle.rgb, TONE.inactive.rgb]

/**
 * A row of the box under the pointer: its characters as they are, the name bold and underlined, so that no colour alone says which file it is (NFR-A1).
 * `fill`, the box's ground, gets brighter, and what is written on it too; a file that is not in context has none, and its greys take the text's colour. While the button is down all of it is in Claude's colour, `isMiddle` the row with the name filled with it.
 */
function litSegs(row: [Ink, string][], fill: number, isMiddle: boolean, isPressed: boolean): Seg[] {
  return row.map(([[fg, bg, isName], text]) => {
    const name = isName && { bold: true, underline: true }
    if (isPressed) return isMiddle ? { text, color: 'inverseText', bg: TONE.claude.key, ...name } : { text, color: TONE.claude.key }
    const color = fg === DEFAULT ? undefined : fg === fill ? hex(brighter(fg)) : bg === DEFAULT ? (GREYS.includes(fg) ? 'text' : hex(fg)) : bg === fill ? hex(mix(fg, NAME, 0.375)) : hex(fg)
    return { text, color, bg: bg === DEFAULT ? undefined : bg === fill ? hex(brighter(bg)) : hex(bg), ...name }
  })
}

// The most characters the lit lines may take: a `Client` that draws more than 100,000 in all is removed.
const MAX_LINES = 88_000, RUN = 190 // what a run takes besides its text

type Run = { cell: number; text: string }
/** The cells of the lit lines on a graph `columns` wide, each with its character, in few runs: along a row or down a column, a character a row, whichever is longer. None at all where they would be too much, because half of a file's lines would say something wrong. */
function runsOf(cells: Map<number, string>, columns: number): Run[] {
  const runs: Run[] = [], left = new Map([...cells].sort(([a], [b]) => a - b))
  for (const [cell, char] of left) {
    const follow = (step: number) => {
      const out = [char]
      for (let i = cell + step; left.has(i) && (step > 1 || i % columns); i += step) out.push(left.get(i)!)
      return out
    }
    const along = follow(1), down = follow(columns), [step, run] = down.length > along.length ? [columns, down] : [1, along]
    run.forEach((_, i) => left.delete(cell + i * step))
    runs.push({ cell, text: run.join(step === 1 ? '' : '\n') })
  }
  return runs.reduce((n, r) => n + RUN + JSON.stringify(r.text).length, 0) > MAX_LINES ? [] : runs
}

export default function PointerLayer({ columns, rows, files, card, hover }: PointerProps, surface: ClientSurface<Memory>) {
  const { Box, Text } = surface.elements, post = (what: Post) => surface.post(what)
  const hasFocus = surface.isWindowFocused !== false
  let memory: Memory = surface.state ?? { at: null, pressed: null, isDown: false, hadFocus: hasFocus }
  if (memory.hadFocus && !hasFocus) Object.assign(memory, { at: null, hadFocus: false }) // a terminal doesn't tell that the pointer left it
  if (!memory.isDown && memory.pressed === card?.path) memory.pressed = null // what the press asked for is there
  const fileAt = ({ at }: Memory) => (at && !(card && isIn(card, ...at)) ? files.findIndex(f => isIn(f, ...at)) : -1)
  const isPressed = (m: Memory) => m.pressed !== null && files[fileAt(m)]?.path === m.pressed && (m.isDown || m.pressed !== card?.path)

  const after = (m: Memory, { type, button, x, y }: ClientPointerEvent): Memory => {
    const next: Memory = { ...m, at: type === 'leave' ? null : [x, y], hadFocus: hasFocus, isDown: type === 'down' ? button === 'left' : m.isDown && type !== 'up' && !!button }
    const under = files[fileAt(next)]?.path ?? null
    return { ...next, pressed: type === 'down' ? (next.isDown ? under : null) : next.isDown || under === m.pressed ? m.pressed : null }
  }
  surface.onPointer(e => {
    if (e.type === 'enter') return // where it was when it left; a move follows
    const next = after(memory, e), isSame = fileAt(next) === fileAt(memory) && isPressed(next) === isPressed(memory)
    // A pointer tells every cell it crosses, some terminals each part of one: only what changes the drawing asks for a new one. The rest is noted where the instance keeps it, for when the graph changes under a pointer at rest.
    if (isSame && surface.state) Object.assign(memory, next)
    else surface.setState((memory = next))
    if (e.type === 'down' && e.button === 'left' && !(card && isIn(card, e.x, e.y))) post({ select: files[fileAt(next)]?.path ?? null }) // the terminal gives a click on the card to the card; elsewhere it may arrive here as well
  })
  // Listening is what gives the layer the keyboard on a click, also when the person was typing in the prompt.
  surface.onKey(({ key, ctrl, meta }) => {
    if (!ctrl && !meta) post({ key })
  })

  const hit = fileAt(memory), file = hit < 0 ? null : files[hit]
  if (!file || !hover) return <Box width="100%" height="100%" /> // empty: anything drawn here, a space too, would hide the graph
  const box = boxRows(hover, hit), isDown = isPressed(memory), isSelected = file.path === card?.path
  const fill = box.flat().find(([[, , isName]]) => isName)?.[0][1] ?? DEFAULT
  const wires = new Map<number, string>() // the lines of a selected file the graph has lit already
  if (!isSelected) for (const line of hover.lines) if (line[0] === hit || line[1] === hit) for (const [cell, char] of wireCells(line, columns)) wires.set(cell, char)
  // The card says more than the label could, so its file has none: it is there until the card is.
  const says = isSelected ? [] : labelRows(file.path, hover.facts[hover.says[hit]!]!, columns - 2), inside = Math.max(...says.map(segCols))
  const room = { left: 0, top: card?.top === 0 ? card.rows : 0, columns, rows: rows - (card?.rows ?? 0) } // the card is as wide as the graph, at its top or at its bottom
  const label = says.length ? labelSpot({ columns: inside + 2, rows: says.length }, file, room, files, [...wires.keys()].map(cell => [cell % columns, Math.floor(cell / columns)])) : null
  return (
    <Box width="100%" height="100%">
      <Box key="box" position="absolute" left={file.left} top={file.top} width={file.columns} height={file.rows} flexDirection="column">
        {box.map((row, y) => segLine(surface.elements, `row-${y}`, litSegs(row, fill, y === file.rows >> 1, isDown), file.columns))}
      </Box>
      {runsOf(wires, columns).map(({ cell, text }) => {
        const isColumn = text[1] === '\n', length = isColumn ? (text.length + 1) / 2 : text.length
        return <Box key={`wire-${cell}`} position="absolute" left={cell % columns} top={Math.floor(cell / columns)} width={isColumn ? 1 : length} height={isColumn ? length : 1}><Text color="text">{text}</Text></Box>
      })}
      {label && (
        <Box key="label" position="absolute" left={label.left} top={label.top} width={label.columns} height={label.rows} flexDirection="column" backgroundColor="userMessageBackground">
          {says.map((segs, i) => segLine(surface.elements, `line-${i}`, [{ text: '▎', color: isDown ? TONE.claude.key : 'text' }, ...segs], label.columns))}
        </Box>
      )}
    </Box>
  )
}
