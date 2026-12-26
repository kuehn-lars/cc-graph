import { expect, test } from 'claude-code/testing'
import { liveView } from '../../hooks/model/timeline'
import { pictureOf } from '../../hooks/render/picture'
import type { Graph } from '../../types'
import { sampled } from '../layout/kit'
import { GOLDEN, graphOf, imports, node } from './kit'

/** Files in several folders whose imports go down, sideways and up. */
const busy = () => {
  const files = Array.from({ length: 40 }, (_, i) => node(`src/part${i % 5}/file-${i}.ts`, i + 1, i % 9 ? {} : { state: 'ghost', tokens: null }))
  return graphOf(files, Array.from({ length: 90 }, (_, i) => imports(files[i % 40]!.path, files[(i * 7 + 3) % 40]!.path)))
}

const pictures: [string, Graph, number][] = [['the golden graph', GOLDEN, 57], ['the golden graph', GOLDEN, 72], ['the golden graph', GOLDEN, 122], ['forty files', busy(), 72], ['forty files', busy(), 122]]
for (const [what, graph, columns] of pictures)
  test(`F10 ${what} in a pane ${columns} columns wide: every import has a line, none runs through a box, and each stays in the picture`, () => {
    const { lines, shapes, width, height } = pictureOf(liveView(graph), {}, columns, 34, new Map())
    expect(lines.length).toBe(graph.edges.length)
    for (const line of lines) {
      const points = sampled(line.d)
      expect(points.filter(([x, y]) => !(x >= 0 && x <= width && y >= 0 && y <= height))).toEqual([])
      const through = [...shapes].filter(([, r]) => points.some(([x, y]) => x > r.x + 1 && x < r.x + r.w - 1 && y > r.y + 1 && y < r.y + r.h - 1)).map(([path]) => `${line.from} to ${line.to} through ${path}`)
      expect(through).toEqual([])
    }
  })
