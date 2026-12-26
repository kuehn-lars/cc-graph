// Pure: which rows of a graph that has more than the terminal's pane are in view (F17): how the wheel, a card and Claude's work move them, and which side of the rows that leaves the card.
import type { Graph } from '../../types'
import type { View } from '../model/timeline'
import { touchedFiles } from './palette'
import { placingOf, type Boxes, type Canvas, type Placed, type Spot } from './place'
import { MIN_ROWS } from './shown'

/** Where the card lies: along the top of the rows in view, or along their bottom. */
export type Side = 'top' | 'bottom'
/** The part of a graph that is in view: `rows` rows of it from `first` on, 0 at its top; `maxFirst` is the first row at its end, 0 for a graph that doesn't scroll. `placed`: where in all of the graph each file is. */
type InView = { rows: number; first: number; maxFirst: number; placed: Map<string, Placed> }
/**
 * That part as it stands in the pane, and what the next drawing needs so that nothing moves without a reason: the file whose card is open and the card's side; the file the graph went to last while it followed Claude, when Claude touched it and where it was; and whether the card has to leave that one free (`leavesNow`), as Claude touched it since the card was opened.
 */
export type Stand = InView & { selected: string | null; side: Side | null; now: { path: string; touched: number; top: number } | null; leavesNow: boolean }
/** What the person did to the graph: the file they selected, and the first row they scrolled to, null while the graph follows Claude. */
export type Chosen = { selected: string | null; first: number | null }

const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most)

/** How many rows a move by `by` is that asks for the rows of the whole pane, or for more: a page of the graph, its visible rows less one, so that no row is skipped. */
export const pageOf = (by: number, rows: number) => clamp(by, 1 - rows, rows - 1)

/**
 * The first row in view, moved from `first` just so far that the file at `at` is whole in view on `rows` rows. A graph that has to move brings the title of its folder too, as a box doesn't name that, unless the two are too far apart.
 * The last row doesn't count, as its words can lie over a file.
 */
function firstShowing(first: number, { top, h, frame }: Placed, rows: number) {
  const from = top + h - (rows - 1)
  return first >= from && first <= top ? first : Math.min(Math.max(first, from), frame.top < from ? top : frame.top)
}

// The rows the lowest card needs beside its file's box: the path, what else it says or that it leaves out more, and its keys.
const CARD_ROWS = 3
// The rows on which it says most of what it knows, which a graph that has to move anyway gives it.
export const GOOD_CARD_ROWS = 7

/**
 * The first row in view, moved from `first`, with room for the card of the file at `path`: where neither side of its box has that, the box is at the edge of the rows, at the nearer one, or going down (`way` 1) or up (-1) the graph.
 * The box can be so near an end of the graph that this leads past it. Without a box, or with one out of view, nothing moves.
 */
function besideCard(first: number, { rows, placed }: Pick<InView, 'rows' | 'placed'>, path: string | null, way = 0) {
  const at = placed.get(path ?? '')
  if (!at || Math.max(at.top - first, first + rows - at.top - at.h) >= CARD_ROWS) return first
  const [down, up] = [at.top, at.top + at.h - rows]
  return way > 0 || (!way && down - first <= first - up) ? down : up
}

/** The rows above and below all of `boxes`, of `rows` in view; a box counts from the first of them. */
function around(boxes: { top: number; rows: number }[], rows: number) {
  const seen = boxes.filter(b => b.top < rows && b.top + b.rows > 0)
  return { above: Math.max(0, Math.min(rows, ...seen.map(b => b.top))), below: rows - Math.min(rows, Math.max(0, ...seen.map(b => b.top + b.rows))) }
}

/**
 * The first row in view, moved from `first` as little as it takes, with the file at `now` whole in view and room for a card that covers neither it nor what is in view of its own file, the box at `own`.
 * Where it has to move, it leads past no end of the graph, keeps `now` off the last row and shows the title of its folder, and gives the card enough rows to be of use, as far as all of that goes: with one of the two at the edge the other is out of view or beside it, so there is always a place.
 */
function besideBoth(first: number, now: Placed, own: Placed | undefined, { rows, maxFirst }: Pick<InView, 'rows' | 'maxFirst'>) {
  const roomAt = (from: number) => {
    const { above, below } = around([now, ...(own ? [own] : [])].map(b => ({ top: b.top - from, rows: b.h })), rows)
    return Math.max(above, below)
  }
  const isPlace = (from: number) => from <= now.top && now.top + now.h <= from + rows && now.top + (now.h >> 1) < from + rows - 1 && roomAt(from) >= CARD_ROWS
  if (isPlace(first)) return first
  const cost = (from: number) => [
    Math.max(0, -from, from - maxFirst),
    now.top + now.h > from + rows - 1 ? 1 : 0,
    -Math.min(roomAt(from), GOOD_CARD_ROWS),
    now.frame.top < from ? 1 : 0,
    Math.abs(from - first),
  ]
  const places = Array.from({ length: rows - now.h + 1 }, (_, i) => now.top - i).filter(isPlace).map(from => ({ from, costs: cost(from) }))
  return places.reduce((best, p) => { const i = p.costs.findIndex((c, k) => c !== best.costs[k]); return i >= 0 && p.costs[i]! < best.costs[i]! ? p : best }, places[0]!).from
}

/**
 * How the graph `plan` stands in a pane with `rows` rows for it, after it stood as `before`, null where it wasn't drawn.
 * Until the person scrolls it goes to the file Claude touched last, of those that have a place, and moves only when that isn't in view. So a click and closing the card move nothing. Once they have scrolled it stands where they left it.
 */
export function standOf(plan: Graph, { placed, rows: all }: Boxes & { rows: number }, rows: number, { selected, first }: Chosen, before: Stand | null): Stand {
  const maxFirst = all - rows, frame = { rows, maxFirst, placed }, isSamePane = before?.rows === rows && before.maxFirst === maxFirst, isSamePick = before?.selected === selected
  // A row past an end of the graph, where a card has moved it, holds until the graph moves again.
  const inside = (row: number) => (isSamePane && maxFirst && row === before.first ? row : clamp(row, 0, maxFirst))
  const stand = { ...frame, selected, side: isSamePick ? before.side : null, now: null, leavesNow: false }
  if (first !== null || !maxFirst) return { ...stand, first: besideCard(inside(first ?? 0), frame, selected) }
  const from = inside(before?.first ?? 0), file = touchedFiles(plan).find(n => placed.has(n.path))
  if (!file) return { ...stand, first: besideCard(from, frame, selected) }
  const { path, touched } = file, at = placed.get(path)!, was = before?.now
  const isSettled = isSamePane && was?.path === path && was.touched === touched && was.top === at.top
  const leavesNow = selected !== null && selected !== path && !!plan.files[selected] && (!isSettled || (isSamePick && before.leavesNow))
  return {
    ...stand, now: { path, touched, top: at.top }, leavesNow,
    first: leavesNow ? besideBoth(from, at, placed.get(selected), frame) : besideCard(isSettled ? from : firstShowing(from, at, rows), frame, selected),
  }
}

/** The rows a card has above and below what it leaves free, `own`, what is in view of its file's box, and the file Claude is on; and the side it stays at as long as there is room, null where that is decided anew. */
export function cardRoom({ rows, first, placed, selected, side, now, leavesNow }: Stand, own: Spot | undefined): { above: number; below: number; side: Side | null } {
  const at = leavesNow && now ? placed.get(now.path) : undefined
  if (own || at) return { ...around([...(own ? [own] : []), ...(at ? [{ top: at.top - first, rows: at.h }] : [])], rows), side: own ? null : side }
  // The person has scrolled the box out of view. Without a side to stay at it is the one the box left last: below the view that is the top. There it leaves the last row free, which counts what isn't shown.
  const box = placed.get(selected ?? ''), stays = side ?? (box && box.top + box.h <= first ? 'bottom' : 'top')
  return { above: stays === 'top' ? rows - 1 : 0, below: stays === 'top' ? 0 : rows - 1, side: stays }
}

/** Where a graph drawn as `stand` is by now, if `first` was written since, so that of two moves at once neither is lost. */
const nowAt = (first: number | null, stand: Stand) => (first === null || first === stand.first ? stand.first : besideCard(clamp(first, 0, stand.maxFirst), stand, stand.selected))

/** The first row after a move by `by`, as far as the graph goes, and on past the places where the card has no room beside its file. */
export function scrolledRow(first: number | null, by: number, stand: Stand) {
  const now = nowAt(first, stand)
  return besideCard(clamp(now + by, Math.min(0, now), Math.max(stand.maxFirst, now)), stand, stand.selected, by)
}

/** The first row after a click on the file at `path`, whose card may have no room beside it; null where that moves nothing. */
export function clickedRow(first: number | null, path: string, stand: Stand) {
  const now = nowAt(first, stand), to = besideCard(now, stand, path)
  return to === now ? null : to
}

/** The first row with the file at `path`, picked in the list, in view beside its card, after the graph stood as `before`; null for a graph that doesn't scroll and for a file without a place in it. The pane may be too low for the graph by now: then it is the first of the fewest rows a graph is drawn on. */
export function pickedRow(first: number | null, path: string, { graph, plan }: View, pane: Canvas, before: Stand | null): number | null {
  const canvas = { ...pane, rows: Math.max(pane.rows, MIN_ROWS) }, placing = placingOf(plan, canvas), at = graph.files[path] && placing.placed.get(path)
  if (!at || placing.rows <= canvas.rows) return null
  const stand = standOf(plan, placing, canvas.rows, { selected: null, first }, before)
  return besideCard(firstShowing(stand.first, at, canvas.rows), stand, path)
}
