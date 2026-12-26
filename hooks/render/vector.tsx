// Pure: the graph view where the surface draws vectors (F10). Takes the element table from `$.ui.resolve(e)` and the graph; returns a tree.
import type { Elements } from 'claude-code'
import { cardOver, renderCard, type Facts } from './card'
import { graphView, type Around } from './graph'
import type { Playing } from './motion'
import { altText, graphSource, overSource, type Picture } from './picture'
import { spotOf } from './place'
import type { View } from '../model/timeline'

type Table = Pick<Elements['desktop'], 'Box' | 'Text' | 'Button' | 'Svg'>

type Drawn = Omit<Around, 'graph' | 'hasBar'> & { view: View; picture: Picture; card: Facts | null; isAwake: boolean; playing: Playing }

/**
 * Two pictures of one size, one over the other: the graph, and what changes over it, so that a selection leaves the first one as it was.
 * Neither is `isInteractive`: a frame flashes when its source changes. Both are told their pixels, as the app takes no height from the markup.
 */
export function renderPicture(table: Table, { view, picture, card, isAwake, playing, ...around }: Drawn) {
  const { Box, Svg } = table, { columns, rows, width, height } = picture, { graph, earlier } = view
  const { selected } = around
  const placed = card ? picture.placed.get(card.file.path) : undefined, box = placed && spotOf(placed)
  const over = card && cardOver(card, box ? { top: box.top, bottom: box.top + box.rows - 1 } : null, { columns, rows, margin: around.margin, isBeside: true })
  const drawn = graphSource(picture, view)
  const notes = drawn.missing ? [...around.notes, `+${drawn.missing} more in the list`] : around.notes
  // Meter and now line in words: the app's font lines up no bar.
  return graphView(table, { ...around, notes, graph, hasBar: false }, [], (
    <Box key="stage" flexDirection="column">
      <Svg key="graph" source={drawn.source} alt={altText(graph, around.showBlind, earlier !== null)} width={width} height={height} />
      <Box key="over-box" position="absolute" left={0} top={0} width={columns} height={rows}>
        <Svg key="over" source={overSource(picture, selected, drawn.cut.get(selected ?? ''), playing, drawn.lines)} alt={selected !== null && graph.files[selected] ? `Selected: ${selected}` : 'No file selected'} width={width} height={height} />
      </Box>
      {over && renderCard(table, over.card, isAwake, over.spot)}
    </Box>
  ))
}
