// Pure: the cells of the graph, a `Raster` of boxes joined by box-drawing lines (F09-R23..R27), the light that runs over them, and their packed form.
import type { FileNode, Layout } from '../../types'
import { fileName } from '../layout/seed'
import type { View } from '../model/timeline'
import { CHANGE_TONE, FILL, NAME, STATE_TONE, TONE, nowNode, solid } from './palette'
import { DEFAULT, PAD, inPlaces, place, type Placed } from './place'

/** `[codePoint, foreground, background]` per cell, row-major, three words a cell: the Raster's own layout. */
type Cells = Uint32Array

// Box drawing by the directions a cell joins: up 1, down 2, left 4, right 8 (F09-R26).
const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8
const LINE = '│││─╯╮┤─╰╭├─┴┬┼' // by directions − 1
const DASH: Record<string, string> = { '│': '╎', '─': '╌' } // F09-R26: a blind edge's straight runs
const ARROW = { [UP]: '▼', [DOWN]: '▲' } as Record<number, string> // into a box's top side, or into its bottom side for a link that closes a cycle
const BOTH = '⇅' // two files that import each other, a single row apart

/** What the light needs to know of a frame: the cells of each file's box, and of each lit line how far along it a cell is, 0 at the importer and 1 at the file it imports. */
export type Scene = { cells: Cells; columns: number; boxes: Map<string, number[]>; flow: Map<number, number> }
/** F09-R27: `touch`: the boxes of `paths` flash and light runs down the lines of the focus. `open`: a band of light crosses the graph once. `step` counts from 0; past the last one the frame is plain. */
export type Pulse = { kind: 'touch' | 'open'; paths: string[]; step: number }
export const PULSE_STEPS = { touch: 10, open: 14 }

/** The cells as little-endian u32s, as standard padded base64. */
export const encode = (cells: Cells) => (new Uint8Array(cells.buffer) as Uint8Array & { toBase64(): string }).toBase64() // the engine has it, the es2023 lib does not

/** `a` with `part` (0 to 1) of `b`, in 8 steps: a Raster paints 1,024 pairs of colours at once. */
function mix(a: number, b: number, part: number) {
  const k = Math.round(Math.min(1, Math.max(0, part)) * 8) / 8
  const channel = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s
  return channel(16) | channel(8) | channel(0)
}

/** What fills the box of a file that is in context; null for one that is not, whose box is hollow. */
const fillOf = (n: FileNode, isFocus: boolean): number | null => (!solid(n.state) ? null : isFocus ? FILL.focus : n.change ? FILL[n.change] : FILL[n.state as 'read' | 'partial' | 'search'])

// F08-R7: what an empty graph says, centred: at live, and for an earlier turn (F13).
const NO_FILES: [string, number][] = [['No files yet in this turn', TONE.inactive.rgb]]
const WELCOME: [string, number][] = [['✻', TONE.claude.rgb], ['', DEFAULT], ['The graph starts with your next prompt', DEFAULT], ['', DEFAULT], ['Every file Claude reads, searches', TONE.inactive.rgb], ['or changes appears here,', TONE.inactive.rgb], ['linked by its imports.', TONE.inactive.rgb]]

/**
 * `columns × rows` cells on the terminal's own background (F09-R23): the folders' frames and boxes where `place` puts them (R24, R30), joined by box-drawing import edges (R26).
 * The focus, the selected node or else the now node, has a box in Claude's colour and lights its edges (R24, R26). The files of `picks` carry the key that opens them, 1 for the first (F08-R8).
 * F13: an earlier turn's graph is drawn in the places of the live one, the `plan`, so that no box moves while the person steps through the turns.
 */
export function paint({ graph, plan, earlier }: View, layout: Layout, columns: number, rows: number, selected: string | null, picks: string[]): Scene {
  const cells: Cells = new Uint32Array(columns * rows * 3)
  cells.set([32, DEFAULT, DEFAULT]) // a space on the terminal's own colours, copied over the rest in doubling runs
  for (let n = 3; n < cells.length; n *= 2) cells.copyWithin(n, 0, Math.min(n, cells.length - n))
  const set = (i: number, c: string, fg: number, bg = DEFAULT) => { cells[i * 3] = c.codePointAt(0)!; cells[i * 3 + 1] = fg; cells[i * 3 + 2] = bg }
  const scene: Scene = { cells, columns, boxes: new Map(), flow: new Map() }
  const files = Object.values(graph.files)
  if (!files.length) {
    const words = earlier ? NO_FILES : WELCOME, top = Math.max(0, (rows - words.length) >> 1)
    for (const [r, [text, fg]] of words.entries())
      if (top + r < rows && text.length <= columns) [...text].forEach((c, k) => set((top + r) * columns + ((columns - text.length) >> 1) + k, c, fg))
    return scene
  }
  const focus = selected !== null && graph.files[selected] ? selected : nowNode(graph)?.path ?? null // a selection that left the graph falls back to the now node
  const places = place(plan, layout, columns, rows, nowNode(plan)?.path ?? null) // whatever is selected: that moves no box (F10-AC8)
  const { placed, frames } = graph === plan ? places : inPlaces(places, graph)

  // What a line goes around: the cells of boxes and tags, and less so the frames' sides (a line crosses a side, never runs along one).
  const taken = new Uint8Array(columns * rows)
  const frame = new Uint8Array(columns * rows) // the directions of each frame cell, joined into the lines that cross it
  for (const p of placed.values()) for (let y = p.top; y < p.top + p.h; y++) taken.fill(4, y * columns + p.left, y * columns + p.left + p.w) // a box hides a line, a side only crosses it
  const boxes = taken.slice()
  const sides: number[] = [] // every frame cell, to draw
  const side = (i: number, d: number) => { frame[i] = d; taken[i] = 1; sides.push(i) }
  for (const { g, left, top } of frames) {
    const r = left + g.w - 1, b = top + g.h - 1
    for (let x = left + 1; x < r; x++) { side(top * columns + x, LEFT | RIGHT); side(b * columns + x, LEFT | RIGHT) }
    for (let y = top + 1; y < b; y++) { side(y * columns + left, UP | DOWN); side(y * columns + r, UP | DOWN) }
    side(top * columns + left, DOWN | RIGHT); side(top * columns + r, DOWN | LEFT); side(b * columns + left, UP | RIGHT); side(b * columns + r, UP | LEFT)
  }
  for (const { g, left, top } of frames) taken.fill(4, top * columns + left + 2, top * columns + left + 2 + g.title.length) // a title hides a line as a box does

  // F09-R26: each import edge an orthogonal line between its ends' facing sides; where lines meet, the box-drawing character of all their directions.
  const joins = new Uint8Array(columns * rows), lit = new Uint8Array(columns * rows), unseen = new Uint8Array(columns * rows) // unseen: a blind edge passes (dashed, error colour)
  const ends: { p: Placed; x: number; y: number; dir: number; isImported: boolean }[] = []
  const joined: number[] = [] // every line cell, to draw
  const join = (x: number, y: number, dir: number, on: boolean, blind: boolean) => {
    if (x < 0 || y < 0 || x >= columns || y >= rows) return
    const i = y * columns + x
    if (!joins[i]) joined.push(i)
    joins[i]! |= dir
    if (on) lit[i] = 1
    if (blind) unseen[i] = 1
  }
  /** Draws a line along `path`; for a lit one, notes how far along it each cell is, from the importer's end. */
  const run = (path: [number, number][], on: boolean, blind: boolean, isUpward: boolean) => {
    const seen: number[] = []
    for (let k = 1; k < path.length; k++) {
      let [x, y] = path[k - 1]!
      const [tx, ty] = path[k]!
      while (x !== tx || y !== ty) {
        const dx = Math.sign(tx - x), dy = Math.sign(ty - y)
        seen.push(y * columns + x)
        join(x, y, dx > 0 ? RIGHT : dx < 0 ? LEFT : dy > 0 ? DOWN : UP, on, blind)
        x += dx; y += dy
        join(x, y, dx > 0 ? LEFT : dx < 0 ? RIGHT : dy > 0 ? UP : DOWN, on, blind)
      }
    }
    const [x, y] = path.at(-1)!
    seen.push(y * columns + x)
    if (on) seen.forEach((i, k) => { if (taken[i]! >= 4) return; const t = seen.length > 1 ? k / (seen.length - 1) : 0; scene.flow.set(i, isUpward ? 1 - t : t) })
  }
  // What a run costs: the box and side cells it crosses, counted along each row and each column, so a run costs two lookups.
  const alongRow = new Int32Array((columns + 1) * rows), alongColumn = new Int32Array(columns * (rows + 1))
  for (let y = 0, i = 0; y < rows; y++) for (let x = 0, sum = 0, r = y * (columns + 1) + 1; x < columns; x++, i++) alongRow[r + x] = sum += taken[i]!
  for (let x = 0; x < columns; x++) for (let y = 0, sum = 0, c = x * (rows + 1) + 1; y < rows; y++) alongColumn[c + y] = sum += taken[y * columns + x]!
  const down = (x: number, a: number, b: number) => alongColumn[x * (rows + 1) + Math.max(a, b) + 1]! - alongColumn[x * (rows + 1) + Math.min(a, b)]! // column x from row a to b
  for (const e of graph.edges) {
    const a = placed.get(e.from), b = placed.get(e.to)
    if (e.kind !== 'import' || !a || !b) continue
    const on = e.from === focus || e.to === focus
    // F09-R30: an importer's layer is above what it imports, so one end is always above the other (a link that closes a cycle points up): from the middle of the bottom side down to the top side.
    const [upper, lower] = a.top + a.h < b.top ? [a, b] : b.top + b.h < a.top ? [b, a] : [null, null]
    if (!upper || !lower) continue
    // It enters the top side straight below where it starts, else at the middle, a quarter or an end, and turns on the row, whose path crosses the fewest cells; of those the first choice's nearest column and the highest row, so the edges of one node leave it together and a line can pass a box in the way.
    const x0 = upper.left + (upper.w >> 1), y0 = upper.top + upper.h, y1 = lower.top - 1, centre = lower.left + (lower.w >> 1)
    const first = lower.left + 1, last = lower.left + lower.w - 2, aim = x0 >= first && x0 <= last ? x0 : centre
    let x1 = aim, mid = y0, fewest = Infinity
    for (const x of [aim, centre, (first + centre) >> 1, (centre + last + 1) >> 1, first, last]) { // the first choice, the middle, the quarters, the ends
      if (x !== aim && fewest < 4) break // the first choice crosses no box: nothing to slip past
      // Down from x0, across row m, down to y1, by the sums inlined: every run is inside the raster, and this loop is most of a frame's time.
      const c0 = x0 * (rows + 1), c1 = x * (rows + 1), lo = Math.min(x0, x), hi = Math.max(x0, x) + 1
      for (let m = y0; m <= y1; m++) {
        const r = m * (columns + 1)
        const n = alongColumn[c0 + m + 1]! - alongColumn[c0 + y0]! + alongRow[r + hi]! - alongRow[r + lo]! + alongColumn[c1 + y1 + 1]! - alongColumn[c1 + m]!
        if (n < fewest || (n === fewest && Math.abs(x - aim) < Math.abs(x1 - aim))) { x1 = x; mid = m; fewest = n }
      }
    }
    let path: [number, number][] = [[x0, y0], [x0, mid], [x1, mid], [x1, y1]]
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
    join(x0, y0, UP, on, e.blind); join(x1, y1, DOWN, on, e.blind)
    run(path, on, e.blind, upper === b)
    ends.push({ p: upper, x: x0, y: y0 - 1, dir: DOWN, isImported: upper === b }, { p: lower, x: x1, y: y1 + 1, dir: UP, isImported: lower === b })
  }
  // F09-R30: the frames under the lines; where a line crosses a side, the side joins it (`┼`), in the line's colour. A box covers any line beneath it.
  for (const i of sides) set(i, LINE[frame[i]! - 1]!, TONE.subtle.rgb)
  // F09-R26: a blind edge is dashed (`╌ ╎`) in the error colour, which wins over the focus's.
  const wire = (i: number) => (unseen[i] ? TONE.blind.rgb : lit[i] ? TONE.claude.rgb : TONE.wire.rgb)
  for (const i of joined) if (!boxes[i]) {
    const line = LINE[(joins[i]! | frame[i]!) - 1]!
    set(i, unseen[i] ? DASH[line] ?? line : line, wire(i))
  }
  // The title over all of it, after `╭─`: the folder itself bright, those above it dimmed.
  for (const { g, left, top } of frames) {
    const own = g.title.lastIndexOf('/', g.title.length - 3) + 1
    ;[...g.title].forEach((c, k) => set(top * columns + left + 2 + k, c, c === ' ' ? DEFAULT : k < own ? TONE.border.rgb : TONE.title.rgb))
  }

  // F09-R24: the boxes over the lines: filled for a file in context, a dashed outline for one that is not, the size bar along the bottom.
  const biggest = Math.max(1, ...files.map(n => n.tokens ?? 0))
  for (const p of placed.values()) {
    const { node, text, left, top, w, boxed } = p, isFocus = node.path === focus, fill = fillOf(node, isFocus)
    const at = (x: number, y: number) => (top + y) * columns + left + x
    scene.boxes.set(node.path, Array.from({ length: p.h * w }, (_, k) => at(k % w, Math.floor(k / w))))
    const middle = boxed ? 1 : 0
    for (let k = 0; k < w; k++) set(at(k, middle), ' ', DEFAULT, fill ?? DEFAULT)
    if (boxed) {
      const bar = node.tokens === null ? 0 : Math.max(1, Math.round((w - 2) * Math.sqrt(node.tokens / biggest)))
      const border = isFocus ? TONE.claude.rgb : node.change ? CHANGE_TONE[node.change].rgb : TONE.subtle.rgb
      for (let k = 0; k < w; k++) {
        const isBar = k > 0 && k <= bar, end = k === 0 ? 0 : k === w - 1 ? 2 : 1
        set(at(k, 0), (fill === null ? '╭┄╮' : '▗▄▖')[end]!, fill ?? border)
        set(at(k, 2), fill === null ? (isBar ? '━' : '╰┄╯'[end]!) : '▝▀▘'[end]!, isBar ? STATE_TONE[node.state].rgb : fill ?? border)
      }
      if (fill === null) { set(at(0, 1), '┆', border); set(at(w - 1, 1), '┆', border) }
    }
    // The focus's name is bright on its box; a tag that is not in context has no fill, so its name takes Claude's colour instead.
    const end = 2 + [...fileName(node.path)].length
    text.forEach(([c, fg], k) => set(at(PAD + k, middle), c, isFocus && k >= 2 && k < end ? (fill === null ? TONE.claude.rgb : NAME) : fg, fill ?? DEFAULT))
    // F08-R8: the key that opens the file's card, as a key cap at its left end.
    const key = picks.indexOf(node.path) + 1
    if (key) set(at(0, middle), String(key), TONE.ink.rgb, TONE.inContext.rgb)
  }
  // F09-R26: the line's last cell before the file that is imported is an arrow into it; where a folder's title hides that cell, the one before; where other lines go on from there, the box's own edge. The outline of a file that is not in context joins the line of an importer.
  for (const { p, x, y, dir, isImported } of ends) {
    const i = y * columns + x, step = dir === UP ? -columns : columns, ahead = dir === UP ? DOWN : UP
    if (isImported) {
      const last = [i + step, i + 2 * step].find(c => joins[c] && !boxes[c] && taken[c]! < 4), via = last === undefined ? 0 : joins[last]! & ~ahead
      if (last !== undefined && (via === dir || via === LEFT || via === RIGHT)) set(last, cells[last * 3] === ARROW[ahead]!.codePointAt(0) ? BOTH : ARROW[dir]!, wire(last)) // straight on, or round one corner: the line ends here
      else if (p.boxed) set(i, ARROW[dir]!, wire(i + step))
    } else if (p.boxed && !solid(p.node.state) && String.fromCodePoint(cells[i * 3]!) !== '━') set(i, LINE[(LEFT | RIGHT | dir) - 1]!, cells[i * 3 + 1]!) // the size bar stays whole
  }
  // NFR-A3: files without a place are in the list, and the last row says so.
  const missing = files.length - placed.size, note = ` +${missing} more in the list `
  if (missing > 0 && note.length <= columns) [...note].forEach((c, k) => set(columns * rows - note.length + k, c, c === ' ' ? DEFAULT : TONE.edited.rgb))
  return scene
}

/** F09-R27: the frame of `scene` at one step of the light; the plain one past its last step. */
export function light({ cells, columns, boxes, flow }: Scene, { kind, paths, step }: Pulse): Cells {
  if (step >= PULSE_STEPS[kind] - 1) return cells
  const out = cells.slice(), done = step / (PULSE_STEPS[kind] - 1)
  const glow = (i: number, part: number) => {
    if (part <= 0) return
    if (out[i * 3 + 1] !== DEFAULT) out[i * 3 + 1] = mix(out[i * 3 + 1]!, NAME, part)
    if (out[i * 3 + 2] !== DEFAULT) out[i * 3 + 2] = mix(out[i * 3 + 2]!, NAME, part * 0.6)
  }
  if (kind === 'touch') {
    for (const path of paths) for (const i of boxes.get(path) ?? []) glow(i, 0.9 * (1 - done) ** 2)
    for (const [i, t] of flow) glow(i, 1 - Math.abs(t - done * 1.3) / 0.22)
    return out
  }
  const rows = cells.length / 3 / columns, reach = columns + 2 * rows
  for (let i = 0; i < columns * rows; i++) if (cells[i * 3] !== 32 || cells[i * 3 + 2] !== DEFAULT) glow(i, 0.9 * (1 - Math.abs((i % columns) + 2 * Math.floor(i / columns) - done * (reach + 24) + 12) / 14))
  return out
}
