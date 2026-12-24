import { expect, test } from 'claude-code/testing'
import { expectUnder } from './best'

test('a speed test passes on its first run under the limit, whatever came before', async () => {
  const runs = [140, 120, 90, 300]
  await expectUnder(100, () => runs.shift()!)
  expect(runs).toEqual([300])
})

test('a speed test that never gets under its limit says how its runs spread', async () => {
  const runs = [105, 103, 104]
  let clock = 0 // each run takes 25 of the 60 seconds, so the third is the last
  const failure = await expectUnder(100, () => ((clock += 25_000), runs.shift()!), 'a pass', () => clock).catch((err: Error) => err.message)
  expect(failure).toMatch(/^a pass took 103, and the limit is 100\. 3 runs: median 104, slowest 105\./)
})
