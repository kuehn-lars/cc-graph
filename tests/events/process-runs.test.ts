import { expect, test } from 'claude-code/testing'
import { refusedRuns } from '../../scripts/process-runs.mjs'

const refused = (src: string) => refusedRuns([{ file: 'hooks/a.ts', src }])

// `check-calls.mjs` runs this scan over every file of hooks/.
for (const src of [
  "$.process.run(['/bin/sh', '-c', command])",
  "$.process.run(['env', 'bash', '-c', command])",
  "$.process.run(['gitk', 'status'])",
  '$.process.run([git, ...args])',
  '$.process.run(argv)',
  "$.process.run(editorCommand.split(' '))",
  "$.process.run('git status')",
  "$.process.run(['git', ...args])",
  "$.process?.run(['sh'])",
  "const { process } = $\nprocess\n  .run(['sh'])",
  'const run = $.process.run',
])
  test(`NFR-S4 the scan refuses ${JSON.stringify(src)}`, () => {
    expect(refused(src)).toEqual([`hooks/a.ts:${src.startsWith('const {') ? 2 : 1}`])
  })

for (const src of [
  "$.process.run(['git', 'status', '--porcelain=v1'], { cwd })",
  '$.process.run(["git", "grep", "-e", importPattern(path)])',
  "$.process.run(\n  ['git', 'rev-parse', 'HEAD'],\n)",
  '$.process.run(editorArgs(editorCommand, path, line), { timeoutMs: 10_000 })',
])
  test(`NFR-S4 the scan allows ${JSON.stringify(src)}`, () => {
    expect(refused(src)).toEqual([])
  })

test('NFR-S4 the scan names every refused call of every file', () => {
  const src = "await $.process.run(['git', 'status'])\nawait $.process.run(argv)\nawait $.process.run(['sh'])"
  expect(refusedRuns([{ file: 'hooks/a.ts', src }, { file: 'hooks/b.ts', src: '$.process.run(argv)' }])).toEqual(['hooks/a.ts:2', 'hooks/a.ts:3', 'hooks/b.ts:1'])
})
