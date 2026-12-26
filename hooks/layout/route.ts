// Pure: where the import lines run between the boxes (F09-R26), in whole cells, for every drawing of them. Unlike the layout pass it runs in a render.
import type { Edge } from '../../types'

/** A box on the raster, and the rows of its folder's frame. */
type Box = { left: number; top: number; w: number; h: number; frame: { top: number; bottom: number } }
type Frame = { left: number; top: number; g: { title: string; w: number; h: number } }
export type Corner = [x: number, y: number]
/** An import edge between two boxes: the cells its line turns in, from the one beside the importer's box to the one beside the box of the file it imports. `isUpward`: that file is the upper one, as in a link that closes a cycle. */
export type Line = { from: string; to: string; blind: boolean; isUpward: boolean; path: Corner[] }

/** What a cell of a box or a title costs a line that runs through it, where it can't be seen; the side of a frame costs 1. */
export const HIDDEN = 4

/** The cells a line passes, from its importer's end, by their index on a raster `columns` wide. */
export function cellsOf(path: Corner[], columns: number) {
  let [x, y] = path[0]!
  const out = [y * columns + x]
  for (const [tx, ty] of path) while (x !== tx || y !== ty) out.push((y += Math.sign(ty - y)) * columns + (x += Math.sign(tx - x)))
  return out
}

/** Without the points where the path goes straight on. */
function corners(path: Corner[]) {
  const out: Corner[] = []
  for (const p of path) {
    const a = out.at(-2), b = out.at(-1)
    if (b && b[0] === p[0] && b[1] === p[1]) continue
    if (a && b && (a[0] === b[0]) === (b[0] === p[0])) out.pop()
    out.push(p)
  }
  return out
}

/** The lines of the import `edges` whose ends are both `placed`, in the order of `edges`; and by cell what a line meets there: `HIDDEN`, 1 for a side, or nothing. */
export function route(edges: Edge[], placed: Map<string, Box>, frames: Frame[], columns: number, rows: number): { lines: Line[]; taken: Uint8Array } {
  // What a line goes around: the cells of boxes and titles, and less so the frames' sides (a line crosses a side, never runs along one).
  const taken = new Uint8Array(columns * rows)
  for (const { g, left, top } of frames) {
    const first = top * columns + left, last = first + (g.h - 1) * columns
    taken.fill(1, first, first + g.w).fill(1, last, last + g.w).fill(HIDDEN, first + 2, first + 2 + g.title.length)
    for (let i = first; i < last; i += columns) taken[i] = taken[i + g.w - 1] = 1
  }
  for (const p of placed.values()) for (let y = p.top; y < p.top + p.h; y++) taken.fill(HIDDEN, y * columns + p.left, y * columns + p.left + p.w)

  // What a run costs, counted along each row and each column, so a run costs two lookups.
  const alongRow = new Int32Array((columns + 1) * rows), alongColumn = new Int32Array(columns * (rows + 1))
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0, sum = 0, r = y * (columns + 1) + 1; x < columns; x++, i++) alongRow[r + x] = sum += taken[i]!
  for (let x = 0; x < columns; x++) for (let y = 0, sum = 0, c = x * (rows + 1) + 1; y < rows; y++) alongColumn[c + y] = sum += taken[y * columns + x]!
  const down = (x: number, a: number, b: number) => alongColumn[x * (rows + 1) + b + 1]! - alongColumn[x * (rows + 1) + a]! // column x from row a to b

  const lines: Line[] = []
  for (const { kind, from, to, blind } of edges) {
    const a = placed.get(from), b = placed.get(to)
    if (kind !== 'import' || !a || !b) continue
    // F09-R30: an importer's layer is above what it imports, so one end is always above the other (a link that closes a cycle points up): from the middle of the bottom side down to the top side.
    const [upper, lower] = a.top + a.h < b.top ? [a, b] : b.top + b.h < a.top ? [b, a] : [null, null]
    if (!upper || !lower) continue
    // It enters the top side straight below where it starts, else at the middle, a quarter or an end, and turns on the row, whose path crosses the fewest cells; of those the first choice's nearest column and the highest row, so the edges of one node leave it together and a line can pass a box in the way.
    const x0 = upper.left + (upper.w >> 1), y0 = upper.top + upper.h, y1 = lower.top - 1, centre = lower.left + (lower.w >> 1)
    const first = lower.left + 1, last = lower.left + lower.w - 2, aim = x0 >= first && x0 <= last ? x0 : centre
    let x1 = aim, mid = y0, fewest = Infinity
    for (const x of [aim, centre, (first + centre) >> 1, (centre + last + 1) >> 1, first, last]) { // the first choice, the middle, the quarters, the ends
      if (x !== aim && fewest < HIDDEN) break // the first choice crosses no box: nothing to slip past
      // Down from x0, across row m, down to y1, by the sums inlined: every run is inside the raster, and this loop is most of a frame's time.
      const c0 = x0 * (rows + 1), c1 = x * (rows + 1), lo = Math.min(x0, x), hi = Math.max(x0, x) + 1
      for (let m = y0; m <= y1; m++) {
        const r = m * (columns + 1)
        const n = alongColumn[c0 + m + 1]! - alongColumn[c0 + y0]! + alongRow[r + hi]! - alongRow[r + lo]! + alongColumn[c1 + y1 + 1]! - alongColumn[c1 + m]!
        if (n < fewest || (n === fewest && Math.abs(x - aim) < Math.abs(x1 - aim))) { x1 = x; mid = m; fewest = n }
      }
    }
    let path: Corner[] = [[x0, y0], [x0, mid], [x1, mid], [x1, y1]]
    // F09-R26: a line that crosses more than it must goes round instead: out under its own folder, along the clearest column (the nearest of those), and in over the other's.
    const out = upper.frame.bottom + 1, into = lower.frame.top - 1
    if (out < into && fewest > down(x0, y0, out) + down(x1, into, y1) + 2) {
      let c = x0, round = Infinity
      const both = down(x0, y0, out) + down(x1, into, y1), ro = out * (columns + 1), ri = into * (columns + 1)
      for (let x = 0; x < columns; x++) { // across row out, down column x, across row into, inlined
        const cx = x * (rows + 1)
        const n = both + alongRow[ro + Math.max(x0, x) + 1]! - alongRow[ro + Math.min(x0, x)]! + alongColumn[cx + into + 1]! - alongColumn[cx + out]! + alongRow[ri + Math.max(x, x1) + 1]! - alongRow[ri + Math.min(x, x1)]!
        if (n < round || (n === round && Math.abs(x - x0) < Math.abs(c - x0))) { c = x; round = n }
      }
      if (round < fewest) path = [[x0, y0], [x0, out], [c, out], [c, into], [x1, into], [x1, y1]]
    }
    const isUpward = upper === b
    lines.push({ from, to, blind, isUpward, path: corners(isUpward ? path.reverse() : path) })
  }
  return { lines, taken }
}
