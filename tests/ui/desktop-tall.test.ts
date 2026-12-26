// F10: where the files of a graph go that is too high for its pane: compact, balanced and centred.
import { expect, test } from 'claude-code/testing'
import type { Graph } from '../../types'
import { graphOf, imports, node } from './kit'
import { draw, filesIn, foldersIn, type Rect } from './pictures'

const COLUMNS = 87, COLUMN = 8.8, ROW = 20
/** The files and the folders of a graph in a pane so low that it scrolls. */
const places = async ($: any, on: any, graph: Graph, columns = COLUMNS) => {
  const { graph: source, width, height } = await draw($, on, graph, columns, 14), files = filesIn(source)
  return { files, folders: foldersIn(source), width, height, named: (name: string) => files.find(f => f.name === name)! }
}

/** The files called `names` in `folder`, each importing the next. */
const chain = (folder: string, names: string[]) => {
  const files = names.map((n, i) => node(`${folder}/${n}.ts`, i + 1))
  return { files, edges: files.slice(1).map((f, i) => imports(files[i]!.path, f.path)) }
}
const letters = (n: number) => Array.from({ length: n }, (_, i) => `file-${i}`)
/** What stands side by side, from left to right, and that from top to foot. */
const rowsOf = <R extends Rect>(all: R[]) => [...new Set(all.map(r => r.y))].sort((a, b) => a - b).map(y => all.filter(r => r.y === y).sort((a, b) => a.x - b.x))

test('F10 a chain of imports in one folder is a block and no ribbon, and an importer never stands below what it imports', async ($, on) => {
  const { files, edges } = chain('src', letters(12)), { folders, named } = await places($, on, graphOf(files, edges))
  expect(folders[0]!.h).toBeLessThanOrEqual(22 * ROW) // one below the other they would take 49 rows
  for (let i = 1; i < 12; i++) expect(named(`file-${i - 1}.ts`).y).toBeLessThanOrEqual(named(`file-${i}.ts`).y)
})

test('F10 the boxes of a folder have one width and stand apart evenly, a row that is not full in the middle', async ($, on) => {
  const { files, folders } = await places($, on, graphOf(chain('src', letters(7)).files)), rows = rowsOf(files)
  expect(new Set(files.map(f => f.w)).size).toBe(1)
  const gaps = rows.flatMap(row => row.slice(1).map((b, i) => Math.round(b.x - row[i]!.x - b.w)))
  expect(gaps.length).toBeGreaterThan(3)
  expect(new Set(gaps).size).toBe(1)
  for (const row of rows) expect(Math.abs((row[0]!.x - folders[0]!.x) - (folders[0]!.x + folders[0]!.w - row.at(-1)!.x - row.at(-1)!.w))).toBeLessThanOrEqual(COLUMN + 1)
})

test('F10 folders share the width: small ones stand side by side, each shelf is centred, and between two shelves are at most four rows', async ($, on) => {
  const parts = ['a', 'b', 'c', 'd', 'e'].map((f, i) => chain(`src/${f}`, letters(1 + (i % 3))))
  const graph = graphOf(parts.flatMap(p => p.files), [...parts.flatMap(p => p.edges), ...parts.slice(1).map((p, i) => imports(parts[i]!.files[0]!.path, p.files[0]!.path))])
  const { folders, width, height } = await places($, on, graph), shelves = rowsOf(folders)
  expect(shelves.length).toBeLessThan(5)
  for (const [i, shelf] of shelves.entries()) {
    expect(Math.abs(shelf[0]!.x - (width - shelf.at(-1)!.x - shelf.at(-1)!.w))).toBeLessThanOrEqual(COLUMN + 1)
    const foot = Math.max(...shelf.map(f => f.y + f.h)), next = shelves[i + 1]?.[0]!.y
    if (next) expect(next - foot).toBeLessThanOrEqual(4 * ROW + 6)
    else expect(height - foot).toBeLessThan(ROW)
  }
})

for (const [edges, where] of [[1, 'beside'], [4, 'above']] as const)
  test(`F10 a folder stands ${where} one it imports ${edges} ${edges > 1 ? 'files' : 'file'} from`, async ($, on) => {
    const app = node('src/app/page.ts', 1), ui = letters(4).map((n, i) => node(`src/ui/${n}.ts`, i + 2))
    const { folders } = await places($, on, graphOf([app, ...ui], ui.slice(0, edges).map(f => imports(app.path, f.path))))
    expect(rowsOf(folders).length).toBe(where === 'beside' ? 1 : 2)
  })

for (const columns of [30, 57, 122])
  test(`F10 in a pane ${columns} columns wide no two files and no two folders share a pixel, and every file is in a folder`, async ($, on) => {
    const files = Array.from({ length: 80 }, (_, i) => node(`src/part${i % 7}/${'long-'.repeat(i % 4)}file-${i}.ts`, i + 1, i % 6 === 0 ? { state: 'ghost', tokens: null } : i % 5 === 0 ? { change: 'edited', added: 120, removed: 4 } : {}))
    const drawn = await places($, on, graphOf(files, Array.from({ length: 120 }, (_, i) => imports(files[i % 80]!.path, files[(i * 7 + 3) % 80]!.path))), columns)
    expect([drawn.files.length, drawn.folders.length]).toEqual([80, 7])
    const isIn = (r: Rect, o: Rect) => r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h
    for (const all of [drawn.folders, drawn.files] as Rect[][]) {
      expect(all.every(r => isIn(r, { x: 0, y: 0, w: drawn.width, h: drawn.height }))).toBe(true)
      expect(all.some((r, i) => all.slice(i + 1).some(o => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h))).toBe(false)
    }
    expect(drawn.files.filter(f => drawn.folders.filter(o => isIn(f, o)).length !== 1)).toEqual([])
  })

test('F10 where the boxes are too many for the height, folders become tags, those with a change last', async ($, on) => {
  const part = (name: string, over = {}) => Array.from({ length: 80 }, (_, i) => node(`src/${name}/${name}-${i}.ts`, i + 1, over))
  const { files } = await places($, on, graphOf([...part('changed', { change: 'edited', added: 1 }), ...part('read')]), 57), boxed = (name: string) => files.filter(f => f.isBox && f.name.startsWith(name)).length
  expect([files.length, boxed('changed'), boxed('read')]).toEqual([160, 80, 0])
})
