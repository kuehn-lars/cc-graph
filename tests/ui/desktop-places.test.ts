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

test('F10 an import found later is drawn, though no file came with it', () => {
  const known: Pictures = new Map(), before = pictureOf(liveView(graphOf([a, b])), {}, 80, 30, known)
  const after = pictureOf(liveView(graph), {}, 80, 30, known)
  expect([before.lines.length, after.lines.map(l => [l.from, l.to])]).toEqual([0, [[a.path, b.path]]])
})

test('F10 a layout pass that moves no box works out no line again, and one that does draws it where it is now', () => {
  const known: Pictures = new Map(), at = (x: number) => ({ [a.path]: { x, y: 10 }, [b.path]: { x: 50, y: 30 } }), loose = graphOf([a, b, node('lib/c.ts', 3)])
  const first = pictureOf(liveView(loose), at(40), 80, 30, known), { lines } = first
  expect(pictureOf(liveView(loose), at(40.01), 80, 30, known).lines).toBe(lines)
  const moved = pictureOf(liveView(loose), at(90), 80, 30, known)
  expect(moved.shapes.get(a.path)).not.toEqual(first.shapes.get(a.path)!)
})
