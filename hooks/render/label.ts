// Pure: the label beside the file under the pointer (F10): what it says, and where it goes.
import type { FileNode } from '../../types'
import { stateSegs } from './legend'
import { pathSegs } from './line'
import { badgeSegs } from './list'
import { GLYPH, STATE_TONE } from './palette'
import type { Spot } from './place'
import { cols, dim, segCols, wrapSegs, type Seg } from './width'

/** What the label says of a file, beside its path. */
export type LabelFacts = Pick<FileNode, 'state' | 'change' | 'added' | 'removed' | 'mainLoop'>

const MAX_COLUMNS = 44 // of its text: a label as wide as the pane would hide a row of the graph

/** Its rows in at most `columns`: the path, cut from its start, then the state and the change in the words of the list and the card. */
export function labelRows(path: string, facts: LabelFacts, columns: number): Seg[][] {
  const change = badgeSegs(facts), words: Seg[] = [{ text: `${GLYPH[facts.state]} `, color: STATE_TONE[facts.state].key }, ...stateSegs(facts), ...(change.length ? [dim(' · '), ...change] : [])]
  const room = Math.max(1, Math.min(columns, MAX_COLUMNS))
  return [pathSegs(path, room), ...wrapSegs(words, room)]
}

export const isIn = ({ left, top, columns, rows }: Spot, x: number, y: number) => x >= left && x < left + columns && y >= top && y < top + rows

/** How many cells two places share. */
export const overlap = (a: Spot, b: Spot) =>
  Math.max(0, Math.min(a.left + a.columns, b.left + b.columns) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.top + a.rows, b.top + b.rows) - Math.max(a.top, b.top))

// What it costs a label to hide a cell of a lit line, and one of another file.
const HIDES_LINE = 3, HIDES_FILE = 2

/**
 * Where a label of `columns × rows` goes beside `box`: below it, above it, at a side of it, or below or above clear of its lines, wherever it hides the least of the `files` and of the cells of the lit `lines`; of equal places the first.
 * It stays within `room`, the part of the graph that no card covers, and off `card` where that lies in the room. Null where there is no such place.
 */
export function labelSpot({ columns, rows }: Pick<Spot, 'columns' | 'rows'>, box: Spot, room: Spot, files: Spot[], lines: [x: number, y: number][], card: Spot | null = null): Spot | null {
  const right = room.left + room.columns - columns, end = box.left + box.columns, middle = box.left + (box.columns >> 1) // where the lines leave it
  const within = (x: number) => Math.min(Math.max(x, room.left), right)
  const overAndUnder = (left: number) => [box.top + box.rows, box.top - rows].map(top => ({ left: within(left), top }))
  const places = [
    ...overAndUnder(box.left),
    ...[end + 1, box.left - 1 - columns].flatMap(left => Array.from({ length: box.rows + rows - 1 }, (_, i) => ({ left, top: box.top + (i % 2 ? -(i + 1) >> 1 : i >> 1) }))), // level with it, a row up, a row down, …
    ...[end - columns, middle + 2, middle - 1 - columns].flatMap(overAndUnder),
  ].map(at => ({ ...at, columns, rows })).filter(({ left, top }) => left >= room.left && left <= right && top >= room.top && top + rows <= room.top + room.rows && !(card && overlap(card, { left, top, columns, rows })))
  const near = lines.filter(([, y]) => y >= box.top - rows && y < box.top + box.rows + rows)
  let best: Spot | null = null, least = Infinity
  for (const place of places) {
    const cost = files.reduce((n, f) => n + HIDES_FILE * overlap(place, f), 0) + near.reduce((n, [x, y]) => n + (isIn(place, x, y) ? HIDES_LINE : 0), 0)
    if (cost < least) { best = place; least = cost }
  }
  return best
}
