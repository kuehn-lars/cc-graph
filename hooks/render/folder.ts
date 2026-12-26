// Pure: a folder in the pictures of the graph (F10), as markup: a panel under its files, and its title.
import type { Frame } from './place'
import { esc, rect, text } from './svg'
import { COLUMN_PX, ROW_PX, cut, textWidth } from './width'

/** The panel of a folder, in pixels: a little less than its cells. */
export const panelRect = ({ g, left, top }: Frame) => ({ x: left * COLUMN_PX + 3, y: top * ROW_PX + 3, w: g.w * COLUMN_PX - 6, h: g.h * ROW_PX - 6 })
/** A folder's title in the two parts it is written in, the folders above it and its own name, each cut to its frame. */
function titleParts(f: Frame) {
  const title = f.g.title.trim(), at = title.lastIndexOf('/', title.length - 2) + 1, room = panelRect(f).w - 22, own = cut(title.slice(at), 11, room, true)
  return { above: at ? cut(title.slice(0, at), 11, room - textWidth(own, 11, true)) : '', own }
}
/** The pixels a title takes, for the import lines to go round. */
export const titleRect = (f: Frame) => {
  const { above, own } = titleParts(f), { x, y } = panelRect(f)
  return { x: x + 6, y, w: textWidth(above, 11) + textWidth(own, 11, true) + 10, h: 17 }
}
export const panel = (f: Frame) => {
  const { x, y, w, h } = panelRect(f)
  return rect(x, y, w, h, 13, 'fill="var(--panel)" stroke="var(--hair)"')
}
/** The title over the lines, on a rim of the panel's colour, for a line that has nowhere else to go. */
export const title = (f: Frame) => {
  const { above, own } = titleParts(f), { x, y } = panelRect(f)
  return text(x + 11, y + 14, 11, 'faint', `${esc(above)}<tspan fill="var(--soft)" font-weight="600">${esc(own)}</tspan>`, ' stroke="var(--panel)" stroke-width="4" paint-order="stroke" stroke-linejoin="round"')
}
