// The pointer layer (F10) over the pictures of the desktop app, on the drawing thread as `pointer.tsx` is. It counts in cells what the pictures draw in pixels, so it takes where the pointer is as a share of its own size.
// It frames the file under the pointer and shows its label. It can draw no curves, so the mod lights that file's import lines in the second picture: the layer posts which file it is.
import type { ClientPointerEvent, ClientSurface } from 'claude-code'
import { isScale, type Act } from '../parse/post'
import { outbox, send, type Outbox } from './acts'
import { withDrawable } from './drawable'
import { isIn, labelRows, labelSpot, type LabelFacts } from './label'
import { segLine } from './line'
import type { Spot } from './place'
import { COLUMN_PX, segWidth } from './width'

/** A file under the layer: its cells, the rows its box leaves free at its top and at its foot, and what its label says. */
export type PictureTarget = { path: string; inset: number; facts: LabelFacts } & Spot
/** The size of the pictures in cells, which the layer is given too, how many times their own size they are shown (see `renderPicture`), the files drawn in them, and the card that floats over them with its file. */
export type PicturePointerProps = { columns: number; rows: number; scale: number; files: PictureTarget[]; card: ({ path: string } & Spot) | null }

/**
 * Where the pointer is on the pictures, in their cells, and the file there. `lit` is the file that is framed: the one under the pointer, or for a moment the one it has just left. `told`: the file the mod was told of last.
 * `pressed`: the file of a click whose card isn't there yet. `across`: how many of the app's cells the pictures took when that was looked at last, and `scale` what came of it. `box`: what the mod is still told.
 */
type Pointer = { at: readonly [x: number, y: number] | null; hit: string | null; lit: string | null; told: string | null; pressed: string | null; across: number; scale?: number; box: Outbox; isSettling: boolean }

// How long the pointer has to stay where it is before a file goes out, and before the mod draws other lines: on its way from one file to the next it crosses the gap between them, and often a third file.
const SETTLE_MS = 30
const ROUNDED = 0.03 // a width in whole cells is off by up to half a one
const LABEL_COLUMNS = 3 // what the label has beside its text: a column of room and half a one of border and rounding at each side
const GAP = 0.4 // the rows between a file and its label or card

// One object for as long as the layer lives, in a state that is new for each drawing: a timer that began before a redraw goes on with what is true now.
export default function PointerPictureLayer({ columns, rows, scale, files, card }: PicturePointerProps, surface: ClientSurface<{ now: Pointer }>) {
  const elements = withDrawable(surface.elements), { Box } = elements
  const { now } = surface.state ?? { now: { at: null, hit: null, lit: null, told: null, pressed: null, across: 0, box: outbox(Math.random().toString(36)), isSettling: false } }
  const draw = () => surface.setState({ now })
  const post = (act?: Act) => send(surface, now.box, { hover: now.told, scale: now.scale }, act)

  /** The file whose box holds a point, in cells with their fraction; none under the card. */
  const fileAt = (at: Pointer['at']) => (!at || (card && isIn(card, ...at)) ? null
    : files.find(f => at[0] >= f.left && at[0] < f.left + f.columns && at[1] >= f.top + f.inset && at[1] < f.top + f.rows - f.inset)?.path ?? null)
  // Where the pointer is on the pictures, in their cells: the same share of their size as of the layer's, which is 0 before it is laid out. Without a fraction the middle of the cell.
  const pointOf = ({ x, y, fine }: ClientPointerEvent) => [(fine?.x ?? x + 0.5) * (columns / (surface.columns || columns)), (fine?.y ?? y + 0.5) * (rows / (surface.rows || rows))] as const

  /** Once the pointer has stayed on what it is on now, no file or another, the last file goes out and the mod is told. */
  const settle = () => {
    if (now.isSettling) return
    now.isSettling = true
    let last = now.hit
    const stop = surface.every(SETTLE_MS, () => {
      if (now.hit !== last) { last = now.hit; return }
      stop()
      now.isSettling = false
      if (now.lit !== now.hit) { now.lit = now.hit; draw() }
      if (now.told !== now.hit) { now.told = now.hit; post() }
    })
  }

  surface.onPointer(e => {
    if (e.type === 'enter' || e.type === 'up') return // where it was when it left; a move follows
    const before = now.lit, at = pointOf(e), isOnCard = !!card && isIn(card, ...at)
    now.at = e.type === 'leave' ? null : at
    now.hit = fileAt(now.at)
    now.lit = now.hit ?? now.lit
    if (e.type === 'down' && e.button === 'left' && !isOnCard) {
      now.pressed = now.lit = now.told = now.hit
      post({ select: now.hit })
      return draw()
    }
    if (now.told === null && now.hit !== null) { now.told = now.hit; post() } // nothing is lit yet: at once
    else if (now.told !== now.hit || now.lit !== now.hit) settle()
    if (now.lit !== before) draw() // only what changes the drawing asks for a new one
  })
  // Listening is what gives the layer the keyboard on a click, also when the person was typing in the prompt.
  surface.onKey(({ key, ctrl, meta }) => {
    if (ctrl || meta) return
    post({ key })
  })

  if (!surface.state) { // the first drawing: a pane closed with the pointer on a file told nobody that it left
    draw()
    post()
  }
  // The app's text size makes a cell larger or smaller, and nothing tells how large it is. This layer is as wide as the pictures: where that isn't as many cells as they are meant to have, they should be larger or smaller.
  // Looked at only once it is laid out anew, or a size just asked for would be asked for again before it is there.
  if (surface.columns && surface.columns !== now.across) {
    now.across = surface.columns
    const part = columns / now.across, next = Math.round(scale * part * 1000) / 1000
    if (Math.abs(part - 1) > ROUNDED && isScale(next)) { now.scale = next; post() }
  }
  // Claude's work moves files, and a card comes and goes, under a pointer at rest.
  now.hit = fileAt(now.at)
  now.lit = now.hit ?? now.lit
  if (now.told !== now.hit || now.lit !== now.hit) settle()
  if (now.pressed === card?.path) now.pressed = null

  const file = now.lit === null ? undefined : files.find(f => f.path === now.lit)
  if (!file || file.path === card?.path) return <Box width="100%" height="100%" /> // the selected file has its halo and its card
  const isPressed = file.path === now.pressed
  const words = isPressed ? [] : labelRows(file.path, file.facts, columns - LABEL_COLUMNS)
  const inside = Math.ceil(Math.max(...words.map(segs => segWidth(segs))) / COLUMN_PX)
    const label = words.length ? labelSpot({ columns: Math.min(columns, inside + LABEL_COLUMNS), rows: words.length + 1 }, file, { left: 0, top: 0, columns, rows }, files, [], card) : null
  const isUnder = !!label && label.top >= file.top + file.rows, isOver = !!label && label.top + label.rows <= file.top
  return (
    <Box width="100%" height="100%">
      <Box key="box" position="absolute" left={file.left} top={file.top} width={file.columns} height={file.rows} borderStyle="round" borderColor="claude">
        {isPressed && <Box flexGrow={1} borderStyle="round" borderColor="claude" />}
      </Box>
      {label && (
        <Box key="label" position="absolute" left={label.left} top={label.top} width={label.columns} height={label.rows} flexDirection="column" paddingTop={isUnder ? GAP : 0} paddingBottom={isOver ? GAP : 0}>
          <Box flexGrow={1} flexDirection="column" justifyContent="center" paddingX={1} borderStyle="round" borderColor="promptBorder" backgroundColor="userMessageBackground">
            {words.map((segs, i) => segLine(elements, `line-${i}`, segs, columns))}
          </Box>
        </Box>
      )}
    </Box>
  )
}
