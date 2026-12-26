import { expect, test } from 'claude-code/testing'
import { graphOf, imports, node } from './kit'
import { filesIn, linesIn, open } from './pictures'

const [a, b, c] = [node('src/a.ts', 1), node('src/b.ts', 2), node('lib/c.ts', 3)]

test('F10 an import found later is drawn, though no file came with it', async ($, on) => {
  const { drawn, show } = await open($, on, { graph: graphOf([a, b]) })
  expect(linesIn((await drawn()).graph)).toEqual([])
  expect(linesIn((await show({ graph: graphOf([a, b], [imports(a.path, b.path)]) })).graph)).toHaveLength(1)
})

test('F10 a layout pass that puts a file elsewhere is drawn, and one that moves no box changes nothing', async ($, on) => {
  const at = (x: number) => ({ [a.path]: { x, y: 10 }, [b.path]: { x: 50, y: 30 } })
  const { drawn, show } = await open($, on, { graph: graphOf([a, b, c], [imports(c.path, a.path)]), layout: at(40) }, 80), first = (await drawn()).graph, placeOf = (source: string) => filesIn(source).find(f => f.name === 'a.ts')!.x
  expect((await show({ layout: at(40.01) })).graph).toBe(first)
  expect(placeOf((await show({ layout: at(90) })).graph)).toBeGreaterThan(placeOf(first))
})
