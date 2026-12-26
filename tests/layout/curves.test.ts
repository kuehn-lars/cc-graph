import { expect, test } from 'claude-code/testing'
import { HEAD, curves, type Rect } from '../../hooks/layout/curves'
import { imports } from '../ui/kit'
import { sampled, type Point } from './kit'

const isIn = ([x, y]: Point, r: Rect, by = 1) => x > r.x + by && x < r.x + r.w - by && y > r.y + by && y < r.y + r.h - by

/** Three columns and `rows` rows of boxes, named by both: `a1` is the second box of the first row. */
const grid = (rows: number) => new Map(Array.from({ length: rows * 3 }, (_, i) => [`${'abcdefgh'[Math.floor(i / 3)]}${i % 3}`, { x: 30 + (i % 3) * 180, y: 30 + Math.floor(i / 3) * 80, w: 150, h: 52 }]))
const draw = (links: [string, string][], boxes = grid(6)) => curves(links.map(([a, b]) => imports(a, b)), boxes, [], [], 570, 520)

test('F10 an import line goes from the foot of the importer to a head above the file it imports, round every box between them', () => {
  const boxes = grid(6)
  for (const [from, to] of [['a0', 'b0'], ['a0', 'c0'], ['a1', 'f1'], ['a0', 'f2'], ['b2', 'e0']] as const) {
    const points = sampled(draw([[from, to]])[0]!.d), a = boxes.get(from)!, b = boxes.get(to)!, [x0, y0] = points[0]!, [x1, y1] = points.at(-1)!
    expect([y0, y1]).toEqual([a.y + a.h, b.y - HEAD])
    expect(x0 > a.x && x0 < a.x + a.w && x1 > b.x && x1 < b.x + b.w).toBe(true)
    for (const r of boxes.values()) expect(points.filter(p => isIn(p, r))).toEqual([])
  }
})

test('F10 a line that closes a cycle leaves the top of the importer and points up into the foot of the file it imports', () => {
  const boxes = grid(6), points = sampled(draw([['e1', 'b1']])[0]!.d)
  expect(points[0]![1]).toBe(boxes.get('e1')!.y)
  expect(points.at(-1)![1]).toBe(boxes.get('b1')!.y + 52 + HEAD)
  for (const r of boxes.values()) expect(points.filter(p => isIn(p, r))).toEqual([])
})

test('F10 between two files beside each other a line goes from side to side, and past a third one under it', () => {
  const boxes = grid(2)
  const [near, back, far] = draw([['a0', 'a1'], ['a1', 'a0'], ['a0', 'a2']], boxes).map(l => sampled(l.d))
  expect([near![0]![0], near!.at(-1)![0]]).toEqual([180, 210 - HEAD])
  expect([back![0]![0], back!.at(-1)![0]]).toEqual([210, 180 + HEAD])
  expect(Math.abs(near![0]![1] - back![0]![1])).toBeGreaterThan(6) // two imports, two lines
  for (const r of boxes.values()) expect(far!.filter(p => isIn(p, r))).toEqual([])
})

test('F10 the lines of one file have each their own end, in the order of where they go, so none cross on the way out', () => {
  const lines = draw([['a1', 'b2'], ['a1', 'b0'], ['a1', 'b1']]), starts = lines.map(l => sampled(l.d)[0]![0])
  expect(starts[1]! < starts[2]! && starts[2]! < starts[0]!).toBe(true)
  expect(Math.min(starts[2]! - starts[1]!, starts[0]! - starts[2]!)).toBeGreaterThan(8)
})

/** For how many pixels the first line runs on the second, less than a pixel and a half beside it. */
const shared = (a: Point[], b: Point[]) => 2 * a.filter(([x, y]) => b.some(([u, v]) => Math.abs(x - u) < 1.5 && Math.abs(y - v) < 1.5)).length

test('F10 no line lies on another: those that pass between the same two boxes run beside each other', () => {
  const lines = draw([['a0', 'f0'], ['a1', 'f1'], ['a0', 'f1'], ['b0', 'e1'], ['a1', 'e0'], ['b1', 'f0']]).map(l => sampled(l.d))
  for (const [i, a] of lines.entries()) for (const b of lines.slice(i + 1)) expect(shared(a, b)).toBeLessThan(30) // a crossing is not a shared way
})

test('F10 a line goes round the title of a folder where the box under it leaves room', () => {
  const boxes = new Map([['top', { x: 20, y: 0, w: 60, h: 52 }], ['low', { x: 20, y: 90, w: 150, h: 52 }]]), title = { x: 14, y: 68, w: 90, h: 17 }
  const [line] = curves([imports('top', 'low')], boxes, [title], [], 200, 220)
  expect(sampled(line!.d).filter(p => isIn(p, title, 0))).toEqual([])
})
