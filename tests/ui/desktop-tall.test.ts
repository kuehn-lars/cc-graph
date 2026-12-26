// F10: where the files of a graph go that is too high for its pane: compact, balanced and centred.
import { expect, test } from 'claude-code/testing'
import { placeTall } from '../../hooks/render/tall'
import { graphOf, imports, node } from './kit'

const COLUMNS = 87, MOST = 204

/** The files called `names` in `folder`, each importing the next. */
const chain = (folder: string, names: string[]) => {
  const files = names.map((n, i) => node(`${folder}/${n}.ts`, i + 1))
  return { files, edges: files.slice(1).map((f, i) => imports(files[i]!.path, f.path)) }
}
const letters = (n: number) => Array.from({ length: n }, (_, i) => `file-${i}`)

test('F10 a chain of imports in one folder is a block and no ribbon, and an importer never stands below what it imports', () => {
  const { files, edges } = chain('src', letters(12))
  const { placed, frames } = placeTall(graphOf(files, edges), COLUMNS, 10, MOST)
  expect(frames[0]!.g.h).toBeLessThanOrEqual(22) // one below the other they would take 49 rows
  for (const e of edges) expect(placed.get(e.from)!.top).toBeLessThanOrEqual(placed.get(e.to)!.top)
})

test('F10 the boxes of a folder have one width and stand apart evenly, a row that is not full in the middle', () => {
  const { files } = chain('src', letters(7)), { placed, frames } = placeTall(graphOf(files), COLUMNS, 10, MOST)
  const boxes = [...placed.values()], rows = [...new Set(boxes.map(b => b.top))].map(top => boxes.filter(b => b.top === top).sort((a, b) => a.left - b.left))
  expect(new Set(boxes.map(b => b.w)).size).toBe(1)
  for (const row of rows) for (const [i, b] of row.entries()) if (i) expect(b.left - row[i - 1]!.left - b.w).toBe(3)
  const { left, g } = frames[0]!
  for (const row of rows) expect(Math.abs((row[0]!.left - left) - (left + g.w - row.at(-1)!.left - row.at(-1)!.w))).toBeLessThanOrEqual(1)
})

test('F10 folders share the width: small ones stand side by side, each shelf is centred, and between two shelves are at most four rows', () => {
  const parts = ['a', 'b', 'c', 'd', 'e'].map((f, i) => chain(`src/${f}`, letters(1 + (i % 3))))
  const graph = graphOf(parts.flatMap(p => p.files), [...parts.flatMap(p => p.edges), ...parts.slice(1).map((p, i) => imports(parts[i]!.files[0]!.path, p.files[0]!.path))])
  const { frames, rows } = placeTall(graph, COLUMNS, 10, MOST), tops = [...new Set(frames.map(f => f.top))].sort((a, b) => a - b)
  expect(tops.length).toBeLessThan(frames.length)
  for (const [i, top] of tops.entries()) {
    const shelf = frames.filter(f => f.top === top), left = Math.min(...shelf.map(f => f.left)), right = Math.max(...shelf.map(f => f.left + f.g.w))
    expect(Math.abs(left - (COLUMNS - right))).toBeLessThanOrEqual(1)
    const foot = Math.max(...shelf.map(f => f.top + f.g.h))
    expect((tops[i + 1] ?? foot) - foot).toBeLessThanOrEqual(4)
  }
  expect(rows).toBe(Math.max(...frames.map(f => f.top + f.g.h)))
})

test('F10 a folder stands above one it imports many files from, and beside one it imports a single file from', () => {
  const app = node('src/app/page.ts', 1), ui = letters(4).map((n, i) => node(`src/ui/${n}.ts`, i + 2))
  const beside = (edges: number) => {
    const { frames } = placeTall(graphOf([app, ...ui], ui.slice(0, edges).map(f => imports(app.path, f.path))), COLUMNS, 10, MOST)
    return new Set(frames.map(f => f.top)).size === 1
  }
  expect([beside(1), beside(4)]).toEqual([true, false])
})

test('F10 no two files and no two folders share a cell, and every file is in its folder', () => {
  const files = Array.from({ length: 80 }, (_, i) => node(`src/part${i % 7}/${'long-'.repeat(i % 4)}file-${i}.ts`, i + 1, i % 6 === 0 ? { state: 'ghost', tokens: null } : i % 5 === 0 ? { change: 'edited', added: 120, removed: 4 } : {}))
  const graph = graphOf(files, Array.from({ length: 120 }, (_, i) => imports(files[i % 80]!.path, files[(i * 7 + 3) % 80]!.path)))
  for (const columns of [30, 57, 122]) {
    const { placed, frames, rows } = placeTall(graph, columns, 10, MOST), taken = new Set<string>()
    expect(placed.size).toBe(80)
    const take = (kind: string, left: number, top: number, w: number, h: number) => {
      expect(left >= 0 && top >= 0 && left + w <= columns && top + h <= rows).toBe(true)
      for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) {
        expect(taken.has(`${kind} ${x} ${y}`)).toBe(false)
        taken.add(`${kind} ${x} ${y}`)
      }
    }
    for (const { g, left, top } of frames) take('folder', left, top, g.w, g.h)
    for (const p of placed.values()) take('file', p.left, p.top, p.w, p.h)
    for (const { g, left, top } of frames) for (const { node: n } of g.members) {
      const p = placed.get(n.path)!
      expect(p.left > left && p.left + p.w < left + g.w && p.top > top && p.top + p.h < top + g.h).toBe(true)
    }
  }
})

test('F10 where the boxes are too many for the height, folders become tags, those with a change last', () => {
  const part = (name: string, over = {}) => Array.from({ length: 24 }, (_, i) => node(`src/${name}/file-${i}.ts`, i + 1, over))
  const { placed } = placeTall(graphOf([...part('changed', { change: 'edited', added: 1 }), ...part('read')]), 57, 10, 66)
  const boxed = (folder: string) => [...placed].filter(([path, p]) => path.startsWith(`src/${folder}/`) && p.boxed).length
  expect([placed.size, boxed('changed'), boxed('read')]).toEqual([48, 24, 0])
})
