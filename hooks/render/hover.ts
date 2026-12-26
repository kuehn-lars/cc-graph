// Pure: what the pointer layer is handed to light up the file under the pointer (F10), and how it reads that: an excerpt of the painted graph, short, because its props have a limit.
import type { Graph } from '../../types'
import { cellsOf, type Corner } from '../layout/route'
import type { Scene, SeenBox } from './cells'
import type { LabelFacts } from './label'
import { DEFAULT } from './palette'
import type { Spot } from './place'

/** A file under the layer, with its cells. */
export type Target = { path: string } & Spot
/** The two colours of a cell, as the raster has them, and whether the name of the file is written in it. */
export type Ink = [foreground: number, background: number, isName: boolean]

/**
 * What a hover draws of the files under the layer and of the import lines between them, each packed into one text: Claude Code goes through a layer's props value by value, which for the thousands of numbers in here took a fifth of a render (NFR-P3).
 * Only this module knows what the texts hold: `boxIn` and `wiresOf` read them. `lines` is empty where they would be too much for the props.
 */
export type Hover = { boxes: string; lines: string }

/** A row of a box: by turns the index of an ink and the characters drawn in it. */
type Row = (number | string)[]
/** By the index of each file under the layer: which of the `facts` is said of it, and which of the `rows` its box has. Most boxes share their first and their last row with others. `grounds`: the ground of a box whose name can't be seen, by the file's index. */
type PackedBoxes = { files: [facts: number, ...rows: number[]][]; rows: Row[]; facts: LabelFacts[]; inks: Ink[]; grounds: Record<number, number> }
/** `lines`: the two files an import line joins, by their index, -1 for one that is out of view, whether it goes up, and the corners of its path. `seen`: by cell the character of the lines that can be seen there, a space where none is, and a number after one that is repeated. */
type Lines = { lines: [from: number, to: number, isUpward: 0 | 1, path: Corner[]][]; seen: string }

/** `│3┼` for `│││┼`: for the characters the lines are drawn with, among which there is no digit. */
const pack = (text: string) => text.replace(/([^])\1+/gu, (run, char) => `${char}${run.length}`)
const unpack = (text: string) => text.replace(/([^])(\d+)/gu, (_, char: string, n: string) => char.repeat(Number(n)))

/** The box or tag of a file: its rows, each the characters drawn in one ink after the other, its ground, and what its label says. */
export function boxIn(hover: Hover, file: number): { rows: [Ink, string][][]; ground: number; facts: LabelFacts } {
  const { files, rows, facts, inks, grounds } = JSON.parse(hover.boxes) as PackedBoxes, [said, ...own] = files[file]!
  const box = own.map(r => Array.from({ length: rows[r]!.length / 2 }, (_, i) => [inks[rows[r]![2 * i] as number]!, rows[r]![2 * i + 1] as string] as [Ink, string]))
  return { rows: box, ground: grounds[file] ?? box.flat().find(([[, , isName]]) => isName)?.[0][1] ?? DEFAULT, facts: facts[said]! }
}

/** The cells of a file's import lines that can be seen, by their index on a graph `columns` wide, each with its character: from beside the importer's box to the side of the imported file's, where the arrow can be. */
export function wiresOf(hover: Hover, file: number, columns: number): Map<number, string> {
  const wires = new Map<number, string>()
  if (!hover.lines) return wires
  const { lines, seen } = JSON.parse(hover.lines) as Lines, chars = unpack(seen)
  for (const [from, to, isUpward, path] of lines) {
    if (from !== file && to !== file) continue
    const [x, y] = path.at(-1)!
    for (const cell of cellsOf([...path, [x, y + (isUpward ? -1 : 1)]], columns)) if ((chars[cell] ?? ' ') !== ' ') wires.set(cell, chars[cell]!)
  }
  return wires
}

/** The place in `all` of what has `key`, which joins it when it is new. */
function indexIn<T>(all: T[]) {
  const known = new Map<string, number>()
  return (key: string, value: () => T) => {
    let i = known.get(key)
    if (i === undefined) known.set(key, i = all.push(value()) - 1)
    return i
  }
}

/** What a hover draws for each file of `scene`, in the order of its boxes, and the lines between them. */
export function hoverOf(graph: Graph, { cells, columns, boxes, lines, wires, note }: Scene): Hover {
  const inks: Ink[] = [], inkAt = indexIn(inks), rows: Row[] = [], rowAt = indexIn(rows), facts: LabelFacts[] = [], factsAt = indexIn(facts), index = new Map<string, number>()
  const rowOf = (from: number, to: number, nameFrom: number, nameTo: number) => {
    const row: Row = []
    let text = '', ink = 0, fg = -1, bg = -1, wasName = false
    for (let i = from; i < to; i++) {
      const code = cells[i * 3]!, f = cells[i * 3 + 1]!, b = cells[i * 3 + 2]!, isName = i >= nameFrom && i < nameTo
      if (b !== bg || isName !== wasName || (f !== fg && (code !== 32 || isName))) { // a space has no colour of its own
        if (text) row.push(ink, text)
        text = ''; fg = f; bg = b; wasName = isName
        ink = inkAt(`${f} ${b} ${isName}`, () => [f, b, isName])
      }
      text += String.fromCharCode(code)
    }
    row.push(ink, text)
    return rowAt(JSON.stringify(row), () => row)
  }
  const rowsOf = ({ left, top, columns: wide, rows, name }: SeenBox) => Array.from({ length: rows }, (_, y) => {
    const first = (top + y) * columns + left
    return y === name?.row ? rowOf(first, first + wide, first + name.from, Math.min(first + name.to, note)) : rowOf(first, first + wide, 0, 0)
  })
  const grounds: PackedBoxes['grounds'] = {}
  const files: PackedBoxes['files'] = []
  for (const [path, p] of boxes) {
    const { state, change, added, removed, mainLoop } = graph.files[path]!
    index.set(path, files.length)
    if (!p.name || (p.top + p.name.row) * columns + p.left + p.name.from >= note) grounds[files.length] = p.ground
    files.push([factsAt(`${state} ${change} ${added} ${removed} ${mainLoop}`, () => ({ state, change, added, removed, mainLoop })), ...rowsOf(p)])
  }
  let seen = ''
  for (let i = 0; i < wires.length; i += columns) seen += String.fromCharCode.apply(null, wires.subarray(i, i + columns) as unknown as number[]) // a spread goes through them one by one, for longer than all the rest of this takes
  return {
    boxes: JSON.stringify({ files, rows, facts, inks, grounds } satisfies PackedBoxes),
    lines: JSON.stringify({ lines: lines.map(l => [index.get(l.from) ?? -1, index.get(l.to) ?? -1, l.isUpward ? 1 : 0, l.path]), seen: pack(seen) } satisfies Lines),
  }
}
