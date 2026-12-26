// Pure: the picture of the graph where the surface draws vectors (F10), and where everything in it goes. What lies over it and changes without it is in `over.ts`.
import type { Graph, Layout } from '../../types'
import { curves, type Curve } from '../layout/curves'
import type { View } from '../model/timeline'
import { plural } from '../parse/measure'
import { blindSpots, isUnseenIn } from './blind'
import { BOX_DEFS, fileSvg, insetOf, shapeOf, type Shape, type Told, type Words } from './box'
import { NO_FILES, WELCOME } from './cells'
import { panel, panelRect, title, titleRect } from './folder'
import { TONE } from './palette'
import { PAD, content, inPlaces, nowOf, placeBoxes, spotOf, type Boxes } from './place'
import type { PictureTarget } from './pointerPicture'
import { counts } from './summary'
import { esc, svg, text } from './svg'
import { placeTall } from './tall'
import { COLUMN_PX, ROW_PX } from './width'
import { WIRE_DEFS, wire, wireGroup, type WireInk } from './wire'

// The most pixels an `Svg` may be told to be wide or high.
const MAX_PX = 4096
/** The most characters the source of an `Svg` can have: with more, Claude Code refuses the whole pane. */
export const MAX_SOURCE = 131_072

/** Where everything goes in a picture of `columns × rows` cells, which is `width × height` pixels: the files, in cells and in pixels, the folders and the import lines. `layout` is the layout it depends on, null for none. */
export type Picture = Boxes & { shapes: Map<string, Shape>; lines: Curve[]; columns: number; rows: number; width: number; height: number; layout: string | null; drawn?: { of: string; drawing: Drawing } }
/** The pictures drawn before, by all that decides where things go in them. */
export type Pictures = Map<string, Picture>
const KEPT = 4

/** All that decides where a file, a folder or a line goes, and nothing else: a selection, a size or a read that changes none of it works out no line again. */
const placedBy = ({ graph, plan }: View) => [plan, ...(graph === plan ? [] : [graph])].map(g => [
  nowOf(g),
  Object.values(g.files).map(n => [n.path, n.state === 'ghost', n.change, n.added, n.removed]),
  g.edges.map(e => [e.from, e.to, e.kind, e.blind]),
])

/** Where the terminal has the files, if every one has its place there and each that was opened a box: null where that takes more than `rows`. */
function placeFitting(graph: Graph, layout: Layout, columns: number, rows: number): Boxes | null {
  const files = Object.values(graph.files), opened = files.filter(n => n.state !== 'ghost').length
  // Where the boxes alone take more cells than there are, there is nothing to try.
  if (files.reduce((sum, n) => sum + (n.state === 'ghost' ? 1 : 3) * (content(n).length + PAD), 0) > columns * rows) return null
  const boxes = placeBoxes(graph, layout, columns, rows, nowOf(graph), true), placed = [...(boxes?.placed.values() ?? [])]
  return placed.length === files.length && placed.filter(p => p.boxed).length === opened ? boxes : null
}

/** `scale`: how many times its own size it will be shown, which leaves it fewer pixels of the most there are. */
export function pictureOf(view: View, layout: Layout, bodyColumns: number, minRows: number, known: Pictures, scale = 1): Picture {
  const [mostColumns, most] = [COLUMN_PX, ROW_PX].map(px => Math.floor(MAX_PX / px / scale)) as [number, number]
  const { graph, plan } = view, columns = Math.min(bodyColumns, mostColumns), room = Math.min(minRows, most)
  const key = JSON.stringify([columns, room, most, placedBy(view)]), at = JSON.stringify(layout), before = known.get(key)
  if (before && (before.layout === null || before.layout === at)) return before
  const fitting = placeFitting(plan, layout, columns, room), { rows, ...all } = fitting ? { ...fitting, rows: room } : placeTall(plan, columns, room, most)
  const { placed, frames } = graph === plan ? all : inPlaces(all, graph) // F13: an earlier turn is drawn in the live graph's places
  const width = Math.floor(columns * COLUMN_PX), height = rows * ROW_PX, shapes = new Map([...placed].map(([path, p]) => [path, shapeOf(p)]))
  if (before && [...shapes].every(([path, { x, y }]) => before.shapes.get(path)!.x === x && before.shapes.get(path)!.y === y)) return Object.assign(before, { layout: at }) // the layout pass moved a point and no box
  const lines = curves(graph.edges, shapes, frames.map(titleRect), frames.map(panelRect), width, height)
  const picture = { placed, frames, shapes, lines, columns, rows, width, height, layout: fitting ? at : null }
  known.delete(key)
  if (known.size >= KEPT) known.delete(known.keys().next().value!)
  known.set(key, picture)
  return picture
}

/** F10: the files of a picture as the pointer layer over it hears them: their cells, the rows their box leaves free at the top and the foot, and what their label says. */
export const targetsOf = ({ placed }: Picture, graph: Graph): PictureTarget[] => [...placed].map(([path, p]) => {
  const { state, change, added, removed, mainLoop } = graph.files[path]!
  return { path, ...spotOf(p), inset: insetOf(p), facts: { state, change, added, removed, mainLoop } }
})

/** F08-R7: what an empty graph says, centred. */
function words(picture: Picture, lines: [string, number][]) {
  const top = (picture.height - lines.length * ROW_PX) / 2
  return lines.map(([line, tone], i) => (line ? text(picture.width / 2, top + i * ROW_PX + 14, 13, tone === TONE.claude.rgb ? 'claude' : tone === TONE.inactive.rgb ? 'faint' : 'ink', esc(line), ' text-anchor="middle"') : '')).join('')
}

/** The graph, the files it had no room for, what it left out of a file, for the picture over it to write that file in full, the files it has a box or tag for, and the lines it has, for the light to run along. */
export type Drawing = { source: string; missing: number; cut: Map<string, string>; shown: Set<string>; lines: Curve[] }

/** The graph as it is drawn at rest. Every redraw asks for it, and a big one takes long to write out: the last one is kept with the places it was drawn on. `most` is how many characters its source may have. */
export function graphSource(picture: Picture, view: View, most = MAX_SOURCE): Drawing {
  const of = JSON.stringify([most, view.earlier !== null, view.graph.files, view.graph.edges])
  if (picture.drawn?.of !== of) picture.drawn = { of, drawing: written(picture, view, most) }
  return picture.drawn.drawing
}

/**
 * The folders, the import lines, then the files. The file Claude is working on is in its orange, with its lines; the more of the others there are, the fainter they are. Nothing of it depends on what is selected.
 * F10: where the source would be too long, details leave one at a time until it fits, those of the file touched longest ago first: the names of files never opened, those files with their lines, then the names of unchanged files.
 * A changed file and a blind spot stay. Past what the ticket names, so that the source always fits: the other lines, the unchanged files, the folders, all but the name and change of what is left, the blind lines, then changed files, and last blind spots.
 */
function written(picture: Picture, { graph, earlier }: View, most: number): Drawing {
  const files = Object.values(graph.files)
  if (!files.length) return { source: svg(picture, '', words(picture, earlier ? NO_FILES : WELCOME)), missing: 0, cut: new Map(), shown: new Set(), lines: [] }
  const { placed, frames, lines } = picture, now = nowOf(graph)
  const told: Told = { now, nowWords: earlier ? 'last touched' : 'working on it', biggest: Math.max(1, ...files.map(n => n.tokens ?? 0)), blind: new Set(graph.edges.filter(e => e.blind).map(e => e.from)) }

  const full = new Map([...placed].map(([path, p]) => [path, fileSvg(graph.files[path]!, p, told)])), boxes = new Map(full), wires = new Map(lines.map(l => [l, wire(l)]))
  let folders = frames.map(panel), titles = frames.map(title)
  const document = () => {
    const isLit = (l: Curve) => l.from === now || l.to === now, inked = (ink: WireInk, width: number, opacity: number, has: (l: Curve) => boolean) => wireGroup(ink, width, opacity, [...wires].filter(([l]) => has(l)).map(([, markup]) => markup))
    return svg(picture, BOX_DEFS + WIRE_DEFS, folders.join('') + inked('wire', 1.4, calm(lines.length), l => !l.blind && !isLit(l)) + inked('red', 1.4, 0.9, l => l.blind) + inked('claude', 2, 1, l => !l.blind && isLit(l)) + titles.join('') + [...boxes.values()].join(''))
  }
  let length = document().length
  const lose = <K>(from: Map<K, string>, key: K, to = '') => {
    length += to.length - (from.get(key)?.length ?? 0)
    if (to) from.set(key, to)
    else from.delete(key)
  }
  const shorten = (path: string, how: Words) => lose(boxes, path, fileSvg(graph.files[path]!, placed.get(path)!, told, how))
  const remove = (path: string) => {
    lose(boxes, path)
    for (const l of lines) if (l.from === path || l.to === path) lose(wires, l)
  }
  function* losses() {
    const oldest = [...placed.keys()].sort((a, b) => graph.files[a]!.touched - graph.files[b]!.touched), isKept = (path: string) => !!graph.files[path]!.change || told.blind.has(path)
    const isUnseen = isUnseenIn(graph), kept = oldest.filter(isKept).sort((a, b) => Number(isUnseen(graph.files[a]!)) - Number(isUnseen(graph.files[b]!))), [ghosts, unchanged] = [true, false].map(isGhost => oldest.filter(p => !isKept(p) && (graph.files[p]!.state === 'ghost') === isGhost)) as [string[], string[]]
    for (const p of ghosts) yield shorten(p, 'none')
    for (const p of ghosts) yield remove(p)
    for (const p of unchanged) yield shorten(p, 'none')
    for (const l of lines) if (!l.blind) yield lose(wires, l)
    for (const p of unchanged) yield remove(p)
    length -= [...folders, ...titles].join('').length
    yield folders = titles = []
    for (const p of kept) yield shorten(p, 'brief')
    for (const l of lines) yield lose(wires, l)
    for (const p of kept) yield remove(p)
  }
  const steps = losses()
  while (length > most && !steps.next().done);
  return {
    source: document(),
    missing: files.length - boxes.size, // NFR-A3: files without a place are in the list, and the footer says how many
    cut: new Map([...full].filter(([path, markup]) => boxes.get(path) !== markup)), shown: new Set(boxes.keys()), lines: [...wires.keys()],
  }
}

/** How much of their ink the lines of a graph with `n` of them have, so that a busy graph is as quiet at rest as a small one. */
const calm = (n: number) => Math.min(1, Math.max(0.2, 1.1 - n / 150))

/** NFR-A4: `12 files: 7 read, 1 ghost; 2 created; 3 blind spots.`, zero counts left out. An empty graph says what it shows. */
export function altText(graph: Graph, showBlind: boolean, isEarlier: boolean): string {
  const files = Object.values(graph.files)
  if (!files.length) return (isEarlier ? NO_FILES : WELCOME).map(([line]) => line).filter(line => line.length > 1).join(' ')
  const blind = showBlind ? blindSpots(graph).length : 0
  const [states, changes] = counts(files)
  return `${plural(files.length, 'file')}: ${[states, changes, blind ? plural(blind, 'blind spot') : ''].filter(Boolean).join('; ')}.`
}
