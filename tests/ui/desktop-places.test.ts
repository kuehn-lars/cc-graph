import { expect, test } from 'claude-code/testing'
import { liveView } from '../../hooks/model/timeline'
import { pictureOf, type Pictures } from '../../hooks/render/picture'
import { graphOf, imports, node } from './kit'

const [a, b] = [node('src/a.ts', 1), node('src/b.ts', 2)]
const graph = graphOf([a, b], [imports(a.path, b.path)])

test('F10 nothing is placed again while nothing moves: a size that changed gives the places drawn before, a new file new ones', () => {
  const known: Pictures = new Map()
  const first = pictureOf(liveView(graph), {}, 80, 30, known)
  const grown = graphOf([{ ...a, tokens: 9000, seen: '900 lines' }, b], graph.edges)
  expect(pictureOf(liveView(grown), {}, 80, 30, known)).toBe(first)
  expect(pictureOf(liveView(graphOf([a, b, node('src/c.ts', 3)], graph.edges)), {}, 80, 30, known)).not.toBe(first)
})
