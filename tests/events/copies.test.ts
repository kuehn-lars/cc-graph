import { expect, test } from 'claude-code/testing'
import { copies } from '../../scripts/copies.mjs'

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
