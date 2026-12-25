import { expect, test } from 'claude-code/testing'
import { leftovers } from '../../scripts/leftovers.mjs'

// `check-calls.mjs` runs this scan over hooks/. `liveWhenLeft` is what a review found: the old conversation's graph, still held after /clear (ADR 0003).
const reset = (body: string) => `const resetState = ($: StateDollar) => {\n  resets++\n${body}\n}\n`
const left = (src: string) => leftovers([{ file: 'hooks/register.tsx', src }])

for (const [declared, name, emptied] of [
  ['let liveWhenLeft: Graph | null = null', 'liveWhenLeft', '  liveWhenLeft = null'],
  ['const turnCommands: { named: (path: string) => boolean }[] = []', 'turnCommands', '  turnCommands.length = 0'],
  ['const searched = new Set<string>() // paths searched this turn', 'searched', '  searched.clear()'],
] as const)
  test(`F03-R7 the scan names ${name} while a reset leaves it as it is`, () => {
    expect(left(`${declared}\n${reset('  other = null')}`)).toEqual([`${name}: hooks/register.tsx:1`])
    expect(left(`${declared}\n${reset(emptied)}`)).toEqual([])
  })

test('F03-R7 the scan leaves alone a constant, a counter and what is about the folder', () => {
  expect(left(`const KEPT = new Set(['import'])\nlet pulses = 0\nlet root: string | null = null\n${reset('')}`)).toEqual([])
})
