import { expect, test } from 'claude-code/testing'
import { expectUnder } from './best'

test('a speed test passes on its first run under the limit, whatever came before', async () => {
  const runs = [140, 120, 90, 300]
  await expectUnder(100, () => runs.shift()!)
  expect(runs).toEqual([300])
})

test('a speed test that never gets under its limit says how its runs spread', async () => {
  const runs = [105, 103, 104]
  const failure = await expectUnder(100, () => runs.shift() ?? 104, 'a pass', 20).catch((err: Error) => err.message)
  expect(failure).toMatch(/^a pass took 103, and the limit is 100\. \d+ runs: median 104, slowest 105\./)
})
