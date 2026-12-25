// Pure: the cells of the graph, a `Raster` of boxes joined by box-drawing lines (F09-R23..R27), the light that runs over them, and their packed form.
import type { FileNode, Layout } from '../../types'
import { HIDDEN, type Line } from '../layout/route'
import { fileName } from '../layout/seed'
import type { View } from '../model/timeline'
import { CHANGE_TONE, FILL, NAME, STATE_TONE, TONE, solid } from './palette'
import { DEFAULT, PAD, place } from './place'

/** `[codePoint, foreground, background]` per cell, row-major, three words a cell: the Raster's own layout. */
type Cells = Uint32Array

// Box drawing by the directions a cell joins: up 1, down 2, left 4, right 8 (F09-R26).
const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8
const LINE = '│││─╯╮┤─╰╭├─┴┬┼' // by directions − 1
const DASH: Record<string, string> = { '│': '╎', '─': '╌' } // F09-R26: a blind edge's straight runs
const ARROW = { [DOWN]: '▼', [UP]: '▲' } as Record<number, string> // by the way it points: into a box's top side, or into its bottom side for a link that closes a cycle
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

/** The direction of a step from one cell to the next, or by a row. */
const towards = (step: number) => (step === 1 ? RIGHT : step === -1 ? LEFT : step > 0 ? DOWN : UP)

/** The cells a line passes, from its importer's end. */
function cellsOf(path: Line['path'], columns: number) {
  let [x, y] = path[0]!
  const out = [y * columns + x]
  for (const [tx, ty] of path) while (x !== tx || y !== ty) out.push((y += Math.sign(ty - y)) * columns + (x += Math.sign(tx - x)))
  return out
}

// F08-R7: what an empty graph says, centred: at live, and for an earlier turn (F13).
const NO_FILES: [string, number][] = [['No files yet in this turn', TONE.inactive.rgb]]
const WELCOME: [string, number][] = [['✻', TONE.claude.rgb], ['', DEFAULT], ['The graph starts with your next prompt', DEFAULT], ['', DEFAULT], ['Every file Claude reads, searches', TONE.inactive.rgb], ['or changes appears here,', TONE.inactive.rgb], ['linked by its imports.', TONE.inactive.rgb]]

/**
 * `columns × rows` cells on the terminal's own background (F09-R23): the folders' frames, the boxes and the import lines where `place` puts them (R24, R30), the lines in box-drawing characters (R26).
 * The focus, the selected node or else the now node, has a box in Claude's colour and lights its edges (R24, R26). The files of `picks` carry the key that opens them, 1 for the first (F08-R8).
 */
export function paint(view: View, layout: Layout, columns: number, rows: number, selected: string | null, picks: string[]): Scene {
  const cells: Cells = new Uint32Array(columns * rows * 3)
  cells.set([32, DEFAULT, DEFAULT]) // a space on the terminal's own colours, copied over the rest in doubling runs
  for (let n = 3; n < cells.length; n *= 2) cells.copyWithin(n, 0, Math.min(n, cells.length - n))
  const set = (i: number, c: string, fg: number, bg = DEFAULT) => { cells[i * 3] = c.codePointAt(0)!; cells[i * 3 + 1] = fg; cells[i * 3 + 2] = bg }
  const scene: Scene = { cells, columns, boxes: new Map(), flow: new Map() }
  const files = Object.values(view.graph.files)
  if (!files.length) {
    const words = view.earlier ? NO_FILES : WELCOME, top = Math.max(0, (rows - words.length) >> 1)
    for (const [r, [text, fg]] of words.entries())
      if (top + r < rows && text.length <= columns) [...text].forEach((c, k) => set((top + r) * columns + ((columns - text.length) >> 1) + k, c, fg))
    return scene
  }
  const { placed, frames, lines, taken, focus } = place(view, layout, columns, rows, selected)

  // F09-R30: the frames under the lines.
  const frame = new Uint8Array(columns * rows) // the directions of each frame cell, joined into the lines that cross it
  const side = (i: number, d: number) => { frame[i] = d; set(i, LINE[d - 1]!, TONE.subtle.rgb) }
  for (const { g, left, top } of frames) {
    const r = left + g.w - 1, b = top + g.h - 1
    for (let x = left + 1; x < r; x++) { side(top * columns + x, LEFT | RIGHT); side(b * columns + x, LEFT | RIGHT) }
    for (let y = top + 1; y < b; y++) { side(y * columns + left, UP | DOWN); side(y * columns + r, UP | DOWN) }
    side(top * columns + left, DOWN | RIGHT); side(top * columns + r, DOWN | LEFT); side(b * columns + left, UP | RIGHT); side(b * columns + r, UP | LEFT)
  }

  // F09-R26: where lines meet, the box-drawing character of all their directions.
  const joins = new Uint8Array(columns * rows), lit = new Uint8Array(columns * rows), unseen = new Uint8Array(columns * rows) // unseen: a blind edge passes (dashed, error colour)
  const joined: number[] = [] // every line cell, to draw
  const ends: { from: string; to: string; out: number; into: number; onward: number }[] = [] // the cells of the two boxes a line joins, and a row on from one to the other
  for (const { from, to, blind, isUpward, path } of lines) {
    const on = from === focus || to === focus, passed = cellsOf(path, columns), end = passed.length - 1, onward = isUpward ? -columns : columns
    let before = passed[0]! - onward
    ends.push({ from, to, out: before, into: passed[end]! + onward, onward })
    for (let k = 0; k <= end; k++) {
      const i = passed[k]!
      if (!joins[i]) joined.push(i)
      joins[i]! |= towards(before - i) | towards((passed[k + 1] ?? i + onward) - i)
      if (on) lit[i] = 1
      if (blind) unseen[i] = 1
      if (on && taken[i]! < HIDDEN) {
        const down = end && (isUpward ? end - k : k) / end // how far down the line, whichever way the import goes
        scene.flow.set(i, isUpward ? 1 - down : down)
      }
      before = i
    }
  }
  // F09-R26: a blind edge is dashed (`╌ ╎`) in the error colour, which wins over the focus's. F09-R30: where a line crosses a side, the side joins it (`┼`), in the line's colour.
  const wire = (i: number) => (unseen[i] ? TONE.blind.rgb : lit[i] ? TONE.claude.rgb : TONE.wire.rgb)
  for (const i of joined) {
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
  for (const { from, to, out, into, onward } of ends) {
    const importer = placed.get(from)!, ahead = towards(onward), back = towards(-onward)
    if (importer.boxed && !solid(importer.node.state) && String.fromCodePoint(cells[out * 3]!) !== '━') set(out, LINE[(LEFT | RIGHT | ahead) - 1]!, cells[out * 3 + 1]!) // the size bar stays whole
    const last = [into - onward, into - 2 * onward].find(c => joins[c] && taken[c]! < HIDDEN), via = last === undefined ? 0 : joins[last]! & ~ahead
    if (last !== undefined && (via === back || via === LEFT || via === RIGHT)) set(last, cells[last * 3] === ARROW[back]!.codePointAt(0) ? BOTH : ARROW[ahead]!, wire(last)) // straight on, or round one corner: the line ends here
    else if (placed.get(to)!.boxed) set(into, ARROW[ahead]!, wire(into - onward))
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
