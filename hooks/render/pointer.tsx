// The pointer layer (F10): a transparent `Client` over the graph. It runs on the drawing thread, without `$`: it posts what it hears.
import type { ClientSurface } from 'claude-code'
import type { Post } from '../parse/post'
import type { Spot } from './card'

/** The files drawn under the layer, each with its cells, and the card that floats over both. */
export type PointerProps = { files: ({ path: string } & Spot)[]; card: Spot | null }

const isIn = ({ left, top, columns, rows }: Spot, x: number, y: number) => x >= left && x < left + columns && y >= top && y < top + rows

export default function PointerLayer({ files, card }: PointerProps, surface: ClientSurface) {
  const { Box } = surface.elements, post = (what: Post) => surface.post(what)
  surface.onPointer(({ type, button, x, y }) => {
    if (card && isIn(card, x, y)) return // the terminal gives such a click to the card; elsewhere it may arrive here as well
    if (type === 'down' && button === 'left') post({ select: files.find(f => isIn(f, x, y))?.path ?? null })
  })
  // Listening is what gives the layer the keyboard on a click, also when the person was typing in the prompt.
  surface.onKey(({ key, ctrl, meta }) => {
    if (!ctrl && !meta) post({ key })
  })
  return <Box width="100%" height="100%" /> // empty: anything drawn here, a space too, would hide the graph
}
