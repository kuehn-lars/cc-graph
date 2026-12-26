import { expect, test } from 'claude-code/testing'
import type { Graph } from '../../types'
import { sampled } from '../layout/kit'
import { GOLDEN, graphOf, imports, node } from './kit'
import { draw, filesIn, linesIn } from './pictures'

/** Files in several folders whose imports go down, sideways and up. */
const busy = () => {
  const files = Array.from({ length: 40 }, (_, i) => node(`src/part${i % 5}/file-${i}.ts`, i + 1, i % 9 ? {} : { state: 'ghost', tokens: null }))
  return graphOf(files, Array.from({ length: 90 }, (_, i) => imports(files[i % 40]!.path, files[(i * 7 + 3) % 40]!.path)))
}

const graphs: [string, Graph, number][] = [['the golden graph', GOLDEN, 57], ['the golden graph', GOLDEN, 72], ['the golden graph', GOLDEN, 122], ['forty files', busy(), 72], ['forty files', busy(), 122]]
for (const [what, graph, columns] of graphs)
  test(`F10 ${what} in a pane ${columns} columns wide: every import has a line, none runs through a box, and each stays in the picture`, async ($, on) => {
    const { graph: source, width, height } = await draw($, on, graph, columns), lines = linesIn(source), files = filesIn(source)
    expect([lines.length, files.length]).toEqual([graph.edges.length, Object.keys(graph.files).length])
    for (const { d } of lines) {
      const points = sampled(d)
      expect(points.filter(([x, y]) => !(x >= 0 && x <= width && y >= 0 && y <= height))).toEqual([])
      expect(files.filter(r => points.some(([x, y]) => x > r.x + 1 && x < r.x + r.w - 1 && y > r.y + 1 && y < r.y + r.h - 1)).map(f => `${d} through ${f.name}`)).toEqual([])
    }
  })
