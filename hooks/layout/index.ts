// Pure: F09-R4, R13. (previous positions, graph) -> positions. A small force layout: nodes repel, import edges pull to REST apart and settle importers FLOW above, a node is drawn to its folder's seed point.
import type { Graph, Layout, Point } from '../../types'
import { CANVAS, folderOf, seedPoint, startPoint } from './seed'

const ITERATIONS = 120 // F09-R4 allows 200; past 120 the picture gains nothing and a pass takes longer (F09-AC3)
const MAX_MOVE = 2 // F09-R4: units a node may move in one pass
const REPEL = 40
const SPRING = 0.02
const REST = 14 // F09-R13: units an import edge pulls its ends to
const FLOW = 10 // F09-R13: units an importer sits above the file it imports
const BELOW = 8 // F09-R13: where a new node starts relative to its placed neighbour
const PULL = 0.01
const STEP = 0.05

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** F09-R13: a new node starts below its most recently touched placed importer, else above the most recently touched placed file it imports, else at its folder's seed point (offset by a hash of its path). */
function startOf(path: string, previous: Layout, graph: Graph): Point {
  const offset = startPoint(path)
  const newest = (paths: string[]) => paths.filter(p => previous[p]).sort((a, b) => (graph.files[b]?.touched ?? 0) - (graph.files[a]?.touched ?? 0) || (a < b ? -1 : 1))[0]
  const by = (p: string | undefined, dy: number) => p && { x: clamp(previous[p]!.x + offset.x - seedPoint(folderOf(path)).x, 0, CANVAS.width), y: clamp(previous[p]!.y + dy, 0, CANVAS.height) }
  const imports = graph.edges.filter(e => e.kind === 'import')
  return by(newest(imports.filter(e => e.to === path).map(e => e.from)), BELOW) || by(newest(imports.filter(e => e.from === path).map(e => e.to)), -BELOW) || offset
}

export function layout(previous: Layout, graph: Graph): Layout {
  const paths = Object.keys(graph.files).sort() // sorted, so the order of insertion never changes the result
  const start = paths.map(p => previous[p] ?? startOf(p, previous, graph))
  const home = paths.map(p => seedPoint(folderOf(p)))
  const index = new Map(paths.map((p, i) => [p, i]))
  const links = graph.edges.flatMap(e => {
    const a = index.get(e.from), b = index.get(e.to)
    return a === undefined || b === undefined || e.kind !== 'import' ? [] : [[a, b] as const]
  })
  const n = paths.length
  const linked = paths.map(() => new Array<boolean>(n).fill(false))
  for (const [a, b] of links) linked[a]![b] = linked[b]![a] = true
  // Positions x, y and forces fx, fy as flat arrays, read into locals: in Claude Code a third faster than objects (F09-AC3).
  const x = start.map(p => p.x), y = start.map(p => p.y)
  const fx = new Array<number>(n).fill(0), fy = new Array<number>(n).fill(0)
  for (let it = 0; it < ITERATIONS; it++) {
    for (let i = 0; i < n; i++) {
      fx[i] = (home[i]!.x - x[i]!) * PULL
      fy[i] = (home[i]!.y - y[i]!) * PULL
    }
    for (let i = 0; i < n; i++) {
      const xi = x[i]!, yi = y[i]!, skip = linked[i]!
      let fxi = fx[i]!, fyi = fy[i]!
      for (let j = i + 1; j < n; j++) {
        if (skip[j]) continue // F09-R13: the spring alone sets an import edge's length
        const dx = xi - x[j]!, dy = yi - y[j]!
        const d2 = dx * dx + dy * dy
        const f = d2 > 1 ? REPEL / d2 : REPEL
        const px = dx * f, py = dy * f
        fxi += px; fyi += py
        fx[j]! -= px; fy[j]! -= py
      }
      fx[i] = fxi; fy[i] = fyi
    }
    for (const [a, b] of links) {
      const dx = x[b]! - x[a]!, dy = y[b]! - y[a]!
      const d = Math.max(Math.hypot(dx, dy), 0.01)
      const f = (d - REST) * SPRING / d
      const px = dx * f, py = dy * f
      fx[a]! += px; fy[a]! += py
      fx[b]! -= px; fy[b]! -= py
    }
    for (let i = 0; i < n; i++) {
      x[i] = clamp(x[i]! + fx[i]! * STEP, 0, CANVAS.width)
      y[i] = clamp(y[i]! + fy[i]! * STEP, 0, CANVAS.height)
    }
    // F09-R13: an importer less than FLOW above what it imports is pushed apart vertically, half the shortfall each.
    for (const [a, b] of links) {
      const shortfall = FLOW - (y[b]! - y[a]!)
      if (shortfall <= 0) continue
      y[a] = clamp(y[a]! - shortfall / 2, 0, CANVAS.height)
      y[b] = clamp(y[b]! + shortfall / 2, 0, CANVAS.height)
    }
  }
  // F09-R4: however far the forces pushed, no node with an earlier position ends more than MAX_MOVE from it; R13: a new node moves freely.
  return Object.fromEntries(paths.map((path, i) => {
    if (!previous[path]) return [path, { x: x[i]!, y: y[i]! }]
    const dx = x[i]! - start[i]!.x, dy = y[i]! - start[i]!.y
    const d = Math.hypot(dx, dy)
    const k = d > MAX_MOVE ? MAX_MOVE / d : 1
    return [path, { x: start[i]!.x + dx * k, y: start[i]!.y + dy * k }]
  }))
}

export const edgeKey = (e: Graph['edges'][number]) => `${e.from}\0${e.to}\0${e.kind}`

/** F09-R4: whether nodes or edges were added or removed between two graphs (a changed node alone is not). */
export function reshaped(a: Graph, b: Graph): boolean {
  const ka = Object.keys(a.files), kb = Object.keys(b.files)
  return ka.length !== kb.length || ka.some(k => !(k in b.files)) || a.edges.length !== b.edges.length || a.edges.some((e, i) => edgeKey(e) !== edgeKey(b.edges[i]!))
}
