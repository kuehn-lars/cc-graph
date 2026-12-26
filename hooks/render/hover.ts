// Pure: what the pointer layer is handed to light up the file under the pointer (F10): an excerpt of the painted graph, as plain data and short, because its props have a limit.
import type { Graph } from '../../types'
import { cellsOf, type Corner, type Line } from '../layout/route'
import { fileName } from '../layout/seed'
import type { Spot } from './card'
import type { Scene } from './cells'
import type { Fact } from './label'
import { PAD } from './place'

/** The two colours of a cell, as the raster has them, and whether the name of the file is written in it. */
export type Ink = [foreground: number, background: number, isName: boolean]
/** A row of a box: by turns the index of an ink and the characters drawn in it, packed where no name is in them. */
type Row = (number | string)[]
/**
 * An import line between two files, by their index. `moves`: the column and the row it starts in beside the importer's box, then by turns how many rows and how many columns it goes on; it ends on the side of the imported file's box, where the arrow can be.
 * `text`: its characters in the graph, packed, a space where something else is seen.
 */
export type Wire = [from: number, to: number, moves: number[], text: string]
/** `boxes` by the index of each file under the layer, and `says` too: which of the `facts` is said of it. */
export type Hover = { says: number[]; facts: Fact[]; boxes: Row[][]; inks: Ink[]; lines: Wire[] }
/** A file under the layer, with its cells. */
export type Target = { path: string } & Spot

/** `│3┼` for `│││┼`: for the characters the graph draws with, among which there is no digit. */
const pack = (text: string) => text.replace(/([^])\1+/gu, (run, char) => `${char}${run.length}`)
const unpack = (text: string) => text.replace(/([^])(\d+)/gu, (_, char: string, n: string) => char.repeat(Number(n)))

/** The cells of a line that can be seen, by their index on a raster `columns` wide, each with its character. */
export function wireCells([, , [x = 0, y = 0, ...moves], text]: Wire, columns: number): [cell: number, char: string][] {
  const chars = [...unpack(text)], path: Corner[] = [[x, y]]
  moves.forEach((by, i) => path.push(i % 2 ? [(x += by), y] : [x, (y += by)]))
  return cellsOf(path, columns).flatMap((cell, i): [number, string][] => (chars[i] === ' ' ? [] : [[cell, chars[i]!]]))
}

/** The rows of a file's box: the characters drawn in each ink, from left to right. */
export const boxRows = ({ boxes, inks }: Hover, file: number): [Ink, string][][] =>
  boxes[file]!.map((row, y, { length }) => Array.from({ length: row.length / 2 }, (_, i) => [inks[row[2 * i] as number]!, y === length >> 1 ? (row[2 * i + 1] as string) : unpack(row[2 * i + 1] as string)]))

/** The index in `all` of what equals a value, which joins it when it is new. */
function shared<T>(all: T[]) {
  const known = new Map<string, number>()
  return (value: T) => {
    const key = JSON.stringify(value)
    if (!known.has(key)) known.set(key, all.push(value) - 1)
    return known.get(key)!
  }
}

/** What a hover draws for each of `files`, and the lines between them. */
export function hoverOf(graph: Graph, { cells, columns, lines, wires }: Scene, files: Target[]): Hover {
  const inks: Ink[] = [], inkOf = shared(inks)
  const boxOf = (f: Target): Row[] => Array.from({ length: f.rows }, (_, y) => {
    const row: Row = [], from = PAD + 2, end = y === f.rows >> 1 ? from + [...fileName(f.path)].length : 0
    for (let x = 0; x < f.columns; x++) {
      const i = ((f.top + y) * columns + f.left + x) * 3, char = String.fromCodePoint(cells[i]!), ink: Ink = [cells[i + 1]!, cells[i + 2]!, x >= from && x < end], last = inks[row.at(-2) as number]
      if (last && last[1] === ink[1] && last[2] === ink[2] && (last[0] === ink[0] || (char === ' ' && !ink[2]))) row[row.length - 1] += char // a space has no colour of its own
      else row.push(inkOf(ink), char)
    }
    return end ? row : row.map(r => (typeof r === 'string' ? pack(r) : r))
  })
  const facts: Fact[] = [], factOf = shared(facts)
  const says = files.map(({ path }) => {
    const { state, change, added, removed, mainLoop } = graph.files[path]!
    return factOf({ state, change, added, removed, mainLoop })
  })
  const index = new Map(files.map((f, i) => [f.path, i]))
  const wireOf = ({ from, to, isUpward, path }: Line): Wire => {
    const [x, y] = path.at(-1)!, whole: Corner[] = [...path, [x, y + (isUpward ? -1 : 1)]], moves = [...path[0]!]
    whole.slice(1).forEach(([bx, by], i) => {
      const [ax, ay] = whole[i]!, isAcross = by === ay
      if (isAcross === (moves.length % 2 === 0)) moves.push(0) // it goes on in the direction it had, or sets out across
      moves.push(isAcross ? bx - ax : by - ay)
    })
    const text = cellsOf(whole, columns).map(i => (wires[i] ? String.fromCodePoint(cells[i * 3]!) : ' ')).join('')
    return [index.get(from)!, index.get(to)!, moves, pack(text)]
  }
  return { says, facts, boxes: files.map(boxOf), inks, lines: lines.map(wireOf) }
}
