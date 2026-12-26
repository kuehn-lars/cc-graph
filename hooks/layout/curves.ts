// Pure: the import lines of a drawing in pixels (F10): soft curves that go round the boxes, each with its own start, end and lane, so that every line can be followed by eye. The terminal's lines, in cells, are in `route.ts`.
//
// The picture is cut into strips at the top and the foot of everything in the way, so in a strip the gaps between the boxes are the same from top to foot. A line is a walk down through gaps that touch.
import type { Edge } from '../../types'

export type Rect = { x: number; y: number; w: number; h: number }
/** An import line: its curve as a path, from the box of the importer to `HEAD` pixels before the box of the imported file, where its head begins. */
export type Curve = { from: string; to: string; blind: boolean; d: string }

type Gap = { left: number; right: number; many: number }
type Strip = { top: number; foot: number; gaps: Gap[] }
/** A line's end on a side of a box. `aim` is where the line goes from there, along that side; the ends get their places by it, and with them their `rank` there, from 0 to 1. */
type End = { aim: number; at: number; rank: number }
/** The path of a line, once its ends have their places. */
type Draw = () => string

const CLEAR = 4 // between a line and a box it passes
const LANE = 6, CLOSE = 4 // between two lines side by side, and in a graph with `MANY` lines, where bundles leave more of the picture empty
const MANY = 80
const BEND = 30 // what a turn costs, in pixels of a longer way
const FLAT = 0.8 // what a turn costs for each pixel it is wider than soft
const CROWD = 9, FULL = 5 // what each line that is already in a narrow gap costs, and from how many on it costs far more
const ASIDE = 64 // how far to a side a line looks for a lane
const NARROW = 60 // a gap wider than this never gets crowded
const SPREAD = 0.4 // how much of their height the turns of the lines of one side share out among them
const SOFT = 24 // the height a turn needs to be soft
export const HEAD = 7
const TIGHT = 12, CORNER = 6 // the least height above or below a box in which a line gets to it, and what it takes to turn into its side instead
const ENDS = 13 // the most between two ends on one side

/** A number with one decimal: what a pixel needs, and no more characters. */
export const n1 = (v: number) => String(Math.round(v * 10) / 10)
const within = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))

/** The strips of a picture `width × height`, from the top. A gap counts how many lines run down through it. */
function stripsOf(blocks: Rect[], width: number, height: number): Strip[] {
  const cuts = [...new Set([0, height, ...blocks.flatMap(b => [b.y, b.y + b.h])])].sort((a, b) => a - b), across = [...blocks].sort((a, b) => a.x - b.x)
  return cuts.slice(1).map((foot, i) => {
    const top = cuts[i]!, gaps: Gap[] = []
    const add = (left: number, right: number) => {
      if (right - left >= 2 * CLEAR) gaps.push({ left, right, many: 0 })
    }
    let left = 0
    for (const b of across) if (b.y < foot && b.y + b.h > top) { add(left, b.x); left = Math.max(left, b.x + b.w) }
    add(left, width)
    return { top, foot, gaps }
  })
}

type Step = { gap: Gap; x: number; cost: number; before: Step | null }

/** The cheapest walk down `strips` from `x0` to `x1`: the gap it takes in each strip and where in it. From gap to gap a line stays where it is, or goes as far towards `x1` as it can. Null where there is no walk. */
function walk(strips: Strip[], x0: number, x1: number): Step[] | null {
  let front: Step[] = strips[0]!.gaps.filter(g => x0 >= g.left && x0 <= g.right).map(gap => ({ gap, x: x0, cost: 0, before: null }))
  // This loop is most of a new picture's time, so it calls nothing.
  for (let i = 1; i < strips.length; i++) {
    const next: Step[] = [], { top, foot } = strips[i - 1]!, high = foot - top, below = strips.at(-1)!.foot - strips[i]!.top
    // A turn costs its width and more where there is so little height that it would be sharp: in this strip, or for the one that is still to come in what is left below it.
    const bend = high < SOFT ? BEND + (SOFT - high) * 20 : BEND, end = below < SOFT ? BEND + (SOFT - below) * 20 : BEND
    for (const gap of strips[i]!.gaps) {
      const { many } = gap, crowd = gap.right - gap.left >= NARROW ? 0 : many > FULL ? (many * 5 - FULL * 4) * CROWD : many * CROWD
      let from: Step | null = null, at = 0, least = Infinity, paid = 0
      for (const step of front) {
        const lo = (gap.left > step.gap.left ? gap.left : step.gap.left) + CLEAR, hi = (gap.right < step.gap.right ? gap.right : step.gap.right) - CLEAR
        if (lo > hi) continue
        const stay = step.x < lo ? lo : step.x > hi ? hi : step.x, go = x1 < lo ? lo : x1 > hi ? hi : x1
        for (let x = stay; ; x = go) {
          const far = x > step.x ? x - step.x : step.x - x, rest = x > x1 ? x - x1 : x1 - x
          const cost = step.cost + crowd + (far ? far + bend + (far > 3 * high ? (far - 3 * high) * FLAT : 0) : 0), whole = cost + (rest ? rest + end : 0)
          if (whole < least) { least = whole; from = step; at = x; paid = cost }
          if (x === go) break
        }
      }
      if (from) next.push({ gap, x: at, cost: paid, before: from })
    }
    front = next
  }
  const steps: Step[] = []
  for (let step = front.find(s => x1 >= s.gap.left && x1 <= s.gap.right) ?? null; step; step = step.before) steps.push(step)
  return steps.length ? steps.reverse() : null
}

/** The lines that run straight down, by where: what a new one keeps its distance from. */
class Lanes {
  constructor(private apart: number) {}
  private near = new Map<number, { x: number; top: number; foot: number }[]>()
  add(x: number, top: number, foot: number) {
    const key = Math.floor(x / ASIDE), all = this.near.get(key)
    if (all) all.push({ x, top, foot })
    else this.near.set(key, [{ x, top, foot }])
  }
  /** The free place nearest to `x` between `lo` and `hi`, from `top` to `foot`: a lane's width from the lines there, or as far from them as it goes. */
  free(x: number, lo: number, hi: number, top: number, foot: number) {
    const key = Math.floor(x / ASIDE), taken: number[] = []
    for (let k = key - 1; k <= key + 1; k++) for (const l of this.near.get(k) ?? []) if (l.top < foot && l.foot > top) taken.push(l.x)
    if (!taken.length) return x
    taken.sort((a, b) => a - b)
    const [from, to] = [Math.max(lo, (key - 1) * ASIDE), Math.min(hi, (key + 2) * ASIDE)]
    for (const apart of [this.apart, this.apart / 2, this.apart / 4]) {
      let best: number | null = null
      for (let i = 0; i <= taken.length; i++) {
        const left = i ? Math.max(from, taken[i - 1]! + apart) : from, right = i < taken.length ? Math.min(to, taken[i]! - apart) : to
        if (left > right) continue
        const at = within(x, left, right)
        if (best === null || Math.abs(at - x) < Math.abs(best - x)) best = at
      }
      if (best !== null) return best
    }
    return x
  }
}

/** A stretch of a line straight down at `x`, over the strips from `first` to `last`. */
type Run = { x: number; first: number; last: number }
/** A run in a lane between `lo` and `hi`; one with much room right `by` an end of the line has none, and stands where that end does. */
type Lane = Run & { lo: number; hi: number; by: 'start' | 'end' | null }
/** An S from one run to the next: `level` is how far down it goes across, from 0 to 1. */
type Turn = { from: number; to: number; top: number; foot: number; level: number }

/** The runs of a walk down `strips` to `x1`, below the first of them, each in a lane of its own. */
function runsOf(strips: Strip[], steps: Step[], x1: number, lanes: Lanes): Lane[] {
  const runs: Run[] = []
  for (let i = 1; i < steps.length; i++) {
    const last = runs.at(-1)
    if (last && last.x === steps[i]!.x) last.last = i
    else runs.push({ x: steps[i]!.x, first: i, last: i })
  }
  return runs.map(run => {
    const own = steps.slice(run.first, run.last + 1).map(s => s.gap), all = [steps[run.first - 1]!.gap, ...own]
    const lo = Math.max(...all.map(g => g.left)) + CLEAR, hi = Math.min(...all.map(g => g.right)) - CLEAR
    const by = own.some(g => g.right - g.left < NARROW) ? null : run === runs[0] && run.x === steps[0]!.x ? 'start' : run === runs.at(-1) && run.x === x1 ? 'end' : null
    if (by) return { ...run, lo, hi, by }
    const top = strips[run.first]!.top, foot = strips[run.last]!.foot, x = lanes.free(within(run.x, lo, hi), lo, hi, top, foot)
    lanes.add(x, top, foot)
    for (const g of own) g.many++
    return { ...run, x, lo, hi, by }
  })
}

/**
 * The turns of a line that goes straight down between them, from the end `upper` at the top of `strips` to the end `lower` at their foot. Each is an S that takes all the height in which nothing is between its two sides, so that it is as soft as there is room for.
 */
function turnsOf(strips: Strip[], steps: Step[], runs: Lane[], upper: End, lower: End): Turn[] {
  const x0 = upper.at, x1 = lower.at
  const end = steps.length - 1, all: Run[] = [{ x: x0, first: 0, last: 0 }, ...runs.map(r => ({ ...r, x: r.by ? within(r.by === 'start' ? x0 : x1, r.lo, r.hi) : r.x })), { x: x1, first: end, last: end }]
  const isFree = (i: number, a: number, b: number) => steps[i]!.gap.left <= Math.min(a, b) && steps[i]!.gap.right >= Math.max(a, b)
  // Two runs at one x are one. A run that nothing asks for goes: from the one before it the line gets to the one after it in one S.
  for (let i = 1; i < all.length; ) if (all[i]!.x === all[i - 1]!.x) all[i - 1]!.last = all.splice(i, 1)[0]!.last; else i++
  for (let i = 1; i < all.length - 1; ) {
    const from = all[i - 1]!, to = all[i + 1]!
    let strip = from.last
    while (strip <= to.first && isFree(strip, from.x, to.x)) strip++
    if (strip > to.first) all.splice(i, 1)
    else i++
  }
  const turns = all.slice(1).map((to, k): Turn => {
    const from = all[k]!
    let first = from.last, last = first // a walk turns in the last strip it can
    while (first > from.first && isFree(first - 1, from.x, to.x)) first--
    while (last < to.last && isFree(last + 1, from.x, to.x)) last++
    return { from: from.x, to: to.x, top: strips[first]!.top, foot: strips[last]!.foot, level: 0.5 }
  })
  for (const [k, turn] of turns.entries()) {
    const next = turns[k + 1]
    if (!next || next.top >= turn.foot) continue
    // Two that want the same height share it, the wider one gets more of it.
    const top = Math.max(turn.top, next.top), foot = Math.min(turn.foot, next.foot), [own, other] = [turn, next].map(t => Math.sqrt(Math.abs(t.to - t.from))) as [number, number]
    turn.foot = next.top = top + ((foot - top) * own) / (own + other)
  }
  // Lines that turn beside each other do so one above the other: one that goes right passes over the ends to the left of its own, and one that goes left over those to the right.
  const levelBy = (t: Turn, { rank }: End) => 0.5 + (t.to > t.from ? 0.5 - rank : rank - 0.5) * SPREAD
  const [first, last] = [turns[0], turns.at(-1)]
  if (first && first === last) first.level = (levelBy(first, upper) + levelBy(first, lower)) / 2
  else if (first && last) { first.level = levelBy(first, upper); last.level = levelBy(last, lower) }
  return turns
}

/** Where a line leaves or enters a box: at `x, y` going up or down, or with `edge` through a side of it, at `edge` and as high as `mid`, round a corner. */
type Door = { x: number; y: number; edge?: number; mid?: number }

/** The line down from one door to another through its `turns`, or with `isUpward` the same line drawn from its foot. */
function through(turns: Turn[], upper: Door, lower: Door, isUpward: boolean) {
  const all = isUpward ? [...turns].reverse().map(t => ({ from: t.to, to: t.from, top: t.foot, foot: t.top, level: 1 - t.level })) : turns
  const [start, goal] = isUpward ? [lower, upper] : [upper, lower], y1 = goal.edge === undefined ? goal.y + (isUpward ? HEAD : -HEAD) : goal.y, end = all.at(-1)
  let d = start.edge === undefined ? `M${n1(start.x)} ${n1(start.y)}` : `M${n1(start.edge)} ${n1(start.mid!)}Q${n1(start.x)} ${n1(start.mid!)} ${n1(start.x)} ${n1(start.y)}`, y = start.y
  for (const t of all) {
    const isIntoHead = t === end && Math.abs(t.foot - y1) <= HEAD, to = isIntoHead ? y1 : t.foot, way = isUpward ? -1 : 1
    const top = isIntoHead && (to - t.top) * way < 2 ? to - 2 * way : t.top, level = top + (to - top) * t.level // the head takes some of the last one's height
    if (top !== y) d += `V${n1(top)}`
    d += `C${n1(t.from)} ${n1(level)} ${n1(t.to)} ${n1(level)} ${n1(t.to)} ${n1(to)}`
    y = to
  }
  if (y !== y1) d += `V${n1(y1)}`
  return goal.edge === undefined ? d : `${d}Q${n1(goal.x)} ${n1(goal.mid!)} ${n1(goal.edge + Math.sign(goal.x - goal.edge) * HEAD)} ${n1(goal.mid!)}`
}

/**
 * The lines of the import `edges` between `boxes`, in the order of `edges`. They go round every box and round the `titles`, and keep off the sides of the `frames`.
 * One leaves the foot of the upper box and goes into the top of the lower one, whichever of the two imports the other, or a side where another box is too close. Between boxes beside each other it goes from side to side, or under what stands between them.
 */
export function curves(edges: Edge[], boxes: Map<string, Rect>, titles: Rect[], frames: Rect[], width: number, height: number): Curve[] {
  const rects = [...boxes.values()], under = new Map<Rect, number>()
  // A title above a box leaves the lines the rest of the box's top. Where that is too little, they cross the title.
  const kept = titles.filter(t => rects.every(b => {
    if (b.x >= t.x + t.w || b.x + b.w <= t.x || b.y < t.y || b.y > t.y + t.h + 12) return true
    if (b.x + b.w - t.x - t.w < 40) return false
    under.set(b, t.x + t.w - b.x)
    return true
  }))
  const strips = stripsOf([...rects, ...kept], width, height), taken = new Lanes(edges.length < MANY ? LANE : CLOSE)
  for (const { x, y, w, h } of frames) for (const side of [x, x + w]) taken.add(side, y, y + h) // no line lies on the side of a frame
  const sides = new Map<string, End[]>() // by the side of a box: the lines that end there
  const endOn = (id: string, side: 'top' | 'foot' | 'left' | 'right', aim: number) => {
    const end = { aim, at: 0, rank: 0.5 }, key = `${side} ${id}`
    sides.set(key, [...(sides.get(key) ?? []), end])
    return end
  }
  const middle = (r: Rect) => r.x + r.w / 2
  const topMiddle = (r: Rect) => middle(r) + (under.get(r) ?? 0) / 2

  /** The side of `r` that a line towards `x` takes where another box is so close above it, or with `isFoot` below it, that no line has room there; and where beside it the line runs. Null where there is room. */
  const besideOf = (r: Rect, isFoot: boolean, x: number) => {
    if (!rects.some(b => b.x < r.x + r.w && b.x + b.w > r.x && (isFoot ? b.y > r.y && b.y - r.y - r.h < TIGHT : b.y < r.y && r.y - b.y - b.h < TIGHT))) return null
    const mid = r.y + r.h / 2, gaps = strips.find(s => s.foot > mid)!.gaps, left = gaps.find(g => g.right === r.x), right = gaps.find(g => g.left === r.x + r.w)
    const side = !left || (right && x > middle(r)) ? 'right' : 'left', gap = side === 'left' ? left : right
    if (!gap) return null
    const out = Math.min(ENDS, (gap.right - gap.left) / 2), edge = side === 'left' ? r.x : r.x + r.w
    return { side, edge, mid, x: side === 'left' ? edge - out : edge + out } as const
  }

  /** From the foot of one box down to the top of another. */
  const downward = (edge: Edge, upper: Rect, lower: Rect, isUpward: boolean): Draw => {
    const [above, below] = isUpward ? [edge.to, edge.from] : [edge.from, edge.to]
    const out = besideOf(upper, true, middle(lower)), into = besideOf(lower, false, out?.x ?? middle(upper))
    const top = out ? out.mid + CORNER : upper.y + upper.h, foot = into ? into.mid - CORNER : lower.y, x0 = out?.x ?? middle(upper), x1 = into?.x ?? topMiddle(lower)
    const passed = strips.filter(s => s.foot > top && s.top < foot).map(s => ({ ...s, top: Math.max(s.top, top), foot: Math.min(s.foot, foot) }))
    const steps = passed.length ? walk(passed, x0, x1) : null, runs = steps ? runsOf(passed, steps, x1, taken) : []
    // An end aims at the first lane from it, else at the other end.
    const lanes = runs.filter(r => !r.by), leave = out ? endOn(above, out.side, foot) : endOn(above, 'foot', lanes[0]?.x ?? x1), enter = into ? endOn(below, into.side, top) : endOn(below, 'top', lanes.at(-1)?.x ?? x0)
    return () => {
      const [from, to] = [out ? { ...leave, at: x0 } : leave, into ? { ...enter, at: x1 } : enter]
      const turns = steps ? turnsOf(passed, steps, runs, from, to) : [{ from: from.at, to: to.at, top, foot, level: 0.5 }]
      return through(turns, { x: from.at, y: top, ...(out && { edge: out.edge, mid: leave.at }) }, { x: to.at, y: foot, ...(into && { edge: into.edge, mid: enter.at }) }, isUpward)
    }
  }

  const dips = new Map<number, number>() // by the foot of the boxes they pass: how many lines go under them
  /** Between two boxes that share a height. */
  const sideways = (edge: Edge, a: Rect, b: Rect): Draw => {
    const isRight = b.x > a.x, [left, right] = isRight ? [a, b] : [b, a], lo = left.x + left.w, hi = right.x, way = isRight ? 1 : -1
    const isBetween = rects.some(r => r !== a && r !== b && r.x < hi && r.x + r.w > lo && r.y < Math.max(a.y + a.h, b.y + b.h) && r.y + r.h > Math.min(a.y, b.y))
    if (!isBetween) {
      const [x0, x1] = isRight ? [lo, hi] : [hi, lo]
      const start = endOn(edge.from, isRight ? 'right' : 'left', b.y + b.h / 2), end = endOn(edge.to, isRight ? 'left' : 'right', a.y + a.h / 2)
      return () => {
        const y0 = start.at, y1 = end.at, tip = x1 - way * HEAD, bend = (tip - x0) / 2
        return `M${n1(x0)} ${n1(y0)}C${n1(x0 + bend)} ${n1(y0)} ${n1(tip - bend)} ${n1(y1)} ${n1(tip)} ${n1(y1)}`
      }
    }
    // Under all that stands between them: in the first strip that is free from one to the other.
    const foot = Math.max(a.y + a.h, b.y + b.h), strip = strips.find(s => s.top >= foot && s.foot - s.top >= TIGHT && s.gaps.some(g => g.left <= middle(left) && g.right >= middle(right)))
    const under = strip?.top ?? foot, others = dips.get(under) ?? 0, low = under + Math.min(20, strip ? strip.foot - strip.top : 20) - 4 - (others % 3) * 4
    dips.set(under, others + 1)
    const start = endOn(edge.from, 'foot', middle(b)), end = endOn(edge.to, 'foot', middle(a))
    return () => {
      const x0 = start.at, x1 = end.at, bend = Math.min(24, Math.abs(x1 - x0) / 2) * Math.sign(x1 - x0)
      return `M${n1(x0)} ${n1(a.y + a.h)}V${n1(Math.max(a.y + a.h, low - 16))}Q${n1(x0)} ${n1(low)} ${n1(x0 + bend)} ${n1(low)}H${n1(x1 - bend)}Q${n1(x1)} ${n1(low)} ${n1(x1)} ${n1(Math.max(b.y + b.h + HEAD, low - 16))}V${n1(b.y + b.h + HEAD)}`
    }
  }

  const ways = new Map<Edge, Draw>(), drawn = edges.filter(e => e.kind === 'import' && e.from !== e.to && boxes.has(e.from) && boxes.has(e.to))
  // The longest first: they pass the most boxes, so they get the straightest lanes.
  for (const { edge } of drawn.map(e => ({ edge: e, reach: Math.abs(boxes.get(e.from)!.y - boxes.get(e.to)!.y) })).sort((a, b) => b.reach - a.reach)) {
    const a = boxes.get(edge.from)!, b = boxes.get(edge.to)!
    // Barely one below the other counts as beside it, but for two in one column.
    const least = a.x < b.x + b.w && a.x + a.w > b.x ? 0 : TIGHT
    ways.set(edge, b.y - a.y - a.h >= least ? downward(edge, a, b, false) : a.y - b.y - b.h >= least ? downward(edge, b, a, true) : sideways(edge, a, b))
  }
  // The ends on a side in the order of where their lines go, so that none cross there.
  for (const [key, ends] of sides) {
    const at = key.indexOf(' '), side = key.slice(0, at), r = boxes.get(key.slice(at + 1))!, isAcross = side === 'top' || side === 'foot'
    const rim = Math.min(8, r.h / 4), from = isAcross ? r.x + 14 + (side === 'top' ? under.get(r) ?? 0 : 0) : r.y + rim, to = isAcross ? r.x + r.w - 14 : r.y + r.h - rim
    const step = Math.min(ENDS, Math.max(0, to - from) / Math.max(1, ends.length - 1)), first = (from + to) / 2 - ((ends.length - 1) / 2) * step
    ends.sort((a, b) => a.aim - b.aim).forEach((end, i) => { end.at = first + i * step; end.rank = ends.length > 1 ? i / (ends.length - 1) : 0.5 })
  }
  return drawn.map(edge => ({ from: edge.from, to: edge.to, blind: edge.blind, d: ways.get(edge)!() }))
}
