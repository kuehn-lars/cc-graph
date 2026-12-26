// Pure: the two pictures of the graph where the surface draws vectors (F10): the SVG of the graph, the SVG that lies over it with what changes, and the summary in words.
// The files and the import lines are where `placeTall` puts them, in cells; a cell is `COLUMN_PX × ROW_PX` pixels of the picture.
import type { FileNode, Graph, Layout, NodeState } from '../../types'
import { fileName } from '../layout/seed'
import type { Line } from '../layout/route'
import type { View } from '../model/timeline'
import { plural } from '../parse/measure'
import { blindSpots } from './blind'
import { NO_FILES, WELCOME } from './cells'
import { STATE_WORD } from './legend'
import { count } from './meter'
import { BAND, motion, type Playing } from './motion'
import { TONE, changeParts, nowNode, solid } from './palette'
import { placeTall, spotOf, type Frame, type Placed, type Places } from './place'
import type { PictureTarget } from './pointerPicture'
import { counts } from './summary'
import { cols } from './width'

/** A column and a row of the pane in the desktop app, in CSS pixels (measured there, F10). */
export const COLUMN_PX = 8.8, ROW_PX = 20
// The most pixels an `Svg` may be told to be wide or high.
const MAX_PX = 4096
export const MAX_COLUMNS = Math.floor(MAX_PX / COLUMN_PX), MAX_ROWS = Math.floor(MAX_PX / ROW_PX)

/** Where everything goes in a picture of `columns × rows` cells, which is `width × height` pixels. */
export type Picture = Places & { columns: number; rows: number; width: number; height: number; drawn?: { of: string; drawing: Drawing } }
/** The places of the pictures drawn before, by all that they depend on. */
export type Pictures = Map<string, Picture>
const KEPT = 4

/** All that decides where a file, a folder or a line goes, and nothing else: a selection, a size or a read that changes none of it works out no line again. */
const placedBy = ({ graph, plan }: View) => [plan, ...(graph === plan ? [] : [graph])].map(g => [
  nowNode(g)?.path,
  Object.values(g.files).map(n => [n.path, n.state === 'ghost', n.change, n.added, n.removed]),
  g.edges.map(e => [e.from, e.to, e.kind, e.blind]),
])

export function pictureOf(view: View, layout: Layout, bodyColumns: number, rows: number, known: Pictures): Picture {
  const columns = Math.min(bodyColumns, MAX_COLUMNS)
  const key = JSON.stringify([columns, rows, placedBy(view), layout])
  let picture = known.get(key)
  if (!picture) {
    const places = placeTall(view, layout, columns, rows, MAX_ROWS)
    picture = { ...places, columns, width: Math.floor(columns * COLUMN_PX), height: places.rows * ROW_PX }
    if (known.size >= KEPT) known.delete(known.keys().next().value!)
    known.set(key, picture)
  }
  return picture
}

// The picked look: warm greys like the app's, one orange for what Claude works on, and few others that each mean one thing. Dark, and light where the viewer is.
const DARK = { ground: '#262624', panel: '#2d2d2b', edge: '#4b4b48', hair: '#3b3b38', ink: '#f5f4ee', soft: '#b8b5a9', faint: '#8a877c', wire: '#77746a', claude: '#e08a6b', context: '#a9b1f7', search: '#63bcae', amber: '#f0b429', green: '#63c77c', red: '#ff7a85', boxTop: '#41413e', boxLow: '#363634', nowTop: '#a55a40', nowLow: '#7d4230', flash: '#ffffff' }
const LIGHT: typeof DARK = { ground: '#faf9f5', panel: '#f3f1ea', edge: '#d8d4c7', hair: '#e6e2d6', ink: '#1f1e1b', soft: '#5f5c52', faint: '#6f6b60', wire: '#a19d90', claude: '#c4603d', context: '#4f5bd5', search: '#1d8577', amber: '#94600a', green: '#1f7436', red: '#c02c39', boxTop: '#ffffff', boxLow: '#fdfcf9', nowTop: '#fbe6dc', nowLow: '#f6d6c7', flash: '#e08a6b' }
const vars = (tones: typeof DARK) => Object.entries(tones).map(([k, v]) => `--${k}:${v}`).join(';')
const COLOURS = `svg{${vars(DARK)}}@media (prefers-color-scheme:light){svg{${vars(LIGHT)}}}`
/** The picture's colour for the theme key a change is told in. */
const VAR: Record<string, string> = { [TONE.edited.key]: 'amber', [TONE.created.key]: 'green', [TONE.blind.key]: 'red', [TONE.inactive.key]: 'soft', [TONE.text.key]: 'soft', [TONE.claude.key]: 'claude' }

const n1 = (v: number) => String(Math.round(v * 10) / 10)
/** A text as it stands in markup: what XML reads as markup is escaped, and what it refuses altogether (most control characters, half a surrogate pair) is shown as "�". */
const esc = (s: string) => s.replace(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '�').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ponytail: the width of a text in the app's font by classes of letters, as nothing can measure it; too wide rather than too narrow.
const textWidth = (s: string, size: number, isBold = false) =>
  [...s].reduce((w, c) => w + (/[ilj.,:;'|!]/.test(c) ? 0.27 : /[frt()\-/ ]/.test(c) ? 0.36 : /[mwMW@]/.test(c) ? 0.86 : cols(c) > 1 ? 1.2 : /[A-Z≈+−]/.test(c) ? 0.67 : 0.56), 0) * size * (isBold ? 1.05 : 1)
/** `s` in at most `room` pixels, its end cut off and closed by "…". */
function cut(s: string, size: number, room: number, isBold = false) {
  if (textWidth(s, size, isBold) <= room) return s
  const chars = [...s]
  while (chars.length > 1 && textWidth(`${chars.join('')}…`, size, isBold) > room) chars.pop()
  return `${chars.join('')}…`
}

const text = (x: number, y: number, size: number, ink: string, words: string, more = '') => `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" fill="var(--${ink})"${more}>${words}</text>`
const rect = (x: number, y: number, w: number, h: number, rx: number, more: string) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="${n1(rx)}" ${more}/>`

/** The sign of a state, told by its shape and not by its colour (NFR-A1), around `x, y`; `ink` in place of its colour. */
function sign(state: NodeState, x: number, y: number, ink?: string) {
  const at = `cx="${n1(x)}" cy="${n1(y)}"`, context = `var(--${ink ?? 'context'})`
  switch (state) {
    case 'read': return `<circle ${at} r="5" fill="${context}"/>`
    case 'partial': return `<circle ${at} r="4.3" fill="none" stroke="${context}" stroke-width="1.5"/><path d="M${n1(x)} ${n1(y - 5)}a5 5 0 0 0 0 10z" fill="${context}"/>`
    case 'search': return `<circle ${at} r="4.5" fill="none" stroke="var(--${ink ?? 'search'})" stroke-width="2" stroke-dasharray="0.1 4" stroke-linecap="round"/>`
    case 'compacted': return `<circle ${at} r="4.3" fill="none" stroke="var(--faint)" stroke-width="1.5"/>`
    case 'unread': return `<circle ${at} r="5" fill="none" stroke="var(--red)" stroke-width="1.4"/><path d="M${n1(x)} ${n1(y - 2.5)}v3M${n1(x)} ${n1(y + 2.4)}v.1" stroke="var(--red)" stroke-width="1.7" stroke-linecap="round"/>`
    default: return [-4, 0, 4].map(dx => `<circle cx="${n1(x + dx)}" cy="${n1(y)}" r="1.25" fill="var(--faint)"/>`).join('')
  }
}

type Box = ReturnType<typeof boxOf>

/** The pixels a file takes: a box is a little lower than its rows, for room between it and what is above and below. */
function boxOf({ left, top, w, h, boxed }: Placed) {
  const inset = boxed ? 5 : 1
  return { x: left * COLUMN_PX, y: top * ROW_PX + inset, w: w * COLUMN_PX, h: h * ROW_PX - 2 * inset, rx: boxed ? 10 : 9, top: top * ROW_PX, bottom: (top + h) * ROW_PX, inset }
}

/** F10: the files of a picture as the pointer layer over it hears them: their cells, the rows their box leaves free at the top and the foot, and what their label says. */
export const targetsOf = ({ placed }: Picture, graph: Graph): PictureTarget[] => [...placed].map(([path, p]) => {
  const { state, change, added, removed, mainLoop } = graph.files[path]!
  return { path, ...spotOf(p), inset: boxOf(p).inset / ROW_PX, facts: { state, change, added, removed, mainLoop } }
})

function folder({ g, left, top }: Frame) {
  const x = left * COLUMN_PX + 3, w = g.w * COLUMN_PX - 6, y = top * ROW_PX
  const title = g.title.trim(), at = title.lastIndexOf('/', title.length - 2) + 1, own = title.slice(at)
  return rect(x, y + 3, w, g.h * ROW_PX - 6, 13, 'fill="var(--panel)" stroke="var(--hair)"')
    + text(x + 11, y + 16, 11, 'faint', `${esc(cut(title.slice(0, at), 11, w - 22 - textWidth(own, 11, true)))}<tspan fill="var(--soft)" font-weight="600">${esc(cut(own, 11, w - 22, true))}</tspan>`)
}

type Point = [x: number, y: number]
const BEND = 14, HEAD = 7

const CLEAR = 7 // the pixels between a line and a box it goes around
const STACK = 40 // boxes nearer to each other than this are gone around in one

/**
 * The line with a way round each box it would run down through. In the terminal such a box hides the line; in a picture it would read as two imports, to the box and from it.
 * `placeTall` runs the lines and can't always go around: between the files of one column there is nowhere else in their frame.
 */
function around(points: Point[], boxes: Box[]): Point[] {
  return points.flatMap((from, i) => {
    const to = points[i + 1]
    if (!to || from[0] !== to[0]) return [from]
    const [x, y] = from, top = Math.min(y, to[1]), bottom = Math.max(y, to[1])
    const stacks: { x: number; y: number; right: number; bottom: number }[] = []
    for (const b of boxes) { // top to bottom
      if (x <= b.x || x >= b.x + b.w || bottom <= b.y + 1 || top >= b.y + b.h - 1) continue
      const last = stacks.at(-1)
      if (last && b.y - last.bottom < STACK) Object.assign(last, { x: Math.min(last.x, b.x), right: Math.max(last.right, b.x + b.w), bottom: Math.max(last.bottom, b.y + b.h) })
      else stacks.push({ x: b.x, y: b.y, right: b.x + b.w, bottom: b.y + b.h })
    }
    const isDown = to[1] > y
    return [from, ...(isDown ? stacks : stacks.reverse()).flatMap((s): Point[] => {
      const side = x - s.x < s.right - x ? s.x - CLEAR : s.right + CLEAR
      const [enter, leave] = isDown ? [s.y - CLEAR, s.bottom + CLEAR] : [s.bottom + CLEAR, s.y - CLEAR]
      return [[x, enter], [side, enter], [side, leave], [x, leave]]
    })]
  })
}

/** The points of a line in pixels: from the edge of the box it leaves, through the middles of the cells it turns in, to the edge of the box it goes into. */
function pointsOf({ from, to, path }: Line, placed: Places['placed'], boxes: Box[]): Point[] {
  const edge = (id: string, [x, y]: [number, number]): Point => {
    const p = placed.get(id)!, box = boxOf(p)
    return [(x + 0.5) * COLUMN_PX, y < p.top ? box.top + box.inset : box.bottom - box.inset]
  }
  const all = around([edge(from, path[0]!), ...path.map(([x, y]) => [(x + 0.5) * COLUMN_PX, (y + 0.5) * ROW_PX] as Point), edge(to, path.at(-1)!)], boxes)
  return all.filter((p, i) => {
    const a = all[i - 1], b = all[i + 1]
    return !a || !b || !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]))
  })
}

/** The pixels of every file, top to bottom, for the lines to go around. */
const boxesOf = (placed: Places['placed']): Box[] => [...placed.values()].map(boxOf).sort((a, b) => a.y - b.y)

/** The way of a line, with round bends, and the head at the end that is imported, pointing into its box. */
function wayOf(line: Line, placed: Places['placed'], boxes: Box[]) {
  const points = pointsOf(line, placed, boxes), [tx, ty] = points.at(-1)!, way = Math.sign(ty - points.at(-2)![1])
  points[points.length - 1] = [tx, ty - way * (HEAD - 1)]
  const toward = ([ax, ay]: Point, [bx, by]: Point, far: number): Point => {
    const length = Math.hypot(bx - ax, by - ay) || 1
    return [ax + ((bx - ax) / length) * far, ay + ((by - ay) / length) * far]
  }
  const bends = points.slice(1, -1).map((p, i) => {
    const a = points[i]!, b = points[i + 2]!, r = Math.min(BEND, Math.hypot(p[0] - a[0], p[1] - a[1]) / 2, Math.hypot(b[0] - p[0], b[1] - p[1]) / 2)
    const [inX, inY] = toward(p, a, r), [outX, outY] = toward(p, b, r)
    return `L${n1(inX)} ${n1(inY)}Q${n1(p[0])} ${n1(p[1])} ${n1(outX)} ${n1(outY)}`
  })
  const [x, y] = points[0]!, [ex, ey] = points.at(-1)!
  return { d: `M${n1(x)} ${n1(y)}${bends.join('')}L${n1(ex)} ${n1(ey)}`, head: `M${n1(tx - 4)} ${n1(ty - way * HEAD)}L${n1(tx)} ${n1(ty)}L${n1(tx + 4)} ${n1(ty - way * HEAD)}z` }
}

function wire(line: Line, placed: Places['placed'], boxes: Box[], ink: string, width: number) {
  const { d, head } = wayOf(line, placed, boxes)
  return `<path d="${d}" fill="none" stroke="var(--${ink})" stroke-width="${width}" stroke-linecap="round"${line.blind ? ' stroke-dasharray="5 4"' : ''}/>`
    + `<path d="${head}" fill="var(--${ink})"/>`
}

/** The change in the words the terminal's box has, each in its colour, and how wide they are. */
function change(n: FileNode, size: number) {
  const parts = changeParts(n)
  return { words: parts.map(([t, tone]) => `<tspan fill="var(--${VAR[tone.key]})">${esc(t)}</tspan>`).join(''), width: textWidth(parts.map(([t]) => t).join(''), size, true), ink: n.change === 'edited' ? 'amber' : parts[0] ? VAR[parts[0][1].key]! : 'soft' }
}

/** How much of a file is written: all of it, only what a changed file or a blind spot can't be without, or no words at all. */
type Words = 'all' | 'brief' | 'none'
type Told = { now: string | null; nowWords: string; isBlind: boolean; biggest: number; words?: Words }
// The most pixels a name takes where the picture is short of characters, so that no name can cost it a file.
const BRIEF_PX = 260

/** A tag, one row: a file never opened, dashed, red where it imports a changed file; or an opened one of a graph too big for boxes. */
function tag(n: FileNode, p: Placed, { now, isBlind, words = 'all' }: Told) {
  const { x, y, w, h, rx } = boxOf(p), then = change(n, 11), room = w - 34 - (n.change ? then.width + 8 : 0)
  const name = cut(fileName(n.path), 11.5, words === 'brief' ? Math.min(room, BRIEF_PX) : room), badge = n.change ? `<tspan dx="8" font-size="11" font-weight="600">${then.words}</tspan>` : '', isNow = n.path === now, isSolid = solid(n.state)
  const ink = isBlind ? 'red' : isNow || isSolid ? 'ink' : 'faint'
  return rect(x, y, w, h, rx, `fill="${isNow ? 'url(#now)' : isSolid ? 'url(#box)' : 'var(--panel)'}" stroke="var(--${isNow ? 'claude' : isBlind ? 'red' : 'edge'})"${isSolid ? '' : ' stroke-dasharray="3 3"'}`)
    + sign(n.state, x + 13, y + h / 2, isNow ? 'ink' : undefined)
    + (words === 'none' ? '' : text(x + 24, y + h / 2 + 4, 11.5, ink, esc(name) + badge))
}

/** An opened file: filled where it is in context, a dashed outline where not, its state's sign, its name, its change on a chip, a line of words and its size as a bar. */
function box(n: FileNode, p: Placed, { now, nowWords, biggest, words = 'all' }: Told) {
  const { x, y, w, h, rx } = boxOf(p), isNow = n.path === now, isSolid = solid(n.state), then = change(n, 10.5)
  const fill = isNow ? 'url(#now)' : isSolid ? 'url(#box)' : 'var(--ground)'
  const stroke = isNow ? 'claude' : n.change ? then.ink : n.state === 'search' ? 'search' : isSolid ? 'edge' : 'faint'
  const dashes = !isSolid ? ' stroke-dasharray="4 4"' : n.state === 'search' ? ' stroke-dasharray="0.1 4" stroke-linecap="round"' : ''
  const out = [rect(x, y, w, h, rx, `fill="${fill}"${n.state === 'partial' && !isNow ? ' fill-opacity=".55"' : ''} stroke="var(--${stroke})" stroke-width="${isNow || n.state === 'search' ? 1.8 : 1}"${dashes}`)]
  // F15: only subagents have it.
  if (!n.mainLoop && n.agents.length) out.unshift(rect(x - 3.5, y - 3.5, w + 7, h + 7, rx + 3, 'fill="none" stroke="var(--search)" stroke-width="1.6" stroke-dasharray="1 4" stroke-linecap="round"'))
  const chip = n.change ? then.width + 12 : 0, ink = isNow || isSolid ? 'ink' : 'soft'
  out.push(sign(n.state, x + 15, y + 17, isNow ? 'ink' : undefined))
  const room = w - 34 - (chip && chip + 4)
  if (words !== 'none') out.push(text(x + 26, y + 21, 13, ink, esc(cut(fileName(n.path), 13, words === 'brief' ? Math.min(room, BRIEF_PX) : room, true)), ` font-weight="600"${n.change === 'deleted' ? ' text-decoration="line-through"' : ''}`))
  if (chip) out.push(rect(x + w - 7 - chip, y + 8, chip, 17, 6, `fill="var(--${then.ink})" fill-opacity=".16"`) + text(x + w - 7 - chip / 2, y + 20, 10.5, then.ink, then.words, ' text-anchor="middle" font-weight="600"'))
  const word = isNow ? nowWords : STATE_WORD[n.state], line = n.tokens === null ? word : `${word} · ≈${count(n.tokens)}`
  if (words === 'all') out.push(text(x + 26, y + 36, 10.5, isNow ? 'ink' : 'faint', esc(cut(textWidth(line, 10.5) <= w - 32 ? line : word, 10.5, w - 32))))
  if (words !== 'brief' && n.tokens !== null) {
    const track = w - 20
    out.push(rect(x + 10, y + h - 7, track, 3, 1.5, 'fill="var(--ink)" fill-opacity=".1"')
      + rect(x + 10, y + h - 7, Math.max(6, track * Math.sqrt(n.tokens / biggest)), 3, 1.5, `fill="var(--${isNow ? 'ink' : n.state === 'search' ? 'search' : isSolid ? 'context' : 'faint'})"`))
  }
  return out.join('')
}

const DEFS = `<linearGradient id="box" x2="0" y2="1"><stop stop-color="var(--boxTop)"/><stop offset="1" stop-color="var(--boxLow)"/></linearGradient><linearGradient id="now" x2="0" y2="1"><stop stop-color="var(--nowTop)"/><stop offset="1" stop-color="var(--nowLow)"/></linearGradient>`
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif`

/** The whole document, of the picture's own pixels: the app takes no height from the markup, so the `Svg` is told the same numbers. */
const svg = ({ width, height }: Picture, defs: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${FONT}"><style>${COLOURS}</style><defs>${defs}</defs>${body}</svg>`

/** F08-R7: what an empty graph says, centred. */
function words(picture: Picture, lines: [string, number][]) {
  const top = (picture.height - lines.length * ROW_PX) / 2
  return lines.map(([line, tone], i) => (line ? text(picture.width / 2, top + i * ROW_PX + 14, 13, tone === TONE.claude.rgb ? 'claude' : tone === TONE.inactive.rgb ? 'faint' : 'ink', esc(line), ' text-anchor="middle"') : '')).join('')
}

// The most characters the source of an `Svg` can have: with more, Claude Code refuses the whole pane.
const MAX_SOURCE = 131_072

/** The graph, the files it had no room for, what it left out of a file, for the picture over it to write that file in full, the files it has a box or tag for, and the lines it has, for the light to run along. */
export type Drawing = { source: string; missing: number; cut: Map<string, string>; shown: Set<string>; lines: Line[] }

/**
 * The graph: the folders, the import lines under the files, then the files. The file Claude is working on is in its orange, with its lines. Nothing of it depends on what is selected.
 * F10: where the source would be too long, details leave one at a time until it fits, those of the file touched longest ago first: the names of files never opened, those files with their lines, then the names of unchanged files.
 * A changed file and a blind spot stay. Past what the ticket names, so that the source always fits: the other lines, the unchanged files, the folders, all but the name and change of what is left, and last the blind lines.
 */
export function graphSource(picture: Picture, view: View): Drawing {
  // Every redraw asks for it, and a big graph takes long to write out: the last one is kept with the places it was drawn on.
  const of = JSON.stringify([view.earlier !== null, view.graph.files, view.graph.edges])
  if (picture.drawn?.of !== of) picture.drawn = { of, drawing: written(picture, view) }
  return picture.drawn.drawing
}

function written(picture: Picture, { graph, earlier }: View): Drawing {
  const files = Object.values(graph.files), none = new Map<string, string>()
  if (!files.length) return { source: svg(picture, '', words(picture, earlier ? NO_FILES : WELCOME)), missing: 0, cut: none, shown: new Set(), lines: [] }
  const { placed, frames, lines, focus: now } = picture
  const told = { now, nowWords: earlier ? 'last touched' : 'working on it', biggest: Math.max(1, ...files.map(n => n.tokens ?? 0)) }
  const isLit = (l: Line) => l.from === now || l.to === now, inWay = boxesOf(placed)
  const blind = new Set(graph.edges.filter(e => e.blind).map(e => e.from))
  const draw = (path: string, words: Words) => {
    const p = placed.get(path)!
    return (p.boxed ? box : tag)(graph.files[path]!, p, { ...told, isBlind: blind.has(path), words })
  }
  const wires = [...lines].sort((a, b) => Number(isLit(a)) - Number(isLit(b)) || Number(a.blind) - Number(b.blind))
    .map(line => ({ line, markup: wire(line, placed, inWay, line.blind ? 'red' : isLit(line) ? 'claude' : 'wire', isLit(line) ? 2 : 1.4) }))
  const boxes = new Map([...placed.keys()].map(path => [path, draw(path, 'all')]))
  const folders = frames.map(folder)

  let length = svg(picture, DEFS, '').length + [...folders, ...wires.map(w => w.markup), ...boxes.values()].reduce((sum, m) => sum + m.length, 0)
  const cut = new Map<string, string>()
  let gone = 0
  const rewrite = (path: string, words: Words) => {
    const before = boxes.get(path)!, after = draw(path, words)
    cut.set(path, cut.get(path) ?? before)
    boxes.set(path, after)
    length += after.length - before.length
  }
  const drop = (i: number) => {
    length -= wires[i]!.markup.length
    wires[i]!.markup = ''
  }
  const remove = (path: string) => {
    cut.set(path, cut.get(path) ?? boxes.get(path)!)
    length -= boxes.get(path)!.length
    boxes.delete(path)
    gone++
    wires.forEach((w, i) => { if (w.markup && (w.line.from === path || w.line.to === path)) drop(i) })
  }
  const oldest = [...placed.keys()].sort((a, b) => graph.files[a]!.touched - graph.files[b]!.touched)
  const isKept = (path: string) => !!graph.files[path]!.change || blind.has(path)
  const ghosts = oldest.filter(p => !isKept(p) && graph.files[p]!.state === 'ghost')
  const unchanged = oldest.filter(p => !isKept(p) && graph.files[p]!.state !== 'ghost')
  const lineSteps = (isBlind: boolean) => wires.map((w, i) => () => { if (w.markup && w.line.blind === isBlind) drop(i) })
  const stages: (() => void)[][] = [
    ghosts.map(p => () => rewrite(p, 'none')),
    ghosts.map(p => () => remove(p)),
    unchanged.map(p => () => rewrite(p, 'none')),
    lineSteps(false),
    unchanged.map(p => () => remove(p)),
    folders.map((markup, i) => () => { length -= markup.length; folders[i] = '' }),
    oldest.filter(isKept).map(p => () => rewrite(p, 'brief')),
    lineSteps(true),
  ]
  for (const stage of stages) for (const step of stage) if (length > MAX_SOURCE) step()

  const body = folders.join('') + wires.map(w => w.markup).join('') + [...boxes.values()].join('')
  // NFR-A3: files without a place are in the list, and the footer says how many.
  return { source: svg(picture, DEFS, body), missing: files.length - placed.size + gone, cut, shown: new Set(boxes.keys()), lines: wires.filter(w => w.markup).map(w => w.line) }
}

/**
 * What lies over the graph and changes without it: the lines of the selected file and of the one under the pointer, lit, the halo of the selected one, and what plays once. The lines run under the files, as in the graph.
 * `full` is the selected file with all its words, where the graph has not the room for that. Its own source has the same limit: of the lines of a file with very many, the blind ones come first.
 * What plays takes only the room that leaves: all of it, or without the light along the lines, or nothing. The light runs along the `drawn` lines, those the graph has.
 */
export function overSource(picture: Picture, selected: string | null, full = '', playing: Playing = new Map(), drawn: Line[] = [], hovered: string | null = null): string {
  const { placed, lines, width, height } = picture, inWay = boxesOf(placed)
  const p = selected === null ? undefined : placed.get(selected), at = p && boxOf(p)
  const mask = `<mask id="under" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/>${inWay.map(b => rect(b.x, b.y, b.w, b.h, b.rx, 'fill="#000"')).join('')}</mask>`
  const glow = `<filter id="soft" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="4"/></filter>`
  const ends = lines.filter(l => [l.from, l.to].some(end => (at && end === selected) || end === hovered))
  const whole = (lit: string, plays = motion(width, height, [], null)) => {
    let beneath = lit + plays.under, halo = '', defs = ''
    if (at) {
      const { x, y, w, h, rx } = at
      defs = glow + (full && DEFS)
      beneath = lit + rect(x - 5, y - 5, w + 10, h + 10, rx + 5, 'fill="none" stroke="var(--claude)" stroke-width="6" stroke-opacity=".55" filter="url(#soft)"') + plays.under
      halo = full + rect(x - 4, y - 4, w + 8, h + 8, rx + 4, 'fill="none" stroke="var(--claude)" stroke-width="2"')
    }
    return svg(picture, (beneath && mask) + defs + plays.defs, (beneath && `<g mask="url(#under)">${beneath}</g>`) + halo + plays.over)
  }
  let lit = '', room = MAX_SOURCE - whole('').length
  for (const l of ends.sort((a, b) => Number(b.blind) - Number(a.blind))) {
    const markup = wire(l, placed, inWay, l.blind ? 'red' : 'claude', 2.4)
    if (markup.length <= room) { lit += markup; room -= markup.length }
  }
  const touched = [...playing].flatMap(([path, age]) => {
    const file = placed.get(path)
    return file ? [{ box: boxOf(file), age, ways: drawn.filter(l => l.from === path).map(l => wayOf(l, placed, inWay).d) }] : []
  })
  const band = playing.get(BAND) ?? null
  for (const files of [touched, touched.map(f => ({ ...f, ways: [] }))]) {
    const out = whole(lit, motion(width, height, files, band))
    if (out.length <= MAX_SOURCE) return out
  }
  return whole(lit)
}

/** NFR-A4: `12 files: 7 read, 1 ghost; 2 created; 3 blind spots.`, zero counts left out. An empty graph says what it shows. */
export function altText(graph: Graph, showBlind: boolean, isEarlier: boolean): string {
  const files = Object.values(graph.files)
  if (!files.length) return (isEarlier ? NO_FILES : WELCOME).map(([line]) => line).filter(line => line.length > 1).join(' ')
  const blind = showBlind ? blindSpots(graph).length : 0
  const [states, changes] = counts(files)
  return `${plural(files.length, 'file')}: ${[states, changes, blind ? plural(blind, 'blind spot') : ''].filter(Boolean).join('; ')}.`
}
