import reference from '../../fixtures/sessions/reference'
import readWhole from '../../fixtures/tool-results/read-whole'
import { expect, test } from 'claude-code/testing'
import { beneath, seedGraph, turn } from '../events/kit'
import { node } from '../ui/kit'
import { expectUnder } from './best'

// NFR-P1: 200 calls cycled from the reference session's recorded tool calls, each answered at once beneath the mod,
// on a graph seeded with 60 nodes. Each call is paired with a baseline: the same call under a tool name the mod's
// matcher skips (`Glob`), so the kit's own cost is in both and the difference is the hook's own time.
// A run's result is the share it uses of the limit it comes closest to.
// ponytail: Date.now() has 1 ms resolution; enough against limits of 10 and 50 ms.
const recorded = reference.events.filter(e => e.event === 'tool.call')
const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))]!

test('NFR-P1 a tool.call hook takes under 10 ms median and 50 ms at p99 with 60 nodes', { timeoutMs: 90_000 }, async ($, on) => {
  const answer = beneath(on)
  seedGraph(on, {
    seq: 60, files: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`seed/f${i}.ts`, node(`seed/f${i}.ts`, i + 1)])),
    edges: [], decisions: [], compactions: [],
  })
  await $.session.start({ ...(reference.events[0]!.input as any) })
  await turn($)
  const timed = async (input: any) => {
    const t = Date.now()
    await $.tool.call(input)
    return Date.now() - t
  }
  await expectUnder(1, async () => {
    const own: number[] = []
    for (let i = 0; i < 200; i++) {
      const c = recorded[i % recorded.length]!
      answer(c.result)
      const base = await timed({ ...(c.input as any), tool: 'Glob' })
      own.push((await timed(c.input)) - base)
    }
    return Math.max(quantile(own, 0.5) / 10, quantile(own, 0.99) / 50)
  }, 'the closest to its limit')
})

test('NFR-P1 the hook takes under 10 ms median for a Read of a file with 60 aliases, six folders deep, in a graph full of edges', { timeoutMs: 90_000 }, async ($, on) => {
  const answer = beneath(on)
  const path = 'packages/web/src/features/cart/lines/Row.tsx', nodes = Array.from({ length: 60 }, (_, i) => node(`packages/web/src/lib/f${i}.ts`, i + 1))
  seedGraph(on, {
    seq: 61, files: Object.fromEntries([...nodes, node(path, 61)].map(n => [n.path, n])), decisions: [], compactions: [],
    edges: nodes.flatMap((n, i) => [{ from: path, to: n.path }, { from: n.path, to: nodes[(i + 1) % 60]!.path }].map(e => ({ ...e, kind: 'import' as const, blind: false, guessed: false }))),
  })
  await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
  await turn($)
  const content = nodes.map((_, i) => `import { f${i} } from '@/lib/f${i}'`).join('\n') // DERIVED: the recorded Read with other content
  answer({ ref: 0, result: { ...readWhole.result, file: { ...readWhole.result.file, content } }, text: '' })
  const timed = async (tool: string) => { const t = performance.now(); await $.tool.call({ tool, file_path: `/w/${path}` } as any); return performance.now() - t }
  await expectUnder(10, async () => {
    const own: number[] = []
    for (let i = 0; i < 40; i++) { const base = await timed('Glob'); own.push((await timed('Read')) - base) }
    return quantile(own, 0.5)
  }, 'ms, the median')
})
