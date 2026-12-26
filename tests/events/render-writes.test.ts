import { expect, test } from 'claude-code/testing'
import { renderWrites } from '../../scripts/render-writes.mjs'

// `check-calls.mjs` runs this scan over hooks/. `layerHasKeys` is what a review found: a render that said who has the keyboard.
const module = (line: string) => `let layerHasKeys = false\nlet drawn: string | null = null\nfunction keysTo(is: boolean) {\n  layerHasKeys = is\n}\n  on('ui.render', { component: 'Pane' }, async ($, e) => {\n    drawn = e.surface\n    ${line}\n  })\n`
const found = (line: string) => renderWrites([{ file: 'hooks/register.tsx', src: module(line) }])

test('F10 the scan names a module variable that a render writes, and no record of what it drew, reading or other hook', () => {
  expect(found('if (e.props.isFocused) layerHasKeys = false')).toEqual(['layerHasKeys: hooks/register.tsx:8'])
  expect(found('layerHasKeys ||= true')).toEqual(['layerHasKeys: hooks/register.tsx:8'])
  expect(found('const isInLayer = layerHasKeys, isSame = layerHasKeys === true')).toEqual([])
})
