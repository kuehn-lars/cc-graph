// Pure: where everything of the graph goes on the raster, for every drawing of it: one frame a folder, in layers of the imports, fitted to the raster (F09-R24, R30), and the import lines between the boxes (R26).
import type { FileNode, Graph, Layout } from '../../types'
import { route, type Line } from '../layout/route'
import { fileName, folderOf, seedPoint } from '../layout/seed'
import type { View } from '../model/timeline'
import { CHANGE_TONE, DEFAULT, GLYPH, NAME, STATE_TONE, TONE, changeParts, nowNode, solid, touchedFiles } from './palette'
import { cols, tail } from './width'

/** A rectangle of cells, counted from the graph's top left corner: a file's box, or the card over the graph. */
export type Spot = { left: number; top: number; columns: number; rows: number }
/** A node on the raster: its content row's characters and colours, its box (or tag), and the rows of its folder's frame. `isLow`, on the desktop: a box of a folder too narrow for a change beside every name, so its change stands below. */
export type Placed = { node: FileNode; text: [string, number][]; left: number; top: number; w: number; h: number; boxed: boolean; isLow?: boolean; frame: { top: number; bottom: number } }
export type Member = { node: FileNode; text: [string, number][]; at: { x: number; y: number }; layer: number }
type Slot = Omit<Placed, 'node' | 'text' | 'frame'>
/** A folder's frame and the spots of its nodes inside it, relative to its top-left corner. */
export type Group = { folder: string; title: string; w: number; h: number; slots: Slot[]; members: Member[] }
/** A folder's frame where it goes on the raster. */
export type Frame = { g: Group; left: number; top: number }
/** Where the files of a graph go. */
export type Boxes = { placed: Map<string, Placed>; frames: Frame[] }
/** Where everything of a graph goes, in whole cells, and on how many `rows`: its files, its folders' frames and its import lines, with what a line meets in each cell (see `route`). `focus` is the selected node or else the now node, and `followed` the first row in view while the graph follows (`following`). `live`: the files where the live graph has them. */
export type Places = Boxes & { rows: number; lines: Line[]; taken: Uint8Array; focus: string | null; followed: number; live: Map<string, Placed> }

/** The columns before a file's glyph, in its box or tag: the key that opens it stands in the first. */
export const PAD = 2
/** F09-R24: what a box holds: the glyph, the file name (a character a Raster refuses as `?`; dimmed for a deleted file and one that is not in context), the change word. */
export function content(n: FileNode): [string, number][] {
  const name = solid(n.state) && n.change !== 'deleted' ? NAME : TONE.inactive.rgb
  return [
    [GLYPH[n.state], STATE_TONE[n.state].rgb], [' ', DEFAULT],
    ...[...fileName(n.path)].map(c => [cols(c) === 1 && c.codePointAt(0)! <= 0xffff ? c : '?', name] as [string, number]),
    ...(n.change ? [['  ', TONE.text] as const, ...changeParts(n)] : []).flatMap(([t, tone]) => [...t].map(c => [c, tone.rgb] as [string, number])),
  ]
}

/** Where the file name stands in a file's box or tag: its row, and its columns from the first to the one after the last. */
export const nameIn = ({ node, boxed }: Placed) => ({ row: boxed ? 1 : 0, from: PAD + 2, to: PAD + 2 + [...fileName(node.path)].length })
export const spotOf = ({ left, top, w, h }: Placed): Spot => ({ left, top, columns: w, rows: h })

/** F09-R30: the layer of each of `ids` under the links `[from, to]`: 0 for one nothing links to, else one more than the deepest that links to it; a link that closes a cycle is ignored (depth first, in `ids` order). */
export function layers(ids: string[], links: [string, string][]) {
  const out = new Map(ids.map(id => [id, [] as string[]]))
  for (const [a, b] of links) if (a !== b && out.has(a) && out.has(b) && !out.get(a)!.includes(b)) out.get(a)!.push(b)
  const state = new Map<string, 1 | 2>(), order: string[] = [], kept = new Map(ids.map(id => [id, [] as string[]]))
  const visit = (id: string) => {
    state.set(id, 1)
    for (const to of out.get(id)!) {
      if (state.get(to) === 1) continue // a back link: ignored
      kept.get(id)!.push(to)
      if (!state.has(to)) visit(to)
    }
    state.set(id, 2)
    order.push(id)
  }
  for (const id of ids) if (!state.has(id)) visit(id)
  const layer = new Map(ids.map(id => [id, 0]))
  for (const id of order.reverse()) for (const to of kept.get(id)!) layer.set(to, Math.max(layer.get(to)!, layer.get(id)! + 1))
  return layer
}

const TITLE_COLUMNS = 24

/** F16: a folder's path in at most `room` columns: "…" stands for the folders that leave from its start; a last folder too long on its own loses its start. */
export function titleOf(folder: string, room: number) {
  const full = folder ? `${folder}/` : './'
  if (cols(full) <= room) return full
  for (let i = full.indexOf('/'); i < full.length - 1; i = full.indexOf('/', i + 1)) if (1 + cols(full.slice(i)) <= room) return `…${full.slice(i)}`
  return `…${tail(full, room - 1)}`
}

/** F09-R30: a folder's nodes in lines, at most `k` to a line and a new line for each layer of the imports inside the folder, in order of layer, then position, then path; each line centred, 2 columns between boxes and a row between lines; the frame 2 columns wider each side and a row taller each end. `boxed` false draws every node as a tag. Null where the frame is wider than `maxW`. */
function arrange(folder: string, members: Member[], boxed: boolean, maxW: number, k: number): Group | null {
  const lines: { w: number; h: number; slots: { m: Member; w: number; h: number; boxed: boolean }[] }[] = []
  for (const m of members) {
    const box = boxed && m.node.state !== 'ghost' // F09-R24: a ghost is never opened, so it has no box
    const slot = { m, w: m.text.length + PAD + (box ? PAD : 1), h: box ? 3 : 1, boxed: box }
    const line = lines[lines.length - 1]
    if (line && line.slots.length < k && line.slots[0]!.m.layer === m.layer) { line.slots.push(slot); line.w += 2 + slot.w; line.h = Math.max(line.h, slot.h) }
    else lines.push({ slots: [slot], w: slot.w, h: slot.h })
  }
  const nodes = Math.max(...lines.map(l => l.w))
  const title = ` ${titleOf(folder, Math.min(Math.max(TITLE_COLUMNS, nodes - 3), maxW - 8))} ` // F16: as wide as the nodes, less its two spaces and the side after it; never wider than the pane, less those, the frame's 4 columns and one to spare
  const inner = Math.max(cols(title) + 1, nodes)
  // A row between lines, where the lines between them run; two lines of tags of one layer close up (nothing links them).
  const gap = (i: number) => (i && (lines[i]!.h > 1 || lines[i - 1]!.h > 1 || lines[i]!.slots[0]!.m.layer !== lines[i - 1]!.slots[0]!.m.layer) ? 1 : 0)
  const w = inner + 4, h = lines.reduce((s, l, i) => s + l.h + gap(i), 0) + 2
  if (w > maxW) return null
  const slots: Slot[] = [], ordered: Member[] = []
  let top = 1
  for (const [i, l] of lines.entries()) {
    top += gap(i)
    let left = 2 + (l.slots.some(b => b.boxed) ? (inner - l.w) >> 1 : 0) // boxes centred, tags flush left like the list
    for (const b of l.slots) {
      slots.push({ left, top: top + ((l.h - b.h) >> 1), w: b.w, h: b.h, boxed: b.boxed })
      ordered.push(b.m)
      left += b.w + 2
    }
    top += l.h
  }
  return { folder, title, w, h, slots, members: ordered }
}

/** F09-R30: how a folder is arranged on a raster `maxW` wide, by the rows there are: of every `k` whose frame fits, the one whose shape is nearest 1.5 × maxW / rows (2 to 6); null when none fits. Each arrangement is worked out once, so the same one is the same object. */
function arrangements(folder: string, members: Member[], boxed: boolean, maxW: number) {
  const known: Group[] = []
  let isAll = false
  return (rows: number): Group | null => {
    const aspect = Math.min(6, Math.max(2, (1.5 * maxW) / rows)) * (boxed ? 1 : 2) // F09-R30: the shape the lines aim for, columns per row: wider in a wide pane, and for tags, a row each
    let best: Group | null = null, bestScore = Infinity
    for (let k = 1; k <= members.length; k++) {
      if (k > known.length && !isAll) {
        const group = arrange(folder, members, boxed, maxW, k)
        if (group) known.push(group)
        else isAll = true // wider with every k
      }
      const next = known[k - 1]
      if (!next) break
      if (next.h > rows) continue
      const score = Math.abs(Math.log(next.w / next.h / aspect))
      if (score >= bestScore) break // w / h only grows with k: past the best shape it gets no nearer
      bestScore = score
      best = next
    }
    return best
  }
}

/** F09-R30: `v` of `values` onto `lo..hi`, the values' range padded by 8 units each side and at least `span`, centred. */
function fit(values: number[], lo: number, hi: number, span: number) {
  const min = Math.min(...values), max = Math.max(...values)
  const scale = (hi - lo) / Math.max(max - min + 16, span)
  return (v: number) => (lo + hi) / 2 + (v - (min + max) / 2) * scale
}

const GAP_X = 3, GAP_Y = 1 // between folders in a row, and between rows: where the lines run

/** The file nodes by folder, each folder's in order of the layers of the imports inside it, then of position (F09-R30). */
export function membersOf(graph: Graph, layout: Layout) {
  const links = graph.edges.filter(e => e.kind === 'import' && graph.files[e.from] && graph.files[e.to]).map(e => [e.from, e.to] as [string, string])
  const byFolder = new Map<string, Member[]>(), inside = new Map<string, [string, string][]>()
  for (const n of Object.values(graph.files)) {
    const f = folderOf(n.path), member = { node: n, text: content(n), at: layout[n.path] ?? seedPoint(f), layer: 0 }
    if (byFolder.has(f)) byFolder.get(f)!.push(member)
    else { byFolder.set(f, [member]); inside.set(f, []) }
  }
  for (const link of links) if (folderOf(link[0]) === folderOf(link[1])) inside.get(folderOf(link[0]))!.push(link)
  const folders = [...byFolder.keys()].sort()
  for (const [f, ms] of byFolder) {
    const inner = layers(ms.map(m => m.node.path).sort(), inside.get(f)!)
    for (const m of ms) m.layer = inner.get(m.node.path)!
    ms.sort((a, b) => a.layer - b.layer || a.at.x - b.at.x || (a.node.path < b.node.path ? -1 : 1))
  }
  return { links, byFolder, folders }
}

/** Every file of `frames` in its place. */
export function filesIn(frames: Frame[]): Boxes {
  const placed = new Map<string, Placed>()
  for (const { g, left, top } of frames)
    g.slots.forEach((s, k) => {
      const { node, text } = g.members[k]!
      placed.set(node.path, { ...s, node, text, left: left + s.left, top: top + s.top, frame: { top, bottom: top + g.h - 1 } })
    })
  return { placed, frames }
}

/**
 * F09-R30: the file nodes grouped by folder, each folder a frame titled with the end of its path (F16) around its nodes' boxes, at the mean of its nodes' positions in `layout` (else their folder's seed point, F09-R9) fitted to a raster `columns` wide, moved off the other folders. The parts of that which don't depend on its rows are worked out once.
 */
function placer(graph: Graph, layout: Layout, columns: number, now: string | null) {
  const { links, byFolder, folders } = membersOf(graph, layout)
  // The folders in layers too: one that imports from another sits above it; a folder with no import either way sits apart, in free space.
  const folderLinks = links.map(([a, b]) => [folderOf(a), folderOf(b)] as [string, string]).filter(([a, b]) => a !== b)
  const linked = new Set(folderLinks.flat()), importers = new Map(folders.map(f => [f, [] as string[]]))
  for (const [a, b] of folderLinks) importers.get(b)!.push(a)
  const depth = layers(folders, folderLinks)
  const inLayers: string[][] = [], loose: string[] = [] // with no import between folders, every folder is in one layer
  for (const f of folders) if (linked.has(f) || !linked.size) (inLayers[linked.size ? depth.get(f)! : 0] ??= []).push(f); else loose.push(f)
  const mapX = fit([...byFolder.values()].flat().map(m => m.at.x), 0, columns, 40)
  const meanX = new Map(folders.map(f => [f, byFolder.get(f)!.reduce((s, m) => s + mapX(m.at.x), 0) / byFolder.get(f)!.length]))
  loose.sort((a, b) => meanX.get(b)! - meanX.get(a)! || (a < b ? -1 : 1))
  const [boxesOf, tagsOf] = [true, false].map(boxed => new Map(folders.map(f => [f, arrangements(f, byFolder.get(f)!, boxed, columns)]))) as [Map<string, (rows: number) => Group | null>, Map<string, (rows: number) => Group | null>]

  /** The shape of each folder on `rows` rows, its nodes in boxes if that fits, null for one that has no place there. */
  const shapesOn = (rows: number) => new Map(folders.map(f => [f, boxesOf.get(f)!(rows) ?? tagsOf.get(f)!(rows)]))
  type Shapes = ReturnType<typeof shapesOn>

  /** Where the frame of each folder with a shape goes with `extra` more rows between rows, from the top; null when that takes more than `rows`. */
  const build = (shape: Shapes, rows: number, extra: number): Frame[] | null => {
    const out: Frame[] = []
    const centre = new Map<string, number>()
    let y = 0
    for (const layer of inLayers) {
      // A folder under the folders that import it: at the mean of their centres, else at its nodes' mean position.
      const bary = (f: string) => {
        const above = importers.get(f)!.flatMap(a => centre.get(a) ?? [])
        return above.length ? above.reduce((s, x) => s + x, 0) / above.length : meanX.get(f)!
      }
      const here = layer.filter(f => shape.get(f)).map(f => ({ f, g: shape.get(f)!, x: bary(f) })).sort((a, b) => a.x - b.x || (a.f < b.f ? -1 : 1))
      // Wrapped into rows as wide as the raster; in a row each folder as near its spot as its neighbours let it.
      for (let i = 0; i < here.length; ) {
        let j = i, w = here[i]!.g.w
        while (j + 1 < here.length && w + GAP_X + here[j + 1]!.g.w <= columns) w += GAP_X + here[++j]!.g.w
        const row = here.slice(i, j + 1).map(({ f, g, x }) => ({ f, g, left: Math.round(x - g.w / 2) }))
        for (let k = 0; k < row.length; k++) row[k]!.left = Math.max(row[k]!.left, k ? row[k - 1]!.left + row[k - 1]!.g.w + GAP_X : 0)
        for (let k = row.length - 1; k >= 0; k--) row[k]!.left = Math.min(row[k]!.left, k < row.length - 1 ? row[k + 1]!.left - GAP_X - row[k]!.g.w : columns - row[k]!.g.w)
        for (const r of row) { centre.set(r.f, r.left + r.g.w / 2); out.push({ g: r.g, left: r.left, top: y }) }
        y += Math.max(...row.map(r => r.g.h)) + GAP_Y + extra
        if (y - GAP_Y - extra > rows) return null
        i = j + 1
      }
    }
    const free = loose.flatMap(f => shape.get(f) ?? [])
    // The layers centred across the room the folders without imports leave at the right, when they fit beside them; else across the raster.
    if (out.length) {
      const lo = Math.min(...out.map(f => f.left)), hi = Math.max(...out.map(f => f.left + f.g.w))
      const side = Math.max(0, ...free.map(g => g.w + GAP_X))
      const width = hi - lo + side <= columns ? columns - side : columns
      const shift = Math.max(0, (width - (hi - lo)) >> 1) - lo
      for (const f of out) f.left += shift
    }
    // A folder with no import either way in the first free spot, top down and then right to left, 2 columns and 1 row clear of every frame.
    for (const g of free) {
      let spot: Frame | null = null
      for (let top = 0; !spot && top + g.h <= rows; top++)
        for (let left = columns - g.w; !spot && left >= 0; ) {
          const near = out.find(o => left < o.left + o.g.w + 2 && left + g.w > o.left - 2 && top < o.top + o.g.h + 1 && top + g.h > o.top - 1)
          if (near) left = near.left - 2 - g.w // clear of that one, the first column that can be
          else spot = { g, left, top }
        }
      if (!spot) return null
      out.push(spot)
    }
    return out
  }
  /** Turns the tallest boxed folder into tags; says whether that made it lower. */
  const shrink = (shape: Shapes, rows: number) => {
    let boxed: Group | null = null
    for (const g of shape.values()) if (g?.slots.some(s => s.boxed) && (!boxed || g.h > boxed.h)) boxed = g // of equal ones the first by name
    const tags = boxed && tagsOf.get(boxed.folder)!(rows)
    if (!boxed || !tags || tags.h >= boxed.h) return false
    shape.set(boxed.folder, tags)
    return true
  }
  // A folder without a change before one with, as eviction keeps changed files (I5); of those the one Claude touched longest ago; never the now node's.
  const keep = (f: string) => {
    const ms = byFolder.get(f)!
    return ms.some(m => m.node.path === now) ? Infinity : (ms.some(m => m.node.change) ? 1e9 : 0) + Math.max(...ms.map(m => m.node.touched))
  }

  return {
    /** The files on `rows` rows, centred down them. Each folder is boxed while the whole fits; else the tallest boxed folder becomes tags, one at a time; else a folder is left out, one at a time (the list still has its files, NFR-A3). With `isWhole` null where not every opened file fits in a box. */
    on(rows: number, isWhole = false): Boxes | null {
      const shape = shapesOn(rows)
      let framed: Frame[] | null
      while (!(framed = build(shape, rows, 0))) {
        if (isWhole) return null
        if (!shrink(shape, rows)) shape.set(folders.filter(f => shape.get(f)).reduce((a, b) => (keep(b) < keep(a) ? b : a)), null)
      }
      // With as much room between rows as fits, at most 3 more rows.
      for (let extra = 3; extra > 0; extra--) { const airy = build(shape, rows, extra); if (airy) { framed = airy; break } }
      const shift = framed.length ? (rows - Math.max(...framed.map(f => f.top + f.g.h))) >> 1 : 0
      return filesIn(framed.map(f => ({ ...f, top: f.top + shift })))
    },
    /**
     * F17: the fewest rows from `rows` to `most` on which `on` leaves no folder out but the ones that have no place on `most` rows either, as they are wider than the raster; `most` where there are none.
     * What the folders need changes only with their shapes, so it is worked out once for each set of those, not for each number of rows.
     */
    fewest(rows: number, most: number) {
      const placeable = folders.filter(f => tagsOf.get(f)!(most))
      let before: (Group | null)[] = [], need = Infinity
      for (; rows < most; rows++) {
        const shape = shapesOn(rows), tags = folders.map(f => tagsOf.get(f)!(rows)), now = [...shape.values(), ...tags]
        if (now.some((g, i) => g !== before[i]) || !before.length) {
          before = now
          need = Infinity
          if (placeable.every(f => shape.get(f)))
            do {
              const framed = build(shape, need - 1, 0)
              if (framed) need = Math.max(0, ...framed.map(f => f.top + f.g.h))
            } while (shrink(shape, rows))
        }
        if (need <= rows) return rows
      }
      return most
    },
  }
}

/** Where the files go on `columns × rows` cells; null with `isWhole` where not every opened one fits in a box. */
export const placeBoxes = (graph: Graph, layout: Layout, columns: number, rows: number, now: string | null, isWhole = false) => placer(graph, layout, columns, now).on(rows, isWhole)

/** How many graphs a cache of where they went holds. */
export const KEPT = 4
/** Where the graphs before went, by all that decides it: a scroll, a selection or a frame of the light places none again. */
export type Placings = Map<string, Boxes & { rows: number }>

/** F17: where the files go in a pane with `rows` for them, and on how many rows that is: more than the pane has only where a file would be left out. */
function placeHigh(graph: Graph, layout: Layout, columns: number, rows: number, most: number, known: Placings) {
  const key = JSON.stringify([columns, rows, placedBy(graph), layout]), before = known.get(key)
  if (before) return before
  const at = placer(graph, layout, columns, nowOf(graph)), high = at.fewest(rows, most), placing = { ...at.on(high)!, rows: high }
  if (known.size >= KEPT) known.delete(known.keys().next().value!)
  known.set(key, placing)
  return placing
}

/** All that decides where the files and lines of `graph` go, but for its layout. */
export const placedBy = (graph: Graph) => [
  nowOf(graph),
  Object.values(graph.files).map(n => [n.path, n.state === 'ghost', n.change, n.added, n.removed]),
  graph.edges.map(e => [e.from, e.to, e.kind, e.blind]),
]

/** F13: what the box of a node holds in `room` columns: a change word too long for them is cut and closed by "…" in its colour. */
function contentIn(n: FileNode, room: number) {
  const text = content(n)
  return n.change && text.length > room ? [...text.slice(0, room - 1), ['…', CHANGE_TONE[n.change].rgb] as [string, number]] : text
}

/**
 * F13: the files of an earlier `graph` in the places of the live one, which has none for a file it has since dropped; a frame without any of its files goes.
 * A box keeps its size, and a longer text may take the free column beside the live one, so that at least the file name is whole. A ghost in the place of a box is a tag, its name where the box has it.
 */
export function inPlaces({ placed, frames }: Boxes, graph: Graph): Boxes {
  const then = new Map<string, Placed>()
  for (const [path, p] of placed) {
    const node = graph.files[path]
    if (!node) continue
    const text = contentIn(node, p.text.length + 1)
    const at = p.boxed && node.state === 'ghost' ? { ...p, top: p.top + 1, h: 1, boxed: false } : p // F09-R24
    then.set(path, { ...at, node, text, w: at.boxed || p.w < p.text.length + PAD + 1 ? p.w : text.length + PAD + 1 }) // a box narrower than its text, as on the desktop, keeps its width
  }
  return { placed: then, frames: frames.filter(f => f.g.members.some(m => graph.files[m.node.path])) }
}

/**
 * F17: the first row in view, moved from `first` just so far that the file at `at` is whole in view on `rows` rows, with the title of its folder, as a box doesn't name that, or without it where the two are too far apart.
 * The last row doesn't count, as its words can lie over a file.
 */
function reaching(first: number, { top, h, frame }: Placed, rows: number) {
  const from = top + h - (rows - 1)
  return Math.min(Math.max(first, from), frame.top < from ? top : frame.top)
}

// The rows the lowest card needs beside its file's box: the path, what else it says or that it leaves out more, and its keys.
const CARD_ROWS = 3
/**
 * F17: the first row in view, moved from `first` just so far that the box at `at` is at the edge of the `rows` rows, where neither side of it has room for its card: at the nearer edge, or going down (`way` 1) or up (-1) the graph.
 * The box can be so near an end of the graph that this leads past it. Without a box, or with one out of view, nothing moves.
 */
export function besideCard(first: number, at: Pick<Placed, 'top' | 'h'> | undefined, rows: number, way = 0) {
  if (!at || Math.max(at.top - first, first + rows - at.top - at.h) >= CARD_ROWS) return first
  const [down, up] = [at.top, at.top + at.h - rows]
  return way > 0 || (!way && down - first <= first - up) ? down : up
}

/**
 * F17: the first row in view on `rows` rows while nobody has scrolled: from the top, the graph went to each file as Claude touched it, and moved only for one that wasn't in view.
 * It is worked out from the order of the touches, so nothing is kept of what was drawn before. Another touch of a file in view changes nothing, wherever it was in that order.
 */
const following = (graph: Graph, { placed }: Boxes, rows: number) =>
  touchedFiles(graph).reduceRight((first, n) => { const at = placed.get(n.path); return at ? reaching(first, at, rows) : first }, 0)

/** A first row that leaves no row empty: from 0 to `last`. */
export const within = (first: number, last: number) => Math.min(Math.max(first, 0), last)

/** F17: how a graph that scrolls moves to show the file at `path`: from the first row the person scrolled to, or null while it follows, to another, with room for its card. Null for a graph that doesn't scroll and a file without a place in it. */
export function bringing(path: string, { graph, plan }: View, layout: Layout, columns: number, rows: number, most: number, known: Placings): ((first: number | null) => number) | null {
  const placing = placeHigh(plan, layout, columns, rows, most, known), at = graph.files[path] && placing.placed.get(path), last = placing.rows - rows
  return at && last > 0 ? first => within(besideCard(reaching(Math.min(first ?? following(plan, placing, rows), last), at, rows), at, rows), last) : null
}

export const nowOf = (g: Graph) => nowNode(g)?.path ?? null

/**
 * Where everything of `view` goes in a pane with `columns × rows` cells for it, and on how many rows, `most` at most (F17). F13: an earlier turn's graph is in the places of the live one, the `plan`, so that no box moves while the person steps through the turns.
 * Only `focus` reads what is `selected`: selecting a file moves no box and no line (F10-AC8).
 */
export function place({ graph, plan }: View, layout: Layout, columns: number, rows: number, most: number, selected: string | null, known: Placings): Places {
  const placing = placeHigh(plan, layout, columns, rows, most, known), { placed, frames } = inPlaces(placing, graph) // also at live: a placing kept from before has the files as they were then
  const focus = selected !== null && graph.files[selected] ? selected : nowOf(graph) // a selection that left the graph falls back to the now node
  return { placed, frames, rows: placing.rows, ...route(graph.edges, placed, frames, columns, placing.rows), focus, followed: placing.rows > rows ? following(plan, placing, rows) : 0, live: placing.placed }
}
