import { expect, test } from 'claude-code/testing'
import { HIDDEN, route } from '../../hooks/layout/route'
import type { Edge } from '../../types'

const COLUMNS = 40, ROWS = 24
const edge = (from: string, to: string, over: Partial<Edge> = {}): Edge => ({ from, to, kind: 'import', blind: false, guessed: false, ...over })

/** One folder's frame a row, at `left`, `top` and `w` columns wide, each around one box of its own name, 2 columns and a row further in. */
const folders = (at: Record<string, [left: number, top: number, w: number]>) => ({
  frames: Object.entries(at).map(([name, [left, top, w]]) => ({ left, top, g: { title: ` ${name}/ `, w, h: 5 } })),
  placed: new Map(Object.entries(at).map(([name, [left, top, w]]) => [name, { left: left + 2, top: top + 1, w: w - 4, h: 3, frame: { top, bottom: top + 4 } }])),
})
const lines = (at: Parameters<typeof folders>[0], ...edges: Edge[]) => {
  const { placed, frames } = folders(at)
  return route(edges, placed, frames, COLUMNS, ROWS).lines
}

test('F09-R26 a line runs from the cell under the importer\'s box to the cell over the box of the file it imports, and says whose it is', () => {
  // The box of `a` is 11 columns wide from column 6, so its middle is column 11; its bottom side is row 3. The box of `b` begins in row 11.
  expect(lines({ a: [4, 0, 15], b: [4, 10, 15] }, edge('a', 'b'))).toEqual([{ from: 'a', to: 'b', blind: false, isUpward: false, path: [[11, 4], [11, 10]] }])
})

test('F09-R26 a line to a file at the side turns twice, in the highest row that is free', () => {
  // Row 4 is the bottom side of the frame of `a`, so the line turns under it, and it enters `b` in the middle, right of the frame's title.
  expect(lines({ a: [2, 0, 13], b: [20, 10, 13] }, edge('a', 'b'))[0]!.path).toEqual([[8, 4], [8, 5], [26, 5], [26, 10]])
})

test('F09-R26 a line whose way is blocked goes round: out under its own folder, down a free column, in over the other', () => {
  // `wall` is as wide as the boxes of `a` and `b`, so every straight way crosses it; the nearest column beside its frame is 28, left of it 1.
  const { path } = lines({ a: [8, 0, 13], wall: [2, 8, 26], b: [8, 16, 13] }, edge('a', 'b'))[0]!
  expect(path).toEqual([[14, 4], [14, 5], [1, 5], [1, 15], [14, 15], [14, 16]])
})

test('F10 the lines of one file can be read without painting a cell: which end is the imported one, and which line is blind', () => {
  const all = lines({ a: [4, 0, 14], b: [4, 8, 14], c: [4, 16, 14] },
    edge('a', 'b'), edge('b', 'c', { blind: true }), edge('c', 'a'), edge('c', 'gone'), edge('a', 'c', { kind: 'decision' }))
  expect(all.map(l => [l.from, l.to])).toEqual([['a', 'b'], ['b', 'c'], ['c', 'a']]) // a file without a place has no line, and a decision is no import
  expect(all.filter(l => l.from === 'c' || l.to === 'c')).toEqual([
    { from: 'b', to: 'c', blind: true, isUpward: false, path: [[11, 12], [11, 16]] },
    { from: 'c', to: 'a', blind: false, isUpward: true, path: [[11, 16], [11, 15], [18, 15], [18, 5], [11, 5], [11, 4]] }, // closes the cycle, round the box of `b`
  ])
})

test('F10 between two boxes a single row apart a line is one cell, and says which way it goes', () => {
  const at = (top: number) => ({ left: 4, top, w: 9, h: 3, frame: { top: 0, bottom: 8 } })
  const placed = new Map([['a', at(1)], ['b', at(5)]])
  const { lines } = route([edge('a', 'b'), edge('b', 'a')], placed, [{ left: 2, top: 0, g: { title: ' src/ ', w: 13, h: 9 } }], COLUMNS, ROWS)
  expect(lines.map(l => [l.path, l.isUpward])).toEqual([[[[8, 4]], false], [[[8, 4]], true]])
})

test('F10 what a line meets in a cell: a box and a title hide it, a side of a frame does not', () => {
  const { placed, frames } = folders({ a: [4, 0, 15] })
  const { taken } = route([], placed, frames, COLUMNS, ROWS), at = (x: number, y: number) => taken[y * COLUMNS + x]
  expect([at(6, 1), at(16, 3), at(6, 0), at(9, 0)]).toEqual([HIDDEN, HIDDEN, HIDDEN, HIDDEN]) // two corners of the box, the title's first and last cell
  expect([at(4, 0), at(10, 0), at(18, 2), at(4, 4), at(18, 4)]).toEqual([1, 1, 1, 1, 1])
  expect([at(5, 2), at(3, 0), at(19, 4), at(11, 5)]).toEqual([0, 0, 0, 0])
})

test('F09-R26 over 100 graphs every line leaves its importer, turns at each corner, ends at the imported file and runs behind no box', () => {
  let seed = 7, drawn = 0
  const under = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n
  for (let k = 0; k < 100; k++) {
    // Four rows of folders, a free row between them, and the first column free: there is always a way round.
    const at: Parameters<typeof folders>[0] = {}
    for (let row = 0; row < 4; row++) for (let left = 1 + under(8); left < COLUMNS - 10; ) {
      const w = Math.min(10 + under(14), COLUMNS - left)
      at[`f${Object.keys(at).length}`] = [left, row * 6, w]
      left += w + 1 + under(6)
    }
    const names = Object.keys(at), { placed } = folders(at)
    const all = lines(at, ...Array.from({ length: 12 }, () => edge(names[under(names.length)]!, names[under(names.length)]!)))
    drawn += all.length
    for (const { from, to, isUpward, path } of all) {
      const a = placed.get(from)!, b = placed.get(to)!, [x0, y0] = path[0]!, [x1, y1] = path.at(-1)!
      expect([isUpward, y0, y1]).toEqual([b.top < a.top, isUpward ? a.top - 1 : a.top + a.h, isUpward ? b.top + b.h : b.top - 1])
      expect(x0 >= a.left && x0 < a.left + a.w && x1 >= b.left && x1 < b.left + b.w).toBe(true)
      for (let i = 1; i < path.length; i++) {
        const [ax, ay] = path[i - 1]!, [bx, by] = path[i]!
        expect([ax === bx, ay === by].filter(Boolean)).toHaveLength(1)
        if (i > 1) expect(ax === bx).toBe(ay === path[i - 2]![1]) // down after across, across after down
        const [left, right, top, bottom] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by)]
        expect(left >= 0 && right < COLUMNS && top >= 0 && bottom < ROWS).toBe(true)
        expect([...placed.values()].filter(p => p.left <= right && p.left + p.w > left && p.top <= bottom && p.top + p.h > top)).toEqual([])
      }
    }
  }
  expect(drawn).toBeGreaterThan(700) // 12 edges a graph; one between two files of a row has no line
})
