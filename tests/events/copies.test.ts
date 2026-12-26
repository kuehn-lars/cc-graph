import { expect, test } from 'claude-code/testing'
import { copies, helperCopies } from '../../scripts/copies.mjs'

// `check-calls.mjs` runs this scan over every file of hooks/. The copies are those a review found.
const DIM = 'const dim = (text: string): Seg => ({ text, dim: true })'
for (const [what, a, b, text] of [
  ['a helper declared in two files', DIM, `export ${DIM}`, DIM],
  ['the text of an error', "$.ui.log(err instanceof Error ? err.message : String(err))", 'toast(err instanceof Error ? err.message : String(err))', 'instanceof Error'],
  ['the folder of the worktrees', 'const a = `${cwd}/.claude/worktrees/${name}`', 'const b = `${cwd}/.claude/worktrees/agent-${id}`', '.claude/worktrees/'],
] as const)
  test(`F11 the scan names both places of ${what}`, () => {
    expect(copies([{ file: 'hooks/a.ts', src: a }, { file: 'hooks/b.ts', src: `// b\n${b}` }])).toEqual([`${text}: hooks/a.ts:1, hooks/b.ts:2`])
    expect(copies([{ file: 'hooks/a.ts', src: a }])).toEqual([])
  })

test('F17 the scan of the UI tests names a helper that two of them have, also under two names and with its types written out in one', () => {
  const found = (a: string, b: string) => helperCopies([{ file: 'tests/ui/a.test.tsx', src: a }, { file: 'tests/ui/b.test.tsx', src: `// b\n${b}` }])
  const body = 'Number(/↑ (\\d+)/.exec((await shown(pane)).says)?.[1] ?? 0)', keys = "(await pane.findAll({ type: 'Button' })).map((b: any) => b.key)"
  expect(found(`const above = async (pane: any) => ${body}`, `const rowsAbove = async (pane: any) => ${body}`)).toEqual([`async (pane: any) => ${body}: tests/ui/a.test.tsx:1, tests/ui/b.test.tsx:2`])
  expect(found(`const cardKeys = async (pane: any): Promise<string[]> => ${keys}`, `const cardKeys = async (pane: any) => ${keys}`)).toHaveLength(1)
  expect(found('const ROWS = 24', 'const ROWS = 24')).toEqual([])
})
