import { expect, test } from 'claude-code/testing'
import { rawElements } from '../../scripts/raw-elements.mjs'

// `check-calls.mjs` runs this scan over hooks/. The first two lines are how the render and the layer took their tables when a control character in a file name cost the pane.
const found = (src: string) => rawElements([{ file: 'hooks/a.tsx', src: `// $.ui.resolve(e)\n${src}\n` }])

test('F10 the scan names an element table that is taken as it comes, and none whose texts are made drawable', () => {
  expect(found('const table = $.ui.resolve(e)')).toEqual(['hooks/a.tsx:2'])
  expect(found('segLine(surface.elements, key, segs, columns)')).toEqual(['hooks/a.tsx:2'])
  expect(found('const table = withDrawable($.ui.resolve(e))')).toEqual([])
  expect(found('const elements = withDrawable(surface.elements), Wire = surface.elements.Text')).toEqual([])
})
