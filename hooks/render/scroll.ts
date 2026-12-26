// Pure: which rows of a graph that has more than the terminal's pane are in view (F17): how the wheel, a card and Claude's work move them.
import type { Graph } from '../../types'
import type { View } from '../model/timeline'
import { touchedFiles } from './palette'
import { placingOf, type Boxes, type Canvas, type Placed } from './place'
import { MIN_ROWS } from './shown'

/** A graph as it stands in the pane: on how many `rows` it is shown, the `first` one in view, 0 at the top of the graph, and the `maxFirst` that can be, 0 for a graph that doesn't scroll; where in all of the graph each file is, and the file whose card is open. */
export type Stand = { rows: number; first: number; maxFirst: number; placed: Map<string, Placed>; selected: string | null }

/** A first row that leaves no row empty. */
const within = (first: number, maxFirst: number) => Math.min(Math.max(first, 0), maxFirst)

/** How many rows a move by `by` is that asks for the rows of the whole pane, or for more: a page of the graph, its visible rows less one, so that no row is skipped. */
export const pageOf = (by: number, rows: number) => Math.sign(by) * Math.min(Math.abs(by), rows - 1)

/**
 * The first row in view, moved from `first` just so far that the file at `at` is whole in view on `rows` rows, with the title of its folder, as a box doesn't name that, or without it where the two are too far apart.
 * The last row doesn't count, as its words can lie over a file.
 */
function firstShowing(first: number, { top, h, frame }: Placed, rows: number) {
  const from = top + h - (rows - 1)
  return Math.min(Math.max(first, from), frame.top < from ? top : frame.top)
}

// The rows the lowest card needs beside its file's box: the path, what else it says or that it leaves out more, and its keys.
const CARD_ROWS = 3
/**
 * The first row in view of the graph `stand`, from `first` on, with room for the card of the file at `path`: where neither side of its box has that, the box is at the edge of the rows, at the nearer one, or going down (`way` 1) or up (-1) the graph.
 * The box can be so near an end of the graph that this leads past it. Without a box, or with one out of view, nothing moves.
 */
export function besideCard(first: number, { rows, maxFirst, placed }: Omit<Stand, 'first' | 'selected'>, path: string | null, way = 0) {
  const from = within(first, maxFirst), at = placed.get(path ?? '')
  if (!at || Math.max(at.top - from, from + rows - at.top - at.h) >= CARD_ROWS) return from
  const [down, up] = [at.top, at.top + at.h - rows]
  return way > 0 || (!way && down - from <= from - up) ? down : up
}

/**
 * The first row in view on `rows` rows while nobody has scrolled: from the top, the graph went to each file as Claude touched it, and moved only for one that wasn't in view.
 * It is worked out from the order of the touches, so nothing is kept of what was drawn before. Another touch of a file in view changes nothing, wherever it was in that order.
 */
export const following = (graph: Graph, { placed }: Boxes, rows: number) =>
  touchedFiles(graph).reduceRight((first, n) => { const at = placed.get(n.path); return at ? firstShowing(first, at, rows) : first }, 0)

/** Where a graph drawn as `stand` is by now, if `first` was written since, so that of two moves at once neither is lost. */
const nowAt = (first: number | null, stand: Stand) => within(besideCard(first ?? stand.first, stand, stand.selected), stand.maxFirst)

/** The first row after a move by `by`, as far as the graph goes, and on past the places where the card has no room beside its file. */
export const scrolledRow = (first: number | null, by: number, stand: Stand) => within(besideCard(nowAt(first, stand) + by, stand, stand.selected, by), stand.maxFirst)

/** The first row after a click on the file at `path`, whose card may have no room beside it; null where that moves nothing. */
export function clickedRow(first: number | null, path: string, stand: Stand) {
  const now = nowAt(first, stand), to = besideCard(now, stand, path)
  return to === now ? null : within(to, stand.maxFirst)
}

/** The first row with the file at `path`, picked in the list, in view beside its card; null for a graph that doesn't scroll and for a file without a place in it. The pane may be too low for the graph by now: then it is the first of the fewest rows a graph is drawn on. */
export function pickedRow(first: number | null, path: string, { graph, plan }: View, pane: Canvas): number | null {
  const canvas = { ...pane, rows: Math.max(pane.rows, MIN_ROWS) }, placing = placingOf(plan, canvas), { rows } = canvas, maxFirst = placing.rows - rows, at = graph.files[path] && placing.placed.get(path)
  return at && maxFirst > 0 ? within(besideCard(firstShowing(Math.min(first ?? following(plan, placing, rows), maxFirst), at, rows), { ...placing, rows, maxFirst }, path), maxFirst) : null
}
