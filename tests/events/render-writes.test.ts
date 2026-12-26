import { expect, test } from 'claude-code/testing'
import { renderWrites } from '../../scripts/render-writes.mjs'

// `check-calls.mjs` runs this scan over hooks/. `layerHasKeys` is what a review found: a render that said who has the keyboard.
const module = (line: string) => `let layerHasKeys = false\nlet drawn: string | null = null\nconst heard = new Map<string, number>()\nconst layers = new Map<string, object>()\nconst GRAPH = { key: 'graph' } as const\nfunction keysTo(is: boolean) {\n  layerHasKeys = is\n}\n  on('ui.render', { component: 'Pane' }, async ($, e) => {\n    drawn = e.surface\n    ${line}\n  })\n`
const found = (line: string) => renderWrites([{ file: 'hooks/register.tsx', src: module(line) }])

test('F10 the scan names a module variable that a render writes, and no record of what it drew, reading or other hook', () => {
  expect(found('if (e.props.isFocused) layerHasKeys = false')).toEqual(['layerHasKeys: hooks/register.tsx:11'])
  expect(found('layerHasKeys ||= true')).toEqual(['layerHasKeys: hooks/register.tsx:11'])
  expect(found('const isInLayer = layerHasKeys, isSame = layerHasKeys === true')).toEqual([])
})

test('F10 the scan names a Map that a render changes: by a method, through what was got from it, or in a function it is handed to; and not what it may keep of its drawing', () => {
  for (const line of ["heard.clear()", "heard.set(e.surface, 1)", "keep(heard, e.surface, 1)", "const record = heard.get(e.surface); record?.clear()", "heard.get('a').push(1)"]) expect([line, found(line)]).toEqual([line, ['heard: hooks/register.tsx:11']])
  expect(found('layers.set(e.surface, layer)')).toEqual([])
  expect(found('const last = heard.get(e.surface), all = [...heard.values()], isKnown = heard.has(e.surface)')).toEqual([])
  expect(found('const graph = await read($, GRAPH)')).toEqual([]) // a key of the state is no variable
})
