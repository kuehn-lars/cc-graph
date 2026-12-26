import { expect, test } from 'claude-code/testing'
import { expectUnder } from '../bench/best'
import { SURFACES, mount, mountFullscreen, node, start, ui, viewLaidOut } from './kit'

/** Beneath the mod: a graph of 60 nodes and 120 edges. */
const sixty = (on: any) => {
  ui(on, { isPlaced: true }, SURFACES)
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/d${i % 6}/f${i}.ts`, i + 1))
  const edges = Array.from({ length: 120 }, (_, i) => [nodes[i % 60]!.path, nodes[(i * 7 + 1) % 60]!.path] as [string, string])
  viewLaidOut(on, nodes, edges, Object.fromEntries(nodes.map((n, i) => [n.path, { x: (i * 37) % 100, y: (i * 23) % 64 }])))
}
/** The time a pane takes to be drawn. */
const timed = async (draw: () => Promise<any>) => {
  const t = performance.now(), pane = await draw(), took = performance.now() - t
  await pane.unmount()
  return took
}

test('NFR-P3 a render of 60 nodes and 120 edges builds its tree in under 50 ms on each surface, and with the pointer layer', { timeoutMs: 90_000 }, async ($, on) => {
  sixty(on)
  await start($)
  const draws: [string, () => Promise<any>][] = [...SURFACES.map(s => [s, () => mount($, s, 120, 50)] as [string, () => Promise<any>]), ['terminal in fullscreen', () => mountFullscreen($, 120, 50)]]
  for (const [where, draw] of draws) await expectUnder(50, () => timed(draw), `ms on ${where}`)
})

test('NFR-P3 the pointer layer, with all that a hover needs, makes that render at most a quarter longer', { timeoutMs: 90_000 }, async ($, on) => {
  sixty(on)
  await start($)
  await expectUnder(1.25, async () => {
    let plain = 0, layered = 0
    for (let i = 0; i < 10; i++) { plain += await timed(() => mount($, 'terminal', 120, 50)); layered += await timed(() => mountFullscreen($, 120, 50)) }
    return layered / plain
  }, 'the render with the layer, as a share of the one without it,')
})
