// Pure: what the pane shows, from where it is drawn and what there is to draw: the graph or the list, whether it hears the pointer, what may play, and what a person who is new to it is told.
import type { RenderSurface } from 'claude-code'

/** F17: the visible rows from which the terminal draws the graph: a box and the lowest card beside it. */
export const MIN_ROWS = 6
/** The fewest rows a graph drawn as pictures is placed on, however low its pane is, as that scrolls. */
export const PICTURE_ROWS = 8
/** F10: the note after which no pointer layer is drawn. */
export const POINTER_OFF = 'Pointer selection is off'

/** `graph`: what the surface can draw one with, null for nothing. `rows`: what the pane has for it. `hasPicked`: a file was picked before. */
type Found = {
  surface: RenderSurface; graph: 'raster' | 'pictures' | null; hasClient: boolean; isFullscreen: boolean; columns: number; rows: number
  view: 'graph' | 'list'; hasFiles: boolean; isEarlier: boolean; hasPicked: boolean; notes: string[]
}
/** `draws`: `welcome` is a graph without a file as pictures. `warning`: why the list is drawn though the graph was asked for. */
type Shown = { draws: 'raster' | 'pictures' | 'welcome' | 'list'; hasPointer: boolean; mayPlay: boolean; hint: string | null; warning: string | null }

export function shownOn({ surface, graph, hasClient, isFullscreen, columns, rows, view, hasFiles, isEarlier, hasPicked, notes }: Found): Shown {
  const isWanted = graph !== null && view === 'graph'
  // A picture that is higher than the pane scrolls with it. A raster shows a part of its graph (F17), which needs some rows.
  const draws = !isWanted || (graph === 'raster' && rows < MIN_ROWS) ? 'list' : graph === 'pictures' && !hasFiles ? 'welcome' : graph
  // In a terminal without fullscreen there is no mouse, and the layer would hide the light. `vscode` and `mobile` have no `Client`.
  const hasPointer = draws !== 'list' && !notes.includes(POINTER_OFF) && (graph === 'raster' ? isFullscreen : surface === 'desktop' && hasClient)
  return {
    draws, hasPointer,
    mayPlay: draws === 'pictures' && !isEarlier, // what nobody saw as it happened is not played later
    hint: draws === 'pictures' && hasPointer && !hasPicked ? (columns < 80 ? 'Click a file to look into it' : 'Click a file to see its imports and ask why') : null,
    warning: isWanted && draws === 'list' ? 'Graph needs a taller pane' : null,
  }
}
