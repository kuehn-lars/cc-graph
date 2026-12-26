// Pure: where the files of a graph go that doesn't fit its pane, for a drawing that scrolls (F10): in as little height as reads well, and centred. The terminal, and a graph that fits, use `place.ts`.
// A folder is a grid of boxes of one width, so that the gaps between them line up and the import lines run straight through. The folders stand in shelves, those that import above those they import from.
import type { FileNode, Graph } from '../../types'
import { folderOf } from '../layout/seed'
import { isUnseenIn } from './blind'
import { boxColumns } from './box'
import { PAD, filesIn, layers, membersOf, titleOf, type Boxes, type Frame, type Group, type Member } from './place'
import { cols } from './width'

const BESIDE = 3 // columns between two boxes, and between two folders: where the lines run
const SIDE = 2 // columns between a frame and its boxes
const FOLDERS_APART = 2 // rows between two shelves
const ACROSS = 1 // the rows that an import from side to side is worth, instead of one from top to foot
const MAX_AIR = 2 // the most rows a shelf gets on top of that, where the pane has them

type Row = Member[]
type Choice = { rows: Row[]; w: number; h: number; box: number; isLow: boolean; gaps: number[] }

const isGhost = (m: Member) => m.node.state === 'ghost'

/**
 * The files of a folder in rows of at most `most`: a row for each layer of the imports inside it, those that were never opened apart from the others.
 * A folder of long chains would be a ribbon that way, so where that takes a third more rows than its files need, the smallest neighbours share a row.
 */
function rowsOf(members: Member[], most: number, asTags: boolean): Row[] {
  const rows: Row[] = []
  for (const m of members) {
    const last = rows.at(-1), first = last?.[0]
    if (last && first!.layer === m.layer && last.length < most && (asTags || isGhost(first!) === isGhost(m))) last.push(m)
    else rows.push([m])
  }
  const need = Math.ceil(members.length / most), enough = need + Math.max(1, Math.floor(need / 3))
  while (rows.length > enough) {
    let at = -1, least = most + 1
    for (let i = 1; i < rows.length; i++) if (rows[i - 1]!.length + rows[i]!.length < least) { at = i; least = rows[i - 1]!.length + rows[i]!.length }
    if (at < 0) return Array.from({ length: need }, (_, i) => members.slice(i * most, (i + 1) * most))
    rows.splice(at - 1, 2, [...rows[at - 1]!, ...rows[at]!])
  }
  return rows
}

/** The shapes a folder can have in `columns`, from the narrowest: each wider one is lower. `joined` holds each import as `from`, a zero and `to`. */
function choicesFor(folder: string, members: Member[], joined: Set<string>, columns: number, asTags: boolean): Choice[] {
  const inside = columns - 2 * SIDE, needs = members.map(m => (asTags ? { name: m.text.length + PAD + 1, both: m.text.length + PAD + 1 } : boxColumns(m.node)))
  const [least, most] = [Math.max(...needs.map(n => n.name)), Math.max(...needs.map(n => n.both))].map(n => Math.min(inside, n)) as [number, number]
  const title = Math.min(columns, cols(titleOf(folder, 24)) + 5), out: Choice[] = []
  for (let across = 1; across <= members.length && across * (least + BESIDE) - BESIDE <= inside; across++) {
    const box = Math.min(most, Math.floor((inside + BESIDE) / across) - BESIDE), rows = rowsOf(members, across, asTags), wide = Math.max(...rows.map(r => r.length))
    const height = (r: Row) => (asTags || r.every(isGhost) ? 1 : 3)
    // A row between two rows, where the lines run; in a folder of tags, which is short of height, rows that no line joins close up.
    const gaps = rows.map((r, i) => (i && (!asTags || rows[i - 1]!.some(a => r.some(b => joined.has(`${a.node.path}\0${b.node.path}`) || joined.has(`${b.node.path}\0${a.node.path}`)))) ? 1 : 0))
    const w = Math.max(title, wide * (box + BESIDE) - BESIDE + 2 * SIDE), h = rows.reduce((sum, r, i) => sum + height(r) + gaps[i]!, 2)
    if (!out.length || h < out.at(-1)!.h) out.push({ rows, w, h, box, isLow: box < most, gaps })
  }
  return out
}

type Shelf = { folders: string[]; shapes: Choice[]; h: number }

/** `folders` side by side in `columns`, each in the narrowest shape that is no higher than the lowest the shelf can be. Null where they are too wide for that. */
function shelfOf(folders: string[], choices: Map<string, Choice[]>, columns: number): Shelf | null {
  const all = folders.map(f => choices.get(f)!), room = columns - BESIDE * (folders.length - 1)
  if (all.reduce((sum, c) => sum + c[0]!.w, 0) > room) return null
  let best = all.map(c => c[0]!)
  for (;;) {
    const h = Math.max(...best.map(c => c.h)), lower = all.map((c, i) => (best[i]!.h < h ? best[i] : c.find(x => x.h < h)))
    if (lower.some(c => !c) || lower.reduce((sum, c) => sum + c!.w, 0) > room) return { folders, shapes: best, h }
    best = lower as Choice[]
  }
}

/** `folders`, in their order, on the shelves that take the fewest rows, with few of the imports `between` them from side to side; of equal ones, those whose folders are the most alike in height. */
function shelvesOf(folders: string[], choices: Map<string, Choice[]>, columns: number, between: [string, string][]): Shelf[] {
  const best: { cost: number; shelves: Shelf[] }[] = [{ cost: 0, shelves: [] }], place = new Map(folders.map((f, i) => [f, i])), joined = folders.map(() => new Map<number, number>())
  for (const [a, b] of between) {
    const [i, j] = [place.get(a)!, place.get(b)!].sort((x, y) => x - y) as [number, number]
    joined[i]!.set(j, (joined[i]!.get(j) ?? 0) + 1)
  }
  for (let end = 1; end <= folders.length; end++) {
    let least: { cost: number; shelves: Shelf[] } | null = null
    for (let start = end - 1, beside = 0; start >= 0; start--) {
      const shelf = shelfOf(folders.slice(start, end), choices, columns)
      if (!shelf) break
      for (const [other, n] of joined[start]!) if (other < end) beside += n * ACROSS
      const cost = best[start]!.cost + shelf.h + FOLDERS_APART + beside + shelf.shapes.reduce((sum, c) => sum + shelf.h - c.h, 0) / 10
      if (!least || cost < least.cost) least = { cost, shelves: [...best[start]!.shelves, shelf] }
    }
    best.push(least!)
  }
  return best.at(-1)!.shelves
}

/** The shelves of a graph: the folders by `depth`, the layers of the imports `between` them, and one without any such import where a shelf has room for it, else at the foot. */
function shelve(folders: string[], between: [string, string][], depth: Map<string, number>, choices: Map<string, Choice[]>, columns: number): Shelf[] {
  const linked = new Set(between.flat())
  const shelves = shelvesOf(folders.filter(f => linked.has(f)).sort((a, b) => depth.get(a)! - depth.get(b)!), choices, columns, between), rest: string[] = []
  for (const f of folders.filter(f => !linked.has(f))) {
    const at = shelves.findIndex(s => {
      const wider = shelfOf([...s.folders, f], choices, columns)
      return wider && wider.h <= s.h && Object.assign(s, wider)
    })
    if (at < 0) rest.push(f)
  }
  return [...shelves, ...shelvesOf(rest, choices, columns, [])]
}

/** The mean of the middles of what `path` is joined to, by `centre`; `own` where none has one yet. */
const pull = (path: string, near: Map<string, string[]>, centre: Map<string, number>, own: number) => {
  const all = (near.get(path) ?? []).flatMap(p => centre.get(p) ?? [])
  return all.length ? all.reduce((sum, x) => sum + x, 0) / all.length : own
}

/** Every folder in its place, centred across `columns`, and in each row the files in the order that lets the fewest lines cross. `air` is the rows between two shelves. */
function framesOf(shelves: Shelf[], links: [string, string][], columns: number, asTags: (folder: string) => boolean, air: number): Frame[] {
  const near = new Map<string, string[]>(), nearFolder = new Map<string, string[]>(), join = (to: Map<string, string[]>, a: string, b: string) => to.set(a, [...(to.get(a) ?? []), b])
  for (const [a, b] of links) { join(near, a, b); join(near, b, a); if (folderOf(a) !== folderOf(b)) { join(nearFolder, folderOf(a), folderOf(b)); join(nearFolder, folderOf(b), folderOf(a)) } }
  const frames: Frame[] = [], lines: { group: Group; frame: Frame; from: number; to: number }[] = [], middles = new Map<string, number>()
  let top = 0
  for (const { folders, shapes, h } of shelves) {
    const order = folders.map((f, i) => ({ f, shape: shapes[i]!, pull: pull(f, nearFolder, middles, columns / 2) })).sort((a, b) => a.pull - b.pull)
    let left = (columns - shapes.reduce((sum, s) => sum + s.w, 0) - BESIDE * (folders.length - 1)) >> 1
    for (const { f, shape } of order) {
      const g: Group = { folder: f, title: ` ${titleOf(f, shape.w - 5)} `, w: shape.w, h: shape.h, slots: [], members: [] }, frame = { g, left, top }
      let y = 1
      for (const [i, row] of shape.rows.entries()) {
        y += shape.gaps[i]!
        const tall = asTags(f) || row.every(isGhost) ? 1 : 3, from = g.slots.length
        let x = (shape.w - row.length * (shape.box + BESIDE) + BESIDE) >> 1
        for (const m of row) {
          const boxed = tall === 3 && !isGhost(m)
          g.slots.push({ left: x, top: boxed ? y : y + (tall >> 1), w: shape.box, h: boxed ? 3 : 1, boxed, isLow: shape.isLow })
          g.members.push(m)
          x += shape.box + BESIDE
        }
        lines.push({ group: g, frame, from, to: g.slots.length })
        y += tall
      }
      frames.push(frame)
      middles.set(f, left + shape.w / 2)
      left += shape.w + BESIDE
    }
    top += h + air
  }
  // The files of a row swap places until each is near what it is joined to, down the picture and up again.
  const centre = new Map<string, number>(), middle = ({ group, frame }: (typeof lines)[number], i: number) => frame.left + group.slots[i]!.left + group.slots[i]!.w / 2
  for (const line of lines) for (let i = line.from; i < line.to; i++) centre.set(line.group.members[i]!.node.path, middle(line, i))
  for (const pass of [lines, [...lines].reverse(), lines]) for (const line of pass) {
    if (line.to - line.from < 2) continue
    const { group, from, to } = line, row = Array.from({ length: to - from }, (_, i) => ({ m: group.members[from + i]!, slot: group.slots[from + i]! }))
    const lefts = row.map(r => r.slot.left)
    row.map(r => ({ ...r, x: pull(r.m.node.path, near, centre, centre.get(r.m.node.path)!) })).sort((a, b) => a.x - b.x).forEach(({ m, slot }, i) => {
      group.members[from + i] = m
      group.slots[from + i] = { ...slot, left: lefts[i]! }
      centre.set(m.node.path, middle(line, from + i))
    })
  }
  return frames
}

const heightOf = (frames: Frame[]) => Math.max(0, ...frames.map(f => f.top + f.g.h))

/** Every file as a tag in rows without frames, for a graph too big for anything else: the blind spots first, then the changed ones, and only what is past `most` rows left out. */
function bare(members: Member[], isUnseen: (file: FileNode) => boolean, columns: number, most: number): Boxes & { rows: number } {
  const w = Math.min(columns, Math.max(...members.map(m => m.text.length)) + PAD + 1), across = Math.max(1, Math.floor((columns + BESIDE) / (w + BESIDE)))
  const apart = Math.min(2, Math.max(1, Math.floor(most / Math.ceil(members.length / across)))), left = (columns - across * (w + BESIDE) + BESIDE) >> 1
  const rank = ({ node }: Member) => (isUnseen(node) ? 0 : node.change ? 1 : 2)
  const placed = new Map([...members].sort((a, b) => rank(a) - rank(b)).slice(0, across * Math.floor(most / apart)).map(({ node, text }, i) => {
    const top = Math.floor(i / across) * apart
    return [node.path, { node, text, left: left + (i % across) * (w + BESIDE), top, w, h: 1, boxed: false, frame: { top, bottom: top } }]
  }))
  return { placed, frames: [], rows: Math.ceil(placed.size / across) * apart }
}

/**
 * Every file of `graph` in a place, on at least `rows` rows and at most `most`. Each that was opened has a box while there is height for that; else folders become tags, those Claude touched longest ago first and those with a change last.
 */
export function placeTall(graph: Graph, columns: number, rows: number, most: number): Boxes & { rows: number } {
  const { links, byFolder, folders } = membersOf(graph, {}) // the positions of the layout pass decide nothing here
  for (const ms of byFolder.values()) ms.sort((a, b) => a.layer - b.layer || Number(isGhost(a)) - Number(isGhost(b)))
  const joined = new Set(links.map(([a, b]) => `${a}\0${b}`)), between = links.map(([a, b]) => [folderOf(a), folderOf(b)] as [string, string]).filter(([a, b]) => a !== b), depth = layers(folders, between)
  const shapes = (asTags: boolean) => new Map(folders.map(f => [f, choicesFor(f, byFolder.get(f)!, joined, columns, asTags)]))
  const boxes = shapes(false)
  let tags: typeof boxes | null = null
  const value = (f: string) => Math.max(...byFolder.get(f)!.map(m => m.node.touched + (m.node.change ? 1e9 : 0))), stale = [...folders].sort((a, b) => value(a) - value(b))
  /** The shelves with the `n` folders of least interest as tags; null where they are too high. */
  const tried = (n: number) => {
    const small = new Set(stale.slice(0, n)), shelves = shelve(folders, between, depth, n ? new Map(folders.map(f => [f, (small.has(f) ? tags ??= shapes(true) : boxes).get(f)!])) : boxes, columns)
    const height = shelves.reduce((sum, s) => sum + s.h + FOLDERS_APART, -FOLDERS_APART)
    return height <= most ? { small, shelves, height } : null
  }
  let found = tried(0)
  if (!found) {
    let lo = 0, hi = folders.length
    found = tried(hi)
    while (found && hi - lo > 1) {
      const mid = (lo + hi) >> 1, next = tried(mid)
      if (next) [hi, found] = [mid, next]
      else lo = mid
    }
  }
  if (!found) {
    const all = bare([...byFolder.values()].flat(), isUnseenIn(graph), columns, most)
    return { ...all, rows: Math.max(rows, all.rows) }
  }
  const { small, shelves, height } = found
  const air = FOLDERS_APART + Math.min(MAX_AIR, Math.max(0, Math.floor((rows - height) / Math.max(1, shelves.length))))
  const frames = framesOf(shelves, links, columns, f => small.has(f), air), high = Math.max(rows, heightOf(frames)), down = (high - heightOf(frames)) >> 1
  return { ...filesIn(frames.map(f => ({ ...f, top: f.top + down }))), rows: high }
}
