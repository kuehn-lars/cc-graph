// Pure: the graph view where the surface draws vectors (F10). Takes the element table from `$.ui.resolve(e)` and the graph; returns a tree.
import type { Elements } from 'claude-code'
import type { Facts } from './card'
import { MAX_PROPS, POINTER } from './graph'
import { FOOTER_NOTES } from './list'
import type { Playing } from './motion'
import { overSource } from './over'
import { altText, graphSource, targetsOf, type Picture } from './picture'
import { spotOf } from './place'
import type { PicturePointerProps } from './pointerPicture'
import { listedIn, popoverOf, popoverSpot, renderPopover, type Opened } from './popover'
import type { View } from '../model/timeline'

// `vscode` and `mobile` have no `Client`.
type Table = Pick<Elements['desktop'], 'Box' | 'Text' | 'Button' | 'Svg'> & Partial<Pick<Elements['desktop'], 'Client'>>

/** `opened`: where the card stood in the last drawing. */
type Drawn = { view: View; picture: Picture; card: Facts | null; opened: Opened | null; select: (path: string) => Promise<unknown>; selected: string | null; hasPointer: boolean; hovered: string | null; playing: Playing; showBlind: boolean; notes: string[]; margin: number }

/**
 * Two pictures of one size, one over the other: the graph, and what changes over it, so that a selection leaves the first one as it was.
 * Neither is `isInteractive`: a frame flashes when its source changes. Both are told their pixels, as the app takes no height from the markup.
 */
export function renderPicture(table: Table, { view, picture, card, opened: before, select, selected, hasPointer, hovered, playing, showBlind, notes, margin }: Drawn) {
  const { Box, Text, Svg, Client } = table, { columns, rows, width, height } = picture, { graph, earlier } = view
  const drawn = graphSource(picture, view), targets = targetsOf(picture, graph)
  const placed = card ? picture.placed.get(card.file.path) : undefined
  const popover = card && popoverOf(card)
  // A file without a place in the graph has its card at the graph's top.
  const box = placed ? spotOf(placed) : { left: margin, top: 0, columns: 0, rows: 0 }
  const over = popover && popoverSpot(popover, card.file.path, box, targets, listedIn(popover), { columns, rows, margin }, before)
  // A file the picture had no room for takes no click, except the selected one, which the second picture draws.
  const pointer: PicturePointerProps | null = hasPointer ? { columns, rows, files: targets.filter(t => drawn.shown.has(t.path) || t.path === selected), card: over ? { path: card!.file.path, ...over.spot } : null } : null
  const all = drawn.missing ? [...notes, `+${drawn.missing} more in the list`] : notes
  return {
    opened: over?.opened ?? null,
    tree: (
      <Box flexDirection="column">
        <Box key="stage" flexDirection="column" minHeight={over ? Math.max(rows, over.spot.top + over.spot.rows) : rows}>
          <Svg key="graph" source={drawn.source} alt={altText(graph, showBlind, earlier !== null)} width={width} height={height} />
          <Box key="over-box" position="absolute" left={0} top={0} width={columns} height={rows}>
            <Svg key="over" source={overSource(picture, selected, drawn.cut.get(selected ?? ''), playing, drawn.lines, hovered)} alt={selected !== null && graph.files[selected] ? `Selected: ${selected}` : 'No file selected'} width={width} height={height} />
          </Box>
          {pointer && Client && JSON.stringify(pointer).length <= MAX_PROPS && (
            <Box key="pointer-box" position="absolute" left={0} top={0} width={columns} height={rows}>
              <Client key={POINTER} module="./pointerPicture.tsx" width={columns} height={rows} props={pointer} />
            </Box>
          )}
          {over && renderPopover(table, popover!, select, { spot: over.spot, isOver: over.opened.isOver, graphRows: rows })}
        </Box>
        {renderNotes({ Box, Text }, all, margin)}
      </Box>
    ),
  }
}

const renderNotes = ({ Box, Text }: Pick<Table, 'Box' | 'Text'>, notes: string[], margin: number) =>
  <Box key="below" flexDirection="column" paddingX={margin} paddingTop={notes.length ? 0.5 : 0}>{notes.slice(-FOOTER_NOTES).map((n, i) => <Text key={`note-${i}`} size="footnote" color="inactive">{n}</Text>)}</Box>
