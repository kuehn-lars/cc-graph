import { expect, test } from 'claude-code/testing'
import { avoided } from '../../scripts/wording.mjs'

// `check-calls.mjs` runs this scan over the code, the tests and the documents, with GLOSSARY.md. A glossary of its own here, or the scan would find this file.
const glossary = '## Language\n\n**Node**:\nA file.\n\n**Edge**:\nAn import.\nOr a link.\n_Avoid_: arrow, connector\n\n**Turn**:\nOne prompt.\n'

test('F13 the scan names each use of a word the glossary avoids, with the term it has for it', () => {
  expect(avoided(glossary, [{ file: 'a.ts', src: '// an edge\n// The Arrow to it' }, { file: 'b.md', src: 'connectors' }])).toEqual([
    'a.ts:2: arrow, which the glossary calls Edge', 'b.md:1: connector, which the glossary calls Edge',
  ])
  expect(avoided(glossary, [{ file: 'a.ts', src: '// a node, an edge, a turn' }])).toEqual([])
})
