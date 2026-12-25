import { expect, test } from 'claude-code/testing'
import { expectUnder } from '../bench/best'
import { SURFACES, mount, mountFullscreen, node, start, ui, viewLaidOut } from './kit'

test('NFR-P3 a render of 60 nodes and 120 edges builds its tree in under 50 ms on each surface, and with the pointer layer', { timeoutMs: 90_000 }, async ($, on) => {
  ui(on, { isPlaced: true }, SURFACES)
  const nodes = Array.from({ length: 60 }, (_, i) => node(`src/d${i % 6}/f${i}.ts`, i + 1))
  const edges = Array.from({ length: 120 }, (_, i) => [nodes[i % 60]!.path, nodes[(i * 7 + 1) % 60]!.path] as [string, string])
  viewLaidOut(on, nodes, edges, Object.fromEntries(nodes.map((n, i) => [n.path, { x: (i * 37) % 100, y: (i * 23) % 64 }])))
  await start($)
  const draws: [string, () => Promise<any>][] = [...SURFACES.map(s => [s, () => mount($, s, 120, 50)] as [string, () => Promise<any>]), ['terminal in fullscreen', () => mountFullscreen($, 120, 50)]]
  for (const [where, draw] of draws) {
    await expectUnder(50, async () => {
      const t = performance.now()
      const pane = await draw()
      const took = performance.now() - t
      await pane.unmount()
      return took
    }, `ms on ${where}`)
  }
})
