// The pointer layer (F10) over the pictures of the desktop app, on the drawing thread as `pointer.tsx` is. It counts in cells what the pictures draw in pixels, so it takes where the pointer is as a share of its own size.
// It frames the file under the pointer and shows its label. It can draw no curves, so the mod lights that file's import lines in the second picture: the layer posts which file it is.
import type { ClientPointerEvent, ClientSurface } from 'claude-code'
import type { Post } from '../parse/post'
import { isIn, labelRows, labelSpot, type LabelFacts } from './label'
import { segLine } from './line'
import type { Spot } from './place'
import { segCols } from './width'

/** A file under the layer: its cells, the rows its box leaves free at its top and at its foot, and what its label says. */
export type PictureTarget = { path: string; inset: number; facts: LabelFacts } & Spot
/** The size of the pictures in cells, which the layer is given too, the files drawn in them, and the card that floats over them with its file and whether it is cut before the state and the change. */
export type PicturePointerProps = { columns: number; rows: number; files: PictureTarget[]; card: ({ path: string; isBrief: boolean } & Spot) | null }

/** The file under the pointer, and the one the mod was told of last. */
type Pointer = { hit: string | null; told: string | null }

export default function PointerPictureLayer({ columns, rows, files, card }: PicturePointerProps, surface: ClientSurface<Pointer>) {
  const { Box } = surface.elements, post = (what: Post) => surface.post(what)
  let pointer: Pointer = surface.state ?? { hit: null, told: null }

  /** The file whose box holds the point `x, y`, in cells with their fraction; none under the card. */
  const fileAt = (x: number, y: number) => (card && isIn(card, x, y) ? undefined
    : files.find(f => x >= f.left && x < f.left + f.columns && y >= f.top + f.inset && y < f.top + f.rows - f.inset))
  // Where the pointer is on the pictures, in their cells: the same share of their size as of the layer's, which is 0 before it is laid out. Without a fraction the middle of the cell.
  const pointOf = ({ x, y, fine }: ClientPointerEvent) => [(fine?.x ?? x + 0.5) * (columns / (surface.columns || columns)), (fine?.y ?? y + 0.5) * (rows / (surface.rows || rows))] as const

  surface.onPointer(e => {
    if (e.type === 'enter' || e.type === 'up') return
    const [x, y] = pointOf(e), hit = e.type === 'leave' ? null : fileAt(x, y)?.path ?? null
    // The mod takes the file of a click as the one under the pointer, so a click tells it too.
    const isClick = e.type === 'down' && e.button === 'left' && !(card && isIn(card, x, y))
    if (isClick) post({ select: hit })
    else if (e.type === 'move' || e.type === 'leave') { if (hit !== pointer.told) post({ hover: hit }) }
    // Only what changes the drawing asks for a new one.
    const next = { hit, told: e.type === 'down' && !isClick ? pointer.told : hit }
    if (hit === pointer.hit && surface.state) Object.assign(pointer, next)
    else surface.setState((pointer = next))
  })
  // Listening is what gives the layer the keyboard on a click, also when the person was typing in the prompt.
  surface.onKey(({ key, ctrl, meta }) => {
    if (!ctrl && !meta) post({ key })
  })

  const file = pointer.hit === null ? undefined : files.find(f => f.path === pointer.hit)
  if (!file) return <Box width="100%" height="100%" />
  // The frame goes around the box: a column wider at each side, and for a tag, which is one row, a row higher and lower too.
  const grow = file.rows > 1 ? 0 : 1
  const left = Math.max(0, file.left - 1), top = Math.max(0, file.top - grow)
  const frame = { left, top, width: Math.min(columns, file.left + file.columns + 1) - left, height: Math.min(rows, file.top + file.rows + grow) - top }
  // The card says more than the label could, so its file has none, but for a card that is cut too short for that.
  const words = card?.path === file.path && !card.isBrief ? [] : labelRows(file.path, file.facts, columns - 2), inside = Math.max(...words.map(segCols))
  const room = { left: 0, top: card?.top === 0 ? card.rows : 0, columns, rows: rows - (card?.rows ?? 0) }
  const label = words.length ? labelSpot({ columns: inside + 2, rows: words.length }, file, room, files, []) : null
  return (
    <Box width="100%" height="100%">
      <Box key="box" position="absolute" {...frame} borderStyle="round" borderColor="claude" />
      {label && (
        <Box key="label" position="absolute" left={label.left} top={label.top} width={label.columns} height={label.rows} flexDirection="column" paddingX={1} backgroundColor="userMessageBackground">
          {words.map((segs, i) => segLine(surface.elements, `line-${i}`, segs, inside))}
        </Box>
      )}
    </Box>
  )
}
