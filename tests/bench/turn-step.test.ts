import thinking from '../../fixtures/sessions/thinking'
import { expect, test } from 'claude-code/testing'
import { bestUnder } from './best'

// NFR-P2: a 2,000-chunk step through the mod's `turn.step` hook, DERIVED from the recorded thinking chunks of the
// shown session, cycled (refs dropped: a ref is one step's only). The kit's own cost is in the time too, so the bound
// holds the hook and the kit together.
const step: any = thinking.shown.find((r: any) => r.event === 'turn.step' && !r.input.agentId)!
const recorded = step.chunks.filter((c: any) => c.kind === 'thinking').map(({ ref, ...c }: any) => c)
const chunks = Array.from({ length: 2000 }, (_, i) => recorded[i % recorded.length])

test('NFR-P2 a 2,000-chunk step through the turn.step hook takes under 1 ms per chunk', { timeoutMs: 90_000 }, async ($, on) => {
  on('turn.step', async function* () {
    for (const c of chunks) yield c
    return step.result
  })
  expect(await bestUnder(1, async () => {
    let n = 0
    const t = Date.now()
    for await (const _ of $.turn.step(step.input)) n++
    const perChunk = (Date.now() - t) / n
    expect(n).toBe(2000)
    return perChunk
  })).toBeLessThan(1)
})
